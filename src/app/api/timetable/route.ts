import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { getIstDateKey } from "@/lib/ist-date";
import {
  DAY_LABEL_MAP,
  detectThreeWayTimetableClash,
  type ExistingSlotConflictRow,
} from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const createSlotSchema = z.object({
  collegeId: z.string().trim().min(1).optional(),
  courseId: z.string().trim().min(1, "Course is required"),
  academicSessionId: z.string().trim().optional().nullable(),
  academicYear: z.coerce.number().int().min(1).max(5).default(1),
  batchSection: z.string().trim().max(30).default("ALL"),
  subjectId: z.string().trim().min(1, "Subject is required"),
  teacherId: z.string().trim().optional().nullable(),
  roomId: z.string().trim().optional().nullable(),
  roomNo: z.string().trim().max(60).optional().or(z.literal("")),
  customLocation: z.string().trim().max(120).optional().or(z.literal("")),
  classType: z
    .enum([
      "THEORY",
      "PRACTICAL_LAB",
      "CLINICAL_POSTING",
      "TUTORIAL_SEMINAR",
      "LIBRARY_SELF_STUDY",
    ])
    .default("THEORY"),
  dayOfWeek: z.coerce.number().int().min(1).max(6).optional(),
  daysOfWeek: z.array(z.coerce.number().int().min(1).max(6)).optional(),
  startTime: z.string().regex(TIME_RE, "Use 24-hour HH:MM format (e.g. 09:00)"),
  endTime: z.string().regex(TIME_RE, "Use 24-hour HH:MM format (e.g. 10:00)"),
  effectiveFrom: z.string().trim().optional().nullable().or(z.literal("")),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const sp = req.nextUrl.searchParams;
    const viewMode = (sp.get("viewMode") || "CLASS").toUpperCase();
    const collegeId = sp.get("collegeId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const academicYearRaw = sp.get("academicYear")?.trim();
    const academicYear = academicYearRaw ? Number(academicYearRaw) : null;
    const batchSection = sp.get("batchSection")?.trim() || null;
    const facultyId = sp.get("facultyId")?.trim() || null;
    const roomId = sp.get("roomId")?.trim() || null;
    const todayKey = sp.get("date")?.trim() || getIstDateKey();
    const todayDate = new Date(`${todayKey}T00:00:00.000Z`);

    const isStudent = ctx.role === "STUDENT";
    const isFacultySelf = ctx.role === "TEACHER_STAFF";

    let where: Record<string, unknown> = { status: "ACTIVE" };

    if (isStudent && ctx.studentProfileId) {
      const stu = await db.student.findUnique({
        where: { id: ctx.studentProfileId },
        select: { collegeId: true, courseId: true, sessionId: true, currentYear: true },
      });
      if (!stu) return NextResponse.json({ data: [], todayDate: todayKey });
      where = {
        ...where,
        collegeId: stu.collegeId,
        courseId: stu.courseId,
        academicYear: stu.currentYear || 1,
        OR: [{ academicSessionId: stu.sessionId }, { academicSessionId: null }],
      };
    } else if (viewMode === "FACULTY" || (isFacultySelf && !facultyId && !courseId)) {
      let targetFacultyId = facultyId;
      if (!targetFacultyId) {
        const staff = await db.staffProfile.findFirst({
          where: { userId: ctx.userId },
          select: { id: true },
        });
        targetFacultyId = staff?.id ?? "__none__";
      }
      where = {
        ...where,
        teacherId: targetFacultyId,
        ...(sessionId ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] } : {}),
      };
    } else if (viewMode === "ROOM" && roomId) {
      where = {
        ...where,
        ...buildCollegeWhere(ctx, collegeId),
        roomId,
        ...(sessionId ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] } : {}),
      };
    } else {
      where = {
        ...where,
        ...buildCollegeWhere(ctx, collegeId),
        ...(courseId ? { courseId } : {}),
        ...(academicYear && Number.isFinite(academicYear) ? { academicYear } : {}),
        ...(sessionId ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] } : {}),
        ...(batchSection && batchSection !== "ALL"
          ? { batchSection: { in: ["ALL", batchSection] } }
          : {}),
      };
    }

    const [rows, approvedLeaves, todaySubs] = await Promise.all([
      db.timetableSlot.findMany({
        where,
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, code: true, name: true, durationMonths: true } },
          academicSession: { select: { id: true, label: true } },
          subject: { select: { id: true, code: true, name: true, subjectType: true } },
          teacher: { select: { id: true, fullName: true, employeeCode: true, designation: true } },
          room: { select: { id: true, roomCode: true, roomName: true, roomType: true, capacity: true } },
        },
      }),
      db.leaveRequest.findMany({
        where: {
          status: "APPROVED",
          startDate: { lte: todayDate },
          endDate: { gte: todayDate },
        },
        select: { staffId: true },
      }),
      db.timetableSubstitution.findMany({
        where: { substitutionDate: todayDate },
        include: { substituteFaculty: { select: { id: true, fullName: true, designation: true } } },
      }),
    ]);

    const onLeaveSet = new Set(approvedLeaves.map((l) => l.staffId));
    const subBySlot = new Map(todaySubs.map((s) => [s.slotId, s]));

    const data = rows.map((r) => {
      const sub = subBySlot.get(r.id);
      return {
        ...r,
        teacherOnLeaveToday: r.teacherId ? onLeaveSet.has(r.teacherId) : false,
        todaySubstitution: sub
          ? {
              id: sub.id,
              substituteFacultyId: sub.substituteFacultyId,
              substituteFacultyName: sub.substituteFaculty.fullName,
              reason: sub.reason,
            }
          : null,
      };
    });

    return NextResponse.json(
      { data, todayDate: todayKey },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const parsed = createSlotSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const days = Array.from(
      new Set(
        parsed.daysOfWeek && parsed.daysOfWeek.length > 0
          ? parsed.daysOfWeek
          : parsed.dayOfWeek
            ? [parsed.dayOfWeek]
            : []
      )
    ).sort();

    if (days.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one day (Mon–Sat)." },
        { status: 400 }
      );
    }

    const [course, subject, room] = await Promise.all([
      db.course.findFirst({ where: { id: parsed.courseId, collegeId } }),
      db.subject.findFirst({ where: { id: parsed.subjectId, collegeId } }),
      parsed.roomId
        ? db.collegeRoom.findFirst({ where: { id: parsed.roomId, collegeId } })
        : Promise.resolve(null),
    ]);

    if (!course) {
      return NextResponse.json({ error: "Selected course does not belong to this college." }, { status: 400 });
    }
    if (!subject) {
      return NextResponse.json({ error: "Selected subject does not belong to this college." }, { status: 400 });
    }
    if (parsed.roomId && !room) {
      return NextResponse.json({ error: "Selected room/lab does not belong to this college." }, { status: 400 });
    }

    const resolvedRoomNo =
      room ? `${room.roomCode}` : parsed.customLocation?.trim() || parsed.roomNo?.trim() || "TBA";

    // Pull ALL active slots on requested days across ALL colleges for 3-way clash detection
    const existingRaw = await db.timetableSlot.findMany({
      where: { status: "ACTIVE", dayOfWeek: { in: days } },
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

    for (const day of days) {
      const clash = detectThreeWayTimetableClash(
        {
          collegeId,
          courseId: course.id,
          academicSessionId: parsed.academicSessionId || null,
          academicYear: parsed.academicYear,
          batchSection: parsed.batchSection || "ALL",
          teacherId: parsed.teacherId || null,
          roomId: room?.id ?? null,
          roomType: room?.roomType ?? null,
          roomNo: resolvedRoomNo,
          dayOfWeek: day,
          startTime: parsed.startTime,
          endTime: parsed.endTime,
        },
        conflictRows
      );
      if (clash) {
        return NextResponse.json(
          { error: clash.message, conflictType: clash.kind, day: DAY_LABEL_MAP[day] },
          { status: 409 }
        );
      }
    }

    const effDate = parsed.effectiveFrom ? new Date(`${parsed.effectiveFrom}T00:00:00.000Z`) : null;
    const createdSlots = await db.$transaction(
      days.map((day) =>
        db.timetableSlot.create({
          data: {
            collegeId,
            courseId: course.id,
            academicSessionId: parsed.academicSessionId || null,
            academicYear: parsed.academicYear,
            batchSection: parsed.batchSection || "ALL",
            subjectId: subject.id,
            teacherId: parsed.teacherId || null,
            roomId: room?.id ?? null,
            customLocation: parsed.customLocation?.trim() || null,
            classType: parsed.classType,
            dayOfWeek: day,
            startTime: parsed.startTime,
            endTime: parsed.endTime,
            roomNo: resolvedRoomNo,
            effectiveFrom: effDate,
            remarks: parsed.remarks?.trim() || null,
            status: "ACTIVE",
            createdById: ctx.userId,
          },
          include: {
            course: { select: { code: true, name: true } },
            subject: { select: { code: true, name: true } },
            teacher: { select: { fullName: true } },
            room: { select: { roomCode: true, roomName: true } },
          },
        })
      )
    );

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TIMETABLE",
      action: createdSlots.length > 1 ? "CREATE_MULTI_DAY_SLOTS" : "CREATE_SLOT",
      entityType: "TimetableSlot",
      entityId: createdSlots[0]?.id ?? course.id,
      newValue: {
        course: course.name,
        subject: subject.name,
        days: days.map((d) => DAY_LABEL_MAP[d]),
        time: `${parsed.startTime}-${parsed.endTime}`,
        room: resolvedRoomNo,
        classType: parsed.classType,
        batchSection: parsed.batchSection,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        data: createdSlots[0],
        createdCount: createdSlots.length,
        message:
          createdSlots.length > 1
            ? `Scheduled ${createdSlots.length} class slots across ${days.map((d) => DAY_LABEL_MAP[d].slice(0, 3)).join(", ")}!`
            : "Class slot scheduled cleanly!",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
