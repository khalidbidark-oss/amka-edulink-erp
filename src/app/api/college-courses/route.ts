import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { getEffectiveDurationLabel } from "@/lib/course-duration";

export const dynamic = "force-dynamic";

/**
 * GET /api/college-courses?collegeId=...
 * Returns the full Master Course catalog merged with tick-mark mapping state for the selected college.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || (!isSuperAdmin ? ctx.collegeId : null);
    const overview = req.nextUrl.searchParams.get("overview") === "true";

    if (overview || !collegeId) {
      const offerings = await db.course.findMany({
        where: {
          ...(!isSuperAdmin && ctx.collegeId ? { collegeId: ctx.collegeId } : {}),
          ...(collegeId ? { collegeId } : {}),
        },
        orderBy: [{ college: { name: "asc" } }, { name: "asc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          university: { select: { id: true, name: true, code: true } },
          masterCourse: {
            select: {
              id: true,
              name: true,
              code: true,
              level: true,
              durationYears: true,
              durationMonthsExtra: true,
              durationLabel: true,
              durationNote: true,
            },
          },
          yearFeeStructures: {
            orderBy: { yearNumber: "asc" },
            select: {
              id: true,
              yearNumber: true,
              yearLabel: true,
              totalAmount: true,
              session: { select: { label: true } },
            },
          },
          _count: {
            select: { students: true, applications: true },
          },
        },
      });

      const data = offerings.map((o) => ({
        ...o,
        effectiveDurationLabel: getEffectiveDurationLabel(o),
        effectiveYears:
          o.customDurationYears ?? o.masterCourse?.durationYears ?? Math.max(1, Math.floor(o.durationMonths / 12)),
      }));

      return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
    }

    if (!isSuperAdmin) assertCollegeAccess(ctx, collegeId);

    const [college, masterCourses, mapped] = await Promise.all([
      db.college.findUnique({
        where: { id: collegeId },
        include: { university: { select: { id: true, name: true, code: true } } },
      }),
      db.masterCourse.findMany({
        orderBy: [{ isActive: "desc" }, { level: "asc" }, { name: "asc" }],
      }),
      db.course.findMany({
        where: { collegeId },
        include: {
          _count: {
            select: {
              students: true,
              applications: true,
              leads: true,
              feeStructures: true,
              yearFeeStructures: true,
              subjects: true,
              exams: true,
            },
          },
        },
      }),
    ]);

    if (!college) {
      return NextResponse.json({ error: "College not found." }, { status: 404 });
    }

    const mappedByMasterId = new Map(
      mapped.filter((m) => m.masterCourseId).map((m) => [m.masterCourseId!, m])
    );

    const checklist = masterCourses.map((mc) => {
      const m = mappedByMasterId.get(mc.id) ?? null;
      const linkedRecords = m
        ? m._count.students +
          m._count.applications +
          m._count.leads +
          m._count.feeStructures +
          m._count.yearFeeStructures +
          m._count.subjects +
          m._count.exams
        : 0;
      return {
        masterCourseId: mc.id,
        name: mc.name,
        code: mc.code,
        department: mc.department,
        level: mc.level,
        defaultDurationYears: mc.durationYears,
        defaultDurationMonthsExtra: mc.durationMonthsExtra,
        defaultTotalMonths: mc.totalMonths,
        defaultDurationLabel: mc.durationLabel,
        durationNote: mc.durationNote,
        eligibility: mc.eligibility,
        masterIsActive: mc.isActive,
        // Mapping state for this college
        assigned: Boolean(m),
        courseId: m?.id ?? null,
        totalSeats: m?.totalSeats ?? 60,
        filledSeats: m?.filledSeats ?? 0,
        customDurationYears: m?.customDurationYears ?? null,
        customDurationMonthsExtra: m?.customDurationMonthsExtra ?? null,
        customDurationLabel: m?.customDurationLabel ?? null,
        affiliationCourseCode: m?.affiliationCourseCode ?? "",
        isActive: m?.isActive ?? true,
        admissionsOpen: m?.admissionsOpen ?? true,
        linkedRecords,
        studentsCount: m?._count.students ?? 0,
      };
    });

    return NextResponse.json(
      {
        college: {
          id: college.id,
          name: college.name,
          code: college.code,
          university: college.university,
        },
        checklist,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
