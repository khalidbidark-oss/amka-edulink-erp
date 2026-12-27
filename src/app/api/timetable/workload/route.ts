import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { getIstDateKey } from "@/lib/ist-date";
import { slotDurationHours } from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const sessionId = req.nextUrl.searchParams.get("sessionId")?.trim() || null;
    const dateKey = req.nextUrl.searchParams.get("date")?.trim() || getIstDateKey();
    const todayDate = new Date(`${dateKey}T00:00:00.000Z`);

    const collegeWhere = buildCollegeWhere(ctx, collegeId);

    const [faculty, slots, templates, approvedLeaves] = await Promise.all([
      db.staffProfile.findMany({
        where: {
          isActive: true,
          status: "ACTIVE",
          ...(collegeId
            ? { OR: [{ collegeId }, { collegeId: null }] }
            : collegeWhere),
        },
        orderBy: [{ fullName: "asc" }],
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          designation: true,
          department: true,
          facultyCategory: true,
          collegeId: true,
        },
      }),
      db.timetableSlot.findMany({
        where: {
          status: "ACTIVE",
          ...collegeWhere,
          ...(sessionId ? { academicSessionId: sessionId } : {}),
        },
        select: {
          id: true,
          teacherId: true,
          classType: true,
          startTime: true,
          endTime: true,
          dayOfWeek: true,
        },
      }),
      collegeId
        ? db.collegePeriodTemplate.findMany({
            where: { collegeId, isBreak: false },
            select: { startTime: true, endTime: true },
          })
        : Promise.resolve([]),
      db.leaveRequest.findMany({
        where: {
          status: "APPROVED",
          startDate: { lte: todayDate },
          endDate: { gte: todayDate },
        },
        select: { staffId: true },
      }),
    ]);

    const onLeaveIds = new Set(approvedLeaves.map((l) => l.staffId));
    const totalWeeklyPeriods = Math.max(30, (templates.length || 6) * 6);

    const stats = faculty.map((f) => {
      const fSlots = slots.filter((s) => s.teacherId === f.id);
      let theoryHours = 0;
      let practicalHours = 0;
      let clinicalHours = 0;
      let otherHours = 0;
      for (const s of fSlots) {
        const hrs = slotDurationHours(s.startTime, s.endTime);
        if (s.classType === "THEORY") theoryHours += hrs;
        else if (s.classType === "PRACTICAL_LAB") practicalHours += hrs;
        else if (s.classType === "CLINICAL_POSTING") clinicalHours += hrs;
        else otherHours += hrs;
      }
      const totalHours = Math.round((theoryHours + practicalHours + clinicalHours + otherHours) * 10) / 10;
      return {
        ...f,
        theoryHours: Math.round(theoryHours * 10) / 10,
        practicalHours: Math.round(practicalHours * 10) / 10,
        clinicalHours: Math.round(clinicalHours * 10) / 10,
        totalHours,
        slotCount: fSlots.length,
        freePeriods: Math.max(0, totalWeeklyPeriods - fSlots.length),
        isOverloaded: totalHours >= 24,
        onLeaveToday: onLeaveIds.has(f.id),
      };
    });

    return NextResponse.json(
      { data: stats, date: dateKey },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
