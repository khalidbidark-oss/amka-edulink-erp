import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import {
  resolveEffectiveCollegeRate,
  resolveEffectiveFixedRate,
  toNum,
} from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("admissions:confirm");
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agentId")?.trim() || null;
    const collegeId = searchParams.get("collegeId")?.trim() || "";
    const courseId = searchParams.get("courseId")?.trim() || "";
    const sessionId = searchParams.get("sessionId")?.trim() || null;

    if (!collegeId || !courseId) {
      return NextResponse.json(
        { lockedAmkaRateInr: null, lockedCollegeRateInr: null },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const course = await db.course.findUnique({
      where: { id: courseId },
      select: { masterCourseId: true },
    });
    const masterCourseId = course?.masterCourseId;
    if (!masterCourseId) {
      return NextResponse.json(
        { lockedAmkaRateInr: null, lockedCollegeRateInr: null },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const [amkaRate, colRate] = await Promise.all([
      resolveEffectiveFixedRate({
        agentId,
        collegeId,
        masterCourseId,
        academicSessionId: sessionId,
      }),
      resolveEffectiveCollegeRate({
        collegeId,
        masterCourseId,
        academicSessionId: sessionId,
      }),
    ]);

    return NextResponse.json(
      {
        lockedAmkaRateInr: amkaRate ? toNum(amkaRate.year1FixedRateInr) : null,
        lockedCollegeRateInr: colRate ? toNum(colRate.agreedCollegeRateInr) : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
