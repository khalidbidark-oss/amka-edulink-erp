import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, buildSelfCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:read");
    const isStudent = ctx.role === "STUDENT";
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const baseWhere = buildCollegeWhere(ctx, requestedCollegeId);

    const selfStudent = isStudent && ctx.studentProfileId
      ? await db.student.findUnique({
          where: { id: ctx.studentProfileId },
          select: { id: true, collegeId: true, courseId: true, sessionId: true, currentYear: true, fullName: true },
        })
      : null;

    const [colleges, sessions, courses, subjects, materials, assignments, announcements] =
      await Promise.all([
        db.college.findMany({
          where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        }),
        db.academicSession.findMany({
          where: { isActive: true, ...(requestedCollegeId ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] } : {}) },
          orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
          select: { id: true, label: true, isCurrent: true, collegeId: true },
        }),
        db.course.findMany({
          where: { isActive: true, ...baseWhere },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, collegeId: true, durationMonths: true },
        }),
        db.subject.findMany({
          where: { isActive: true, ...baseWhere },
          orderBy: [{ academicYear: "asc" }, { code: "asc" }],
          select: { id: true, code: true, name: true, courseId: true, academicYear: true },
        }),
        db.studyMaterial.findMany({
          where: {
            ...baseWhere,
            ...(isStudent
              ? {
                  isPublished: true,
                  ...(selfStudent ? { OR: [{ courseId: selfStudent.courseId }, { courseId: null }] } : {}),
                }
              : {}),
          },
          orderBy: { createdAt: "desc" },
          include: {
            college: { select: { code: true, name: true } },
            subject: { select: { id: true, code: true, name: true, academicYear: true, course: { select: { id: true, name: true, code: true } } } },
          },
        }),
        db.assignment.findMany({
          where: {
            ...baseWhere,
            ...(isStudent && selfStudent
              ? { OR: [{ courseId: selfStudent.courseId }, { courseId: null }] }
              : {}),
          },
          orderBy: { dueAt: "asc" },
          include: {
            college: { select: { code: true, name: true } },
            subject: { select: { id: true, code: true, name: true, academicYear: true, course: { select: { id: true, name: true, code: true } } } },
            submissions: {
              where: isStudent ? { studentId: ctx.studentProfileId ?? "__none__" } : {},
              include: { student: { select: { id: true, fullName: true, enrollmentNo: true } } },
            },
          },
        }),
        db.lmsAnnouncement.findMany({
          where: {
            ...baseWhere,
            ...(isStudent && selfStudent
              ? { OR: [{ courseId: selfStudent.courseId }, { courseId: null }] }
              : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 50,
          include: {
            college: { select: { name: true, code: true } },
            course: { select: { name: true, code: true } },
          },
        }),
      ]);

    return NextResponse.json(
      { colleges, sessions, courses, subjects, materials, assignments, announcements, selfStudent },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
