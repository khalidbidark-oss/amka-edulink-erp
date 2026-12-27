import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { resolveWriteCollegeId } from "@/lib/tenant";
import {
  detectThreeWayTimetableClash,
  type ExistingSlotConflictRow,
} from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

const copySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("DAY"),
    collegeId: z.string().min(1),
    courseId: z.string().min(1),
    academicSessionId: z.string().min(1).optional().nullable(),
    academicYear: z.coerce.number().int().min(1).max(5),
    fromDay: z.coerce.number().int().min(1).max(6),
    toDay: z.coerce.number().int().min(1).max(6),
  }),
  z.object({
    mode: z.literal("SESSION"),
    collegeId: z.string().min(1),
    courseId: z.string().min(1),
    fromSessionId: z.string().min(1),
    toSessionId: z.string().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const parsed = copySchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const sourceSlots = await db.timetableSlot.findMany({
      where:
        parsed.mode === "DAY"
          ? {
              collegeId,
              courseId: parsed.courseId,
              academicYear: parsed.academicYear,
              dayOfWeek: parsed.fromDay,
              status: "ACTIVE",
              ...(parsed.academicSessionId ? { academicSessionId: parsed.academicSessionId } : {}),
            }
          : {
              collegeId,
              courseId: parsed.courseId,
              academicSessionId: parsed.fromSessionId,
              status: "ACTIVE",
            },
      include: {
        course: { select: { name: true, code: true } },
        subject: { select: { name: true } },
        teacher: { select: { fullName: true } },
        room: { select: { roomType: true } },
      },
    });

    if (sourceSlots.length === 0) {
      return NextResponse.json(
        { error: "No active timetable slots found to copy." },
        { status: 400 }
      );
    }

    const existingRaw = await db.timetableSlot.findMany({
      where: { status: "ACTIVE" },
      include: {
        course: { select: { name: true, code: true } },
        subject: { select: { name: true } },
        teacher: { select: { fullName: true } },
        room: { select: { roomType: true } },
      },
    });

    const conflictRows: ExistingSlotConflictRow[] = existingRaw.map((s) => ({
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

    let copiedCount = 0;
    const skipped: string[] = [];

    for (const s of sourceSlots) {
      const targetDay = parsed.mode === "DAY" ? parsed.toDay : s.dayOfWeek;
      const targetSessionId =
        parsed.mode === "SESSION" ? parsed.toSessionId : s.academicSessionId;

      const clash = detectThreeWayTimetableClash(
        {
          collegeId: s.collegeId,
          courseId: s.courseId,
          academicSessionId: targetSessionId,
          academicYear: s.academicYear,
          batchSection: s.batchSection,
          teacherId: s.teacherId,
          roomId: s.roomId,
          roomType: s.room?.roomType ?? null,
          roomNo: s.roomNo,
          dayOfWeek: targetDay,
          startTime: s.startTime,
          endTime: s.endTime,
        },
        conflictRows
      );

      if (clash) {
        skipped.push(`${s.subject.name} (${s.startTime}–${s.endTime}): ${clash.message}`);
        continue;
      }

      const created = await db.timetableSlot.create({
        data: {
          collegeId: s.collegeId,
          courseId: s.courseId,
          academicSessionId: targetSessionId,
          academicYear: s.academicYear,
          batchSection: s.batchSection,
          subjectId: s.subjectId,
          teacherId: s.teacherId,
          roomId: s.roomId,
          customLocation: s.customLocation,
          classType: s.classType,
          dayOfWeek: targetDay,
          startTime: s.startTime,
          endTime: s.endTime,
          roomNo: s.roomNo,
          remarks: s.remarks,
          createdById: ctx.userId,
        },
      });
      conflictRows.push({
        id: created.id,
        collegeId: s.collegeId,
        courseId: s.courseId,
        courseName: s.course.name,
        courseCode: s.course.code,
        academicSessionId: targetSessionId,
        academicYear: s.academicYear,
        batchSection: s.batchSection,
        teacherId: s.teacherId,
        teacherName: s.teacher?.fullName ?? null,
        roomId: s.roomId,
        roomType: s.room?.roomType ?? null,
        roomNo: s.roomNo,
        subjectName: s.subject.name,
        dayOfWeek: targetDay,
        startTime: s.startTime,
        endTime: s.endTime,
        status: "ACTIVE",
      });
      copiedCount++;
    }

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TIMETABLE",
      action: parsed.mode === "DAY" ? "COPY_DAY_TIMETABLE" : "COPY_SESSION_TIMETABLE",
      entityType: "TimetableSlot",
      entityId: parsed.courseId,
      newValue: { mode: parsed.mode, copiedCount, skippedCount: skipped.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      copiedCount,
      skipped,
      message: `Copied ${copiedCount} class slot(s)${skipped.length > 0 ? ` (${skipped.length} skipped due to clashes)` : ""}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
