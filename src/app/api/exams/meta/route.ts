import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildSelfCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    const colleges = await db.college.findMany({
      where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    });

    const activeCollegeId =
      requestedCollegeId && colleges.some((c) => c.id === requestedCollegeId)
        ? requestedCollegeId
        : ctx.collegeId && colleges.some((c) => c.id === ctx.collegeId)
          ? ctx.collegeId
          : colleges[0]?.id ?? "";

    const [sessions, courses, rooms, faculty, subjects, studentSelf] = await Promise.all([
      db.academicSession.findMany({
        where: {
          isActive: true,
          ...(activeCollegeId
            ? { OR: [{ collegeId: activeCollegeId }, { collegeId: null }] }
            : {}),
        },
        orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
        select: { id: true, label: true, isCurrent: true, collegeId: true, status: true },
      }),
      activeCollegeId
        ? db.course.findMany({
            where: { collegeId: activeCollegeId, isActive: true },
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              code: true,
              durationMonths: true,
              masterCourseId: true,
            },
          })
        : Promise.resolve([]),
      activeCollegeId
        ? db.collegeRoom.findMany({
            where: { collegeId: activeCollegeId, isActive: true },
            orderBy: [{ roomType: "asc" }, { roomCode: "asc" }],
            select: { id: true, roomCode: true, roomName: true, roomType: true, capacity: true },
          })
        : Promise.resolve([]),
      activeCollegeId
        ? db.staffProfile.findMany({
            where: {
              isActive: true,
              status: "ACTIVE",
              OR: [{ collegeId: activeCollegeId }, { collegeId: null }],
            },
            orderBy: { fullName: "asc" },
            select: {
              id: true,
              employeeCode: true,
              fullName: true,
              designation: true,
              department: true,
            },
          })
        : Promise.resolve([]),
      activeCollegeId
        ? db.subject.findMany({
            where: { collegeId: activeCollegeId, isActive: true },
            orderBy: [{ academicYear: "asc" }, { code: "asc" }],
            select: {
              id: true,
              courseId: true,
              code: true,
              name: true,
              academicYear: true,
              semester: true,
              subjectType: true,
            },
          })
        : Promise.resolve([]),
      ctx.role === "STUDENT" && ctx.studentProfileId
        ? db.student.findUnique({
            where: { id: ctx.studentProfileId },
            select: {
              id: true,
              collegeId: true,
              courseId: true,
              sessionId: true,
              currentYear: true,
              fullName: true,
              enrollmentNo: true,
            },
          })
        : Promise.resolve(null),
    ]);

    return NextResponse.json(
      {
        colleges,
        activeCollegeId,
        sessions,
        courses,
        rooms,
        faculty,
        subjects,
        selfStudent: studentSelf,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
