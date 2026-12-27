import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import {
  detectThreeWayTimetableClash,
  type ExistingSlotConflictRow,
} from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const patchSlotSchema = z.object({
  courseId: z.string().trim().min(1).optional(),
  academicSessionId: z.string().trim().optional().nullable(),
  academicYear: z.coerce.number().int().min(1).max(5).optional(),
  batchSection: z.string().trim().max(30).optional(),
  subjectId: z.string().trim().min(1).optional(),
  teacherId: z.string().trim().optional().nullable(),
  roomId: z.string().trim().optional().nullable(),
  roomNo: z.string().trim().max(60).optional(),
  customLocation: z.string().trim().max(120).optional().nullable(),
  classType: z
    .enum([
      "THEORY",
      "PRACTICAL_LAB",
      "CLINICAL_POSTING",
      "TUTORIAL_SEMINAR",
      "LIBRARY_SELF_STUDY",
    ])
    .optional(),
  dayOfWeek: z.coerce.number().int().min(1).max(6).optional(),
  startTime: z.string().regex(TIME_RE).optional(),
  endTime: z.string().regex(TIME_RE).optional(),
  status: z.enum(["ACTIVE", "CANCELLED"]).optional(),
  remarks: z.string().trim().max(400).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("timetable:write");
    const { id } = await context.params;
    const existing = await db.timetableSlot.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Slot not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchSlotSchema.parse(await req.json());
    const nextCourseId = parsed.courseId ?? existing.courseId;
    const nextSessionId =
      parsed.academicSessionId !== undefined
        ? parsed.academicSessionId
        : existing.academicSessionId;
    const nextYear = parsed.academicYear ?? existing.academicYear;
    const nextBatch = parsed.batchSection ?? existing.batchSection;
    const nextSubjectId = parsed.subjectId ?? existing.subjectId;
    const nextTeacherId = parsed.teacherId !== undefined ? parsed.teacherId : existing.teacherId;
    const nextRoomId = parsed.roomId !== undefined ? parsed.roomId : existing.roomId;
    const nextDay = parsed.dayOfWeek ?? existing.dayOfWeek;
    const nextStart = parsed.startTime ?? existing.startTime;
    const nextEnd = parsed.endTime ?? existing.endTime;
    const nextStatus = parsed.status ?? existing.status;

    const room = nextRoomId
      ? await db.collegeRoom.findFirst({ where: { id: nextRoomId, collegeId: existing.collegeId } })
      : null;
    const resolvedRoomNo =
      room
        ? room.roomCode
        : parsed.customLocation?.trim() || parsed.roomNo?.trim() || existing.roomNo;

    if (nextStatus === "ACTIVE") {
      const othersRaw = await db.timetableSlot.findMany({
        where: { status: "ACTIVE", dayOfWeek: nextDay, id: { not: id } },
        include: {
          course: { select: { name: true, code: true } },
          subject: { select: { name: true } },
          teacher: { select: { fullName: true } },
          room: { select: { roomType: true } },
        },
      });
      const conflictRows: ExistingSlotConflictRow[] = othersRaw.map((s) => ({
        id: s.id,
        collegeId: s.collegeId,
        courseId: s.courseId,
        courseName: s.course.name,
        courseCode: s.course.code,
        academicSessionId: s.academicSessionId,
        academicYear: s.academicYear,
        batchSection: s.batchSection,
        teacherId: s.teacherId,
        teacherName: s.teacher?.fullName ?? null,
        roomId: s.roomId,
        roomType: s.room?.roomType ?? null,
        roomNo: s.roomNo,
        subjectName: s.subject.name,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        status: s.status,
      }));
      const clash = detectThreeWayTimetableClash(
        {
          excludeSlotId: id,
          collegeId: existing.collegeId,
          courseId: nextCourseId,
          academicSessionId: nextSessionId,
          academicYear: nextYear,
          batchSection: nextBatch,
          teacherId: nextTeacherId || null,
          roomId: room?.id ?? null,
          roomType: room?.roomType ?? null,
          roomNo: resolvedRoomNo,
          dayOfWeek: nextDay,
          startTime: nextStart,
          endTime: nextEnd,
        },
        conflictRows
      );
      if (clash) {
        return NextResponse.json(
          { error: clash.message, conflictType: clash.kind },
          { status: 409 }
        );
      }
    }

    const updated = await db.timetableSlot.update({
      where: { id },
      data: {
        courseId: nextCourseId,
        academicSessionId: nextSessionId || null,
        academicYear: nextYear,
        batchSection: nextBatch,
        subjectId: nextSubjectId,
        teacherId: nextTeacherId || null,
        roomId: room?.id ?? null,
        customLocation:
          parsed.customLocation !== undefined ? parsed.customLocation || null : existing.customLocation,
        classType: parsed.classType ?? existing.classType,
        dayOfWeek: nextDay,
        startTime: nextStart,
        endTime: nextEnd,
        roomNo: resolvedRoomNo,
        status: nextStatus,
        remarks: parsed.remarks !== undefined ? parsed.remarks || null : existing.remarks,
      },
      include: {
        course: { select: { name: true, code: true } },
        subject: { select: { name: true, code: true } },
        teacher: { select: { fullName: true } },
        room: { select: { roomCode: true, roomName: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TIMETABLE",
      action: "UPDATE_SLOT",
      entityType: "TimetableSlot",
      entityId: id,
      oldValue: existing,
      newValue: updated,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: "Class slot updated!" });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("timetable:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Permanent timetable deletion is restricted to Super Admin only." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.timetableSlot.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Slot not found." }, { status: 404 });

    await db.timetableSlot.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TIMETABLE",
      action: "DELETE_SLOT",
      entityType: "TimetableSlot",
      entityId: id,
      oldValue: existing,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
