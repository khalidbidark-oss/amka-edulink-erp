import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import {
  DEFAULT_MOU_TERMS,
  ensureSimplifiedMou2026Schema,
  normalizeFeeInclusions,
  normalizePaymentSchedule,
  toNum,
} from "@/lib/agent-fixed-rates";
import { generateAgentMouPdfBuffer } from "@/lib/pdf/agent-mou-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    await ensureSimplifiedMou2026Schema();
    const { id } = await context.params;

    const mou = await db.agentMouAgreement.findUnique({
      where: { id },
      include: {
        agent: {
          include: {
            user: { select: { fullName: true, phone: true, email: true } },
          },
        },
        academicSession: { select: { id: true, label: true } },
      },
    });
    if (!mou) {
      return NextResponse.json({ error: "MoU agreement not found." }, { status: 404 });
    }

    if (String(ctx.role).toUpperCase() === "AGENT") {
      if (mou.agent.userId !== ctx.userId) {
        return NextResponse.json({ error: "Forbidden: Not your MoU." }, { status: 403 });
      }
    } else {
      await requirePermission("agents:read");
    }

    // Fetch effective course-wise fixed rates for this agent (agent-specific overrides global default)
    const rawRates = await db.agentCourseFixedRate.findMany({
      where: {
        isActive: true,
        OR: [{ agentId: mou.agentId }, { agentId: null }],
        ...(mou.academicSessionId
          ? { OR: [{ academicSessionId: mou.academicSessionId }, { academicSessionId: null }] }
          : {}),
      },
      include: {
        masterCourse: {
          select: { id: true, name: true, code: true, department: true },
        },
      },
      orderBy: [{ masterCourse: { department: "asc" } }, { masterCourse: { name: "asc" } }],
    });

    // Deduplicate by masterCourseId preferring agent-specific + session-specific
    const bestByCourse = new Map<string, (typeof rawRates)[number]>();
    for (const r of rawRates) {
      const prev = bestByCourse.get(r.masterCourseId);
      const score = (x: (typeof rawRates)[number]) =>
        (x.agentId === mou.agentId ? 10 : 1) +
        (mou.academicSessionId && x.academicSessionId === mou.academicSessionId ? 5 : 1);
      if (!prev || score(r) > score(prev)) {
        bestByCourse.set(r.masterCourseId, r);
      }
    }

    const pdf = await generateAgentMouPdfBuffer({
      mouNumber: mou.mouNumber,
      status: mou.status,
      sessionLabel: mou.academicSession?.label ?? "All Academic Sessions",
      effectiveFrom: mou.effectiveFrom ? mou.effectiveFrom.toISOString().slice(0, 10) : "Immediate",
      validUntil: mou.validUntil ? mou.validUntil.toISOString().slice(0, 10) : "Ongoing",
      authorizedRepName: mou.authorizedRepName,
      authorizedRepDesignation: mou.authorizedRepDesignation || "Director",
      finalSettlementDeadline: mou.finalSettlementDeadline
        ? mou.finalSettlementDeadline.toISOString().slice(0, 10)
        : null,
      agent: {
        agencyName: mou.agent.agencyName,
        agentCode: mou.agent.agentCode,
        agentName: mou.agent.user.fullName,
        phone: mou.agent.user.phone || mou.agent.whatsappPhone || "",
        email: mou.agent.user.email,
        address: mou.agent.address || "",
        city: mou.agent.city || "",
        state: mou.agent.state || "",
        panNumber: mou.agent.panNumber || mou.agent.panMasked,
      },
      fixedRates: Array.from(bestByCourse.values()).map((r) => ({
        department: r.department || r.masterCourse.department,
        courseName: r.masterCourse.name,
        courseCode: r.masterCourse.code,
        year1RateInr: toNum(r.year1FixedRateInr),
        subsequentYearRateInr:
          r.subsequentYearRateInr !== null ? toNum(r.subsequentYearRateInr) : null,
        totalPackageRateInr:
          r.totalPackageRateInr !== null ? toNum(r.totalPackageRateInr) : null,
        remarks: r.remarks,
      })),
      feeInclusions: normalizeFeeInclusions(mou.feeInclusionsJson),
      paymentSchedule: normalizePaymentSchedule(mou.paymentScheduleJson),
      termsAndConditions: mou.termsAndConditions || DEFAULT_MOU_TERMS,
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${mou.mouNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
