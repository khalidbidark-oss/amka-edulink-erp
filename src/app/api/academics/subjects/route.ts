import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { subjectSchema } from "@/lib/validators/phase4";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const courseId = req.nextUrl.searchParams.get("courseId");

    const data = await db.subject.findMany({
      where: { ...where, ...(courseId ? { courseId } : {}) },
      orderBy: [{ semester: "asc" }, { code: "asc" }],
      include: {
        college: { select: { code: true } },
        course: { select: { id: true, code: true, name: true } },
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
    const parsed = subjectSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const course = await db.course.findFirst({ where: { id: parsed.courseId, collegeId } });
    if (!course) {
      return NextResponse.json({ error: "Course does not belong to this college." }, { status: 400 });
    }

    const created = await db.subject.create({
      data: {
        collegeId,
        courseId: course.id,
        teacherId: parsed.teacherId || null,
        code: parsed.code,
        name: parsed.name,
        semester: parsed.semester,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
