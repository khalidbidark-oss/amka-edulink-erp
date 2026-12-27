import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { assignmentSchema } from "@/lib/validators/phase4";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const data = await db.assignment.findMany({
      where: baseWhere,
      orderBy: { dueAt: "asc" },
      include: {
        college: { select: { code: true } },
        subject: { select: { id: true, code: true, name: true, course: { select: { code: true } } } },
        submissions: {
          where: ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {},
          include: { student: { select: { fullName: true, enrollmentNo: true } } },
        },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:manage");
    const body = await req.json();
    const parsed = assignmentSchema.parse(body);

    const subject = await db.subject.findUnique({ where: { id: parsed.subjectId } });
    if (!subject || (ctx.role !== "SUPER_ADMIN" && subject.collegeId !== ctx.collegeId)) {
      return NextResponse.json({ error: "Subject not found in your college." }, { status: 400 });
    }

    const created = await db.assignment.create({
      data: {
        collegeId: subject.collegeId,
        courseId: subject.courseId,
        academicYear: subject.academicYear,
        subjectId: subject.id,
        title: parsed.title,
        description: parsed.description,
        dueAt: new Date(parsed.dueAt),
        maxMarks: parsed.maxMarks,
        allowLateSubmission: body.allowLateSubmission !== false,
        status: "OPEN",
        createdById: ctx.userId,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
