import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import {
  computeAttendancePercentage,
  studentAttendanceSchema,
} from "@/lib/validators/phase4";
import {
  getAttendanceEntryMode,
  isSuperAdminRole,
} from "@/lib/attendance-policy";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const { searchParams } = req.nextUrl;
    const courseId = searchParams.get("courseId");
    const baseWhere = buildCollegeWhere(ctx, searchParams.get("collegeId"));

    const [records, policyMode] = await Promise.all([
      db.attendanceRecord.findMany({
        where: {
          ...baseWhere,
          ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
          ...(courseId ? { session: { courseId } } : {}),
        },
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              course: { select: { code: true, name: true } },
            },
          },
          session: {
            select: {
              id: true,
              date: true,
              isLocked: true,
              subject: { select: { code: true, name: true } },
            },
          },
        },
        orderBy: [{ session: { date: "desc" } }, { createdAt: "desc" }],
      }),
      getAttendanceEntryMode(),
    ]);

    const grouped = new Map<
      string,
      {
        studentId: string;
        fullName: string;
        enrollmentNo: string;
        courseCode: string;
        statuses: (typeof records)[number]["status"][];
      }
    >();
    for (const r of records) {
      const entry = grouped.get(r.studentId) ?? {
        studentId: r.studentId,
        fullName: r.student.fullName,
        enrollmentNo: r.student.enrollmentNo,
        courseCode: r.student.course.code,
        statuses: [],
      };
      entry.statuses.push(r.status);
      grouped.set(r.studentId, entry);
    }

    const summary = Array.from(grouped.values()).map((g) => ({
      studentId: g.studentId,
      fullName: g.fullName,
      enrollmentNo: g.enrollmentNo,
      courseCode: g.courseCode,
      ...computeAttendancePercentage(g.statuses),
    }));

    const lowAttendanceAlerts = summary.filter((s) => s.isLow);

    return NextResponse.json(
      {
        policyMode,
        summary,
        lowAttendanceAlerts,
        recentRecords: records.slice(0, 120),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const isSuperAdmin = isSuperAdminRole(ctx.role);
    const mode = await getAttendanceEntryMode();

    // Option A (default strict): ONLY SUPER_ADMIN can submit student attendance.
    // Option B (optional): Faculty/Admin with attendance:mark can submit initial unmarked attendance ONCE (auto-locked).
    if (!isSuperAdmin) {
      if (mode !== "ALLOW_INITIAL_STUDENT_SUBMIT") {
        return NextResponse.json(
          { error: "Forbidden: Only Super Admin can enter or modify manual attendance." },
          { status: 403 }
        );
      }
      const allowedInitialRoles = new Set(["COLLEGE_ADMIN", "TEACHER_STAFF"]);
      if (!allowedInitialRoles.has(ctx.role)) {
        return NextResponse.json(
          { error: "Forbidden: Only Super Admin can enter or modify manual attendance." },
          { status: 403 }
        );
      }
    }

    const parsed = studentAttendanceSchema.parse(await req.json());
    const targetDate = new Date(`${parsed.date}T00:00:00.000Z`);

    const course = isSuperAdmin
      ? await db.course.findFirst({
          where: parsed.collegeId
            ? { id: parsed.courseId, collegeId: parsed.collegeId }
            : { id: parsed.courseId },
        })
      : await db.course.findFirst({
          where: {
            id: parsed.courseId,
            collegeId: resolveWriteCollegeId(ctx, parsed.collegeId),
          },
        });
    if (!course) {
      return NextResponse.json({ error: "Course does not exist or does not belong to this college." }, { status: 400 });
    }
    const collegeId = course.collegeId;

    const existingSession = await db.attendanceSession.findFirst({
      where: {
        collegeId,
        courseId: course.id,
        subjectId: parsed.subjectId || null,
        date: targetDate,
      },
      include: { records: true },
    });

    // Lock check: non-Super Admin CANNOT overwrite or re-submit an already-marked session
    if (!isSuperAdmin && existingSession) {
      return NextResponse.json(
        { error: "Forbidden: Attendance for this date is already locked. Only Super Admin can update saved attendance." },
        { status: 403 }
      );
    }

    let session;
    if (existingSession && isSuperAdmin) {
      const existingByStudent = new Map(existingSession.records.map((r) => [r.studentId, r]));
      session = await db.$transaction(async (tx) => {
        for (const e of parsed.entries) {
          const prev = existingByStudent.get(e.studentId);
          const nextSource =
            prev?.source === "BIOMETRIC" || prev?.source === "BIOMETRIC_EDITED"
              ? "BIOMETRIC_EDITED"
              : "MANUAL";
          await tx.attendanceRecord.upsert({
            where: {
              sessionId_studentId: {
                sessionId: existingSession.id,
                studentId: e.studentId,
              },
            },
            update: {
              status: e.status,
              remarks: e.remarks || null,
              source: nextSource,
              isManualOverride: true,
              updatedById: ctx.userId,
              updateReason: parsed.reason || "Updated by Super Admin",
            },
            create: {
              collegeId,
              sessionId: existingSession.id,
              studentId: e.studentId,
              status: e.status,
              remarks: e.remarks || null,
              source: "MANUAL",
              isManualOverride: true,
              updatedById: ctx.userId,
              updateReason: parsed.reason || "Marked by Super Admin",
            },
          });
        }
        return tx.attendanceSession.update({
          where: { id: existingSession.id },
          data: {
            remarks: parsed.remarks || existingSession.remarks,
            isLocked: true,
            updatedById: ctx.userId,
          },
          include: { records: true },
        });
      });
    } else {
      session = await db.attendanceSession.create({
        data: {
          collegeId,
          courseId: course.id,
          subjectId: parsed.subjectId || null,
          date: targetDate,
          markedById: ctx.userId,
          updatedById: ctx.userId,
          remarks: parsed.remarks || null,
          isLocked: true,
          records: {
            create: parsed.entries.map((e) => ({
              collegeId,
              studentId: e.studentId,
              status: e.status,
              remarks: e.remarks || null,
              source: "MANUAL",
              isManualOverride: isSuperAdmin,
              updatedById: ctx.userId,
              updateReason: parsed.reason || (isSuperAdmin ? "Marked by Super Admin" : "Initial submit (locked)"),
            })),
          },
        },
        include: { records: true },
      });
    }

    await writeAuditLog({
      ctx,
      collegeId,
      module: "ATTENDANCE",
      action: isSuperAdmin ? "SUPER_ADMIN_MARK_STUDENTS" : "INITIAL_LOCKED_MARK_STUDENTS",
      entityType: "AttendanceSession",
      entityId: session.id,
      newValue: {
        targetDate: parsed.date,
        courseName: course.name,
        entriesCount: parsed.entries.length,
        isLocked: true,
        reason: parsed.reason || null,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        success: true,
        data: session,
        message: "Student attendance saved and locked immediately against non-Super Admin changes.",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH() {
  return NextResponse.json(
    { error: "Use PATCH /api/attendance/students/[id] to update a student attendance record." },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: "Use DELETE /api/attendance/students/[id] to delete a student attendance record." },
    { status: 405 }
  );
}
