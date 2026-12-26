import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { detectTimetableClash, timetableSlotSchema } from "@/lib/validators/phase4";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const courseId = req.nextUrl.searchParams.get("courseId");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    let studentCourseId: string | null = null;
    if (ctx.role === "STUDENT" && ctx.studentProfileId) {
      const stu = await db.student.findUnique({
        where: { id: ctx.studentProfileId },
        select: { courseId: true },
      });
      studentCourseId = stu?.courseId ?? null;
    }

    const data = await db.timetableSlot.findMany({
      where: {
        ...baseWhere,
        ...(ctx.role === "STUDENT" && studentCourseId
          ? { courseId: studentCourseId }
          : courseId
            ? { courseId }
            : {}),
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      include: {
        college: { select: { code: true } },
        course: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true, employeeCode: true } },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const body = await req.json();
    const parsed = timetableSlotSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const [course, subject] = await Promise.all([
      db.course.findFirst({ where: { id: parsed.courseId, collegeId } }),
      db.subject.findFirst({ where: { id: parsed.subjectId, collegeId } }),
    ]);
    if (!course || !subject) {
      return NextResponse.json(
        { error: "Course or subject does not belong to this college." },
        { status: 400 }
      );
    }

    const existingSlots = await db.timetableSlot.findMany({
      where: { collegeId, dayOfWeek: parsed.dayOfWeek },
      select: {
        id: true,
        courseId: true,
        teacherId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        roomNo: true,
      },
    });

    const clashError = detectTimetableClash(
      {
        courseId: parsed.courseId,
        teacherId: parsed.teacherId || null,
        dayOfWeek: parsed.dayOfWeek,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomNo: parsed.roomNo,
      },
      existingSlots
    );

    if (clashError) {
      return NextResponse.json({ error: clashError }, { status: 409 });
    }

    const created = await db.timetableSlot.create({
      data: {
        collegeId,
        courseId: parsed.courseId,
        subjectId: parsed.subjectId,
        teacherId: parsed.teacherId || null,
        dayOfWeek: parsed.dayOfWeek,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomNo: parsed.roomNo,
      },
      include: {
        course: { select: { code: true } },
        subject: { select: { code: true, name: true } },
        teacher: { select: { fullName: true } },
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
