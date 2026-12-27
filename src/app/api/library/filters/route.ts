import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildSelfCollegeWhere } from "@/lib/tenant";
import { deriveCourseDurationYears, formatCourseYearOption } from "@/lib/library-lms-2026";

export const dynamic = "force-dynamic";

/**
 * GET /api/library/filters?collegeId=...&courseId=...&year=...
 * Strictly dynamic Super-Admin-driven cascading dropdowns:
 *   College -> Academic Session -> Assigned Course -> Course Year -> Subject
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const requestedCourseId = sp.get("courseId")?.trim() || null;
    const yearRaw = sp.get("year")?.trim();
    const requestedYear = yearRaw !== undefined && yearRaw !== "" ? Number(yearRaw) : null;

    const colleges = await db.college.findMany({
      where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    });

    const activeCollegeId =
      requestedCollegeId && colleges.some((c) => c.id === requestedCollegeId)
        ? requestedCollegeId
        : colleges[0]?.id ?? "";

    const [sessions, rawCourses, settingsRow, existingCopies] = await Promise.all([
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
              code: true,
              name: true,
              department: true,
              level: true,
              durationMonths: true,
              customDurationYears: true,
              masterCourse: { select: { name: true, durationYears: true, department: true } },
            },
          })
        : Promise.resolve([]),
      activeCollegeId
        ? db.librarySetting.findUnique({ where: { collegeId: activeCollegeId } })
        : Promise.resolve(null),
      activeCollegeId
        ? db.bookCopy.findMany({
            where: { collegeId: activeCollegeId },
            select: { accessionNo: true, barcode: true },
          })
        : Promise.resolve([]),
    ]);

    const courses = rawCourses.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.masterCourse?.name || c.name,
      department: c.department || c.masterCourse?.department || "General",
      level: c.level,
      durationYears: deriveCourseDurationYears(c),
    }));

    const selectedCourse = requestedCourseId
      ? courses.find((c) => c.id === requestedCourseId) ?? null
      : null;

    const maxYears = selectedCourse ? selectedCourse.durationYears : 4;
    const courseYears = [
      ...Array.from({ length: maxYears }, (_, i) => ({
        value: i + 1,
        label: formatCourseYearOption(i + 1),
      })),
      { value: 0, label: "Common / All Years" },
    ];

    const subjects = activeCollegeId
      ? await db.subject.findMany({
          where: {
            collegeId: activeCollegeId,
            isActive: true,
            ...(selectedCourse ? { courseId: selectedCourse.id } : {}),
            ...(requestedYear !== null && Number.isFinite(requestedYear) && requestedYear > 0
              ? { academicYear: requestedYear }
              : {}),
          },
          orderBy: [{ academicYear: "asc" }, { code: "asc" }],
          select: { id: true, code: true, name: true, courseId: true, academicYear: true },
        })
      : [];

    const activeCollege = colleges.find((c) => c.id === activeCollegeId) ?? null;
    const accessionPrefix =
      settingsRow?.accessionPrefix?.trim() ||
      (activeCollege ? `${activeCollege.code}-ACC` : "ACC");

    let maxSeq = 0;
    for (const c of existingCopies) {
      const m = (c.accessionNo || c.barcode || "").match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }

    return NextResponse.json(
      {
        colleges,
        activeCollegeId,
        sessions,
        courses,
        courseYears,
        subjects,
        accessionPrefix,
        nextAccessionSeq: maxSeq + 1,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
