import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:read");
    const collegeWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const courseId = req.nextUrl.searchParams.get("courseId")?.trim() || null;

    const results = await db.resultPublication.findMany({
      where: {
        ...collegeWhere,
        ...(courseId ? { exam: { courseId } } : {}),
        backlogCount: { gt: 0 },
      },
      orderBy: { publishedAt: "desc" },
      include: {
        student: { select: { id: true, fullName: true, enrollmentNo: true, currentYear: true, phone: true } },
        exam: {
          select: {
            id: true,
            name: true,
            academicYear: true,
            collegeId: true,
            courseId: true,
            sessionId: true,
            course: { select: { name: true, code: true } },
            college: { select: { name: true, code: true } },
          },
        },
      },
    });

    const allPublished = await db.resultPublication.findMany({
      where: { ...collegeWhere, ...(courseId ? { exam: { courseId } } : {}) },
      include: {
        student: { select: { fullName: true, enrollmentNo: true } },
        exam: { select: { name: true, course: { select: { name: true } }, academicYear: true } },
      },
      orderBy: { percentage: "desc" },
    });

    const divisionCounts: Record<string, number> = {
      Distinction: 0,
      "First Class": 0,
      "Second Class": 0,
      Pass: 0,
      "Pass w/ Backlogs": 0,
      Fail: 0,
    };
    for (const r of allPublished) {
      const div = r.overallDivision || (r.resultStatus === "PASS" ? "Pass" : "Fail");
      divisionCounts[div] = (divisionCounts[div] ?? 0) + 1;
    }

    const toppers = allPublished.filter((r) => r.backlogCount === 0).slice(0, 5);

    const marks = await db.examMark.findMany({
      where: { ...collegeWhere, ...(courseId ? { schedule: { exam: { courseId } } } : {}) },
      include: { schedule: { select: { subject: { select: { code: true, name: true } } } } },
    });
    const subjectStatsMap = new Map<string, { code: string; name: string; total: number; pass: number }>();
    for (const m of marks) {
      const k = m.schedule.subject.code;
      const cur = subjectStatsMap.get(k) ?? { code: k, name: m.schedule.subject.name, total: 0, pass: 0 };
      cur.total++;
      if (m.resultStatus === "PASS") cur.pass++;
      subjectStatsMap.set(k, cur);
    }
    const subjectPassRates = Array.from(subjectStatsMap.values()).map((s) => ({
      ...s,
      passPct: s.total > 0 ? Math.round((s.pass / s.total) * 1000) / 10 : 0,
    }));

    return NextResponse.json(
      {
        backlogs: results,
        divisionCounts,
        toppers,
        subjectPassRates,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
