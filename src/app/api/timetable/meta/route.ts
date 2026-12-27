import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildSelfCollegeWhere } from "@/lib/tenant";
import { getIstDateKey } from "@/lib/ist-date";
import { DEFAULT_PERIOD_TEMPLATE, slotDurationHours } from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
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

    const todayKey = getIstDateKey();
    const todayDate = new Date(`${todayKey}T00:00:00.000Z`);

    const [sessions, courses, rooms, templatesRaw, facultyRaw, subjects, allActiveSlots, approvedLeaves, studentSelf, staffSelf] =
      await Promise.all([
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
          ? db.collegePeriodTemplate.findMany({
              where: { collegeId: activeCollegeId },
              orderBy: { slotOrder: "asc" },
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
                facultyCategory: true,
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
                weeklyHoursTarget: true,
                teacherId: true,
              },
            })
          : Promise.resolve([]),
        db.timetableSlot.findMany({
          where: { status: "ACTIVE" },
          select: { teacherId: true, startTime: true, endTime: true, collegeId: true },
        }),
        db.leaveRequest.findMany({
          where: {
            status: "APPROVED",
            startDate: { lte: todayDate },
            endDate: { gte: todayDate },
          },
          select: { staffId: true },
        }),
        ctx.role === "STUDENT" && ctx.studentProfileId
          ? db.student.findUnique({
              where: { id: ctx.studentProfileId },
              select: { collegeId: true, courseId: true, sessionId: true, currentYear: true },
            })
          : Promise.resolve(null),
        db.staffProfile.findFirst({
          where: { userId: ctx.userId },
          select: { id: true, fullName: true },
        }),
      ]);

    // Auto-seed default bell template for selected college if missing
    let templates = templatesRaw;
    if (activeCollegeId && templates.length === 0) {
      await db.collegePeriodTemplate.createMany({
        data: DEFAULT_PERIOD_TEMPLATE.map((t) => ({ collegeId: activeCollegeId, ...t })),
        skipDuplicates: true,
      });
      templates = await db.collegePeriodTemplate.findMany({
        where: { collegeId: activeCollegeId },
        orderBy: { slotOrder: "asc" },
      });
    }

    const onLeaveSet = new Set(approvedLeaves.map((l) => l.staffId));
    const hoursByFaculty = new Map<string, number>();
    let scheduledCollegeClasses = 0;
    for (const s of allActiveSlots) {
      if (s.collegeId === activeCollegeId) scheduledCollegeClasses++;
      if (s.teacherId) {
        hoursByFaculty.set(
          s.teacherId,
          Math.round(((hoursByFaculty.get(s.teacherId) ?? 0) + slotDurationHours(s.startTime, s.endTime)) * 10) / 10
        );
      }
    }

    const faculty = facultyRaw.map((f) => ({
      ...f,
      weeklyHours: hoursByFaculty.get(f.id) ?? 0,
      onLeaveToday: onLeaveSet.has(f.id),
    }));

    const avgWeeklyLoad =
      faculty.length > 0
        ? Math.round((faculty.reduce((sum, f) => sum + f.weeklyHours, 0) / faculty.length) * 10) / 10
        : 0;

    return NextResponse.json(
      {
        colleges,
        activeCollegeId,
        sessions,
        courses,
        rooms,
        templates,
        faculty,
        subjects,
        selfStudent: studentSelf,
        selfStaffId: staffSelf?.id ?? null,
        todayDate: todayKey,
        kpis: {
          scheduledWeeklyClasses: scheduledCollegeClasses,
          activeSubjects: subjects.length,
          facultyCount: faculty.length,
          avgWeeklyLoad,
          roomsCount: rooms.length,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
