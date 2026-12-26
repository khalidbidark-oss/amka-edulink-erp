import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import {
  computeAttendancePercentage,
  studentAttendanceSchema,
} from "@/lib/validators/phase4";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const { searchParams } = req.nextUrl;
    const courseId = searchParams.get("courseId");
    const baseWhere = buildCollegeWhere(ctx, searchParams.get("collegeId"));

    const records = await db.attendanceRecord.findMany({
      where: {
        ...baseWhere,
        ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
        ...(courseId ? { session: { courseId } } : {}),
      },
      include: {
        student: { select: { id: true, fullName: true, enrollmentNo: true, course: { select: { code: true } } } },
        session: { select: { date: true, subject: { select: { code: true, name: true } } } },
      },
      orderBy: { session: { date: "desc" } },
    });

    // Build per-student monthly/overall summary + low attendance (<75%) alerts
    const grouped = new Map<
      string,
      { studentId: string; fullName: string; enrollmentNo: string; courseCode: string; statuses: typeof records[number]["status"][] }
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

    return NextResponse.json({
      summary,
      lowAttendanceAlerts,
      recentRecords: records.slice(0, 40),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:mark");
    const body = await req.json();
    const parsed = studentAttendanceSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const course = await db.course.findFirst({ where: { id: parsed.courseId, collegeId } });
    if (!course) {
      return NextResponse.json({ error: "Course does not belong to this college." }, { status: 400 });
    }

    const session = await db.attendanceSession.create({
      data: {
        collegeId,
        courseId: course.id,
        subjectId: parsed.subjectId || null,
        date: new Date(parsed.date),
        markedById: ctx.userId,
        remarks: parsed.remarks || null,
        records: {
          create: parsed.entries.map((e) => ({
            collegeId,
            studentId: e.studentId,
            status: e.status,
          })),
        },
      },
      include: { records: true },
    });

    return NextResponse.json({ data: session }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
