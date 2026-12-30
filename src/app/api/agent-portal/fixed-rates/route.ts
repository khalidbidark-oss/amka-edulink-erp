import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import {
  DEFAULT_MOU_TERMS,
  ensureAgentMouForAgent,
  ensureSimplifiedMou2026Schema,
  normalizeFeeInclusions,
  normalizePaymentSchedule,
  toNum,
} from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { agent } = await requireAgentSession();
    await ensureSimplifiedMou2026Schema();
    await ensureAgentMouForAgent(agent.id).catch(() => undefined);

    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;

    const [rawRates, mous] = await Promise.all([
      db.agentCourseFixedRate.findMany({
        where: {
          isActive: true,
          OR: [{ agentId: agent.id }, { agentId: null }],
          ...(sessionId
            ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] }
            : {}),
        },
        include: {
          masterCourse: {
            select: {
              id: true,
              name: true,
              code: true,
              department: true,
              level: true,
              durationYears: true,
            },
          },
          academicSession: { select: { id: true, label: true } },
        },
        orderBy: [{ masterCourse: { department: "asc" } }, { masterCourse: { name: "asc" } }],
      }),
      db.agentMouAgreement.findMany({
        where: {
          agentId: agent.id,
          ...(sessionId
            ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] }
            : {}),
        },
        include: {
          academicSession: { select: { id: true, label: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Deduplicate by masterCourseId preferring agent-specific over global default
    const bestByCourse = new Map<string, (typeof rawRates)[number]>();
    for (const r of rawRates) {
      const prev = bestByCourse.get(r.masterCourseId);
      const score = (x: (typeof rawRates)[number]) =>
        (x.agentId === agent.id ? 10 : 1) +
        (sessionId && x.academicSessionId === sessionId ? 5 : 1);
      if (!prev || score(r) > score(prev)) {
        bestByCourse.set(r.masterCourseId, r);
      }
    }

    return NextResponse.json(
      {
        agent: {
          id: agent.id,
          agentCode: agent.agentCode,
          agencyName: agent.agencyName,
        },
        rates: Array.from(bestByCourse.values()).map((r) => ({
          id: r.id,
          isAgentSpecific: r.agentId === agent.id,
          sessionLabel: r.academicSession?.label ?? "All Sessions",
          department: r.department || r.masterCourse.department,
          masterCourseId: r.masterCourseId,
          courseName: r.masterCourse.name,
          courseCode: r.masterCourse.code,
          durationYears: r.masterCourse.durationYears,
          year1FixedRateInr: toNum(r.year1FixedRateInr),
          subsequentYearRateInr:
            r.subsequentYearRateInr !== null ? toNum(r.subsequentYearRateInr) : null,
          totalPackageRateInr:
            r.totalPackageRateInr !== null ? toNum(r.totalPackageRateInr) : null,
          remarks: r.remarks,
        })),
        mous: mous.map((m) => ({
          id: m.id,
          mouNumber: m.mouNumber,
          sessionLabel: m.academicSession?.label ?? "All Sessions",
          effectiveFrom: m.effectiveFrom ? m.effectiveFrom.toISOString().slice(0, 10) : null,
          validUntil: m.validUntil ? m.validUntil.toISOString().slice(0, 10) : null,
          finalSettlementDeadline: m.finalSettlementDeadline
            ? m.finalSettlementDeadline.toISOString().slice(0, 10)
            : null,
          feeInclusions: normalizeFeeInclusions(m.feeInclusionsJson),
          paymentSchedule: normalizePaymentSchedule(m.paymentScheduleJson),
          termsAndConditions: m.termsAndConditions || DEFAULT_MOU_TERMS,
          status: m.status,
          signedCopyUrl: m.signedCopyUrl,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
