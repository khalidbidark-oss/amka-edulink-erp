import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { examSchema } from "@/lib/validators/phase5";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const data = await db.exam.findMany({
      where: {
        ...baseWhere,
        ...(ctx.role === "STUDENT" ? { isPublished: true } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { code: true, name: true } },
        course: { select: { id: true, code: true, name: true } },
        session: { select: { id: true, label: true } },
        schedules: {
          orderBy: { examDate: "asc" },
          include: {
            subject: { select: { id: true, code: true, name: true } },
            _count: { select: { marks: true } },
          },
        },
        admitCards: {
          where: ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {},
          include: { student: { select: { fullName: true, enrollmentNo: true } } },
        },
        results: {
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
    const ctx = await requirePermission("exams:manage");
    const body = await req.json();
    const parsed = examSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const [course, session] = await Promise.all([
      db.course.findFirst({ where: { id: parsed.courseId, collegeId } }),
      db.academicSession.findFirst({
        where: { id: parsed.sessionId, OR: [{ collegeId }, { collegeId: null }] },
      }),
    ]);
    if (!course || !session) {
      return NextResponse.json({ error: "Course or session does not belong to this college." }, { status: 400 });
    }

    const created = await db.exam.create({
      data: { collegeId, courseId: course.id, sessionId: session.id, name: parsed.name },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
