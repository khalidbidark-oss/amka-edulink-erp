import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  DEFAULT_MOU_TERMS,
  ensureAgentMouForAgent,
  ensureSimplifiedMou2026Schema,
  generateNextMouNumber,
  normalizeFeeInclusions,
  normalizePaymentSchedule,
} from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const feeItemSchema = z.object({
  key: z.string().trim().min(1),
  label: z.string().trim().min(1).max(120),
  status: z.enum(["INCLUDED", "EXCLUDED"]),
  included: z.boolean().optional(),
  isCustom: z.boolean().optional(),
  note: z.string().trim().max(240).optional().default(""),
});

const paymentStageSchema = z.object({
  key: z.string().trim().min(1),
  stage: z.string().trim().min(1).max(160),
  dueDate: z.string().trim().max(120).optional().default(""),
  amountNote: z.string().trim().max(160).optional().default(""),
});

const createMouSchema = z.object({
  agentId: z.string().trim().min(1, "Agent is required"),
  academicSessionId: z.string().trim().optional().nullable(),
  effectiveFrom: z.string().trim().optional().nullable(),
  validUntil: z.string().trim().optional().nullable(),
  finalSettlementDeadline: z.string().trim().optional().nullable(),
  authorizedRepName: z.string().trim().max(120).optional().nullable(),
  authorizedRepDesignation: z.string().trim().max(120).optional().nullable(),
  feeInclusions: z.array(feeItemSchema).optional(),
  paymentSchedule: z.array(paymentStageSchema).optional(),
  termsAndConditions: z.string().trim().max(12000).optional(),
  status: z.enum(["DRAFT", "ACTIVE_ISSUED", "SIGNED"]).optional().default("DRAFT"),
  signedCopyUrl: z.string().trim().url().optional().nullable().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    await requirePermission("agents:read");
    await ensureSimplifiedMou2026Schema();

    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agentId")?.trim() || undefined;
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;

    if (agentId) {
      await ensureAgentMouForAgent(agentId).catch(() => undefined);
    }

    const where: Record<string, unknown> = {};
    if (agentId) where.agentId = agentId;
    if (sessionId) where.academicSessionId = sessionId;

    const mous = await db.agentMouAgreement.findMany({
      where,
      include: {
        agent: {
          select: {
            id: true,
            agentCode: true,
            agencyName: true,
            address: true,
            city: true,
            state: true,
            whatsappPhone: true,
            panNumber: true,
            panMasked: true,
            user: { select: { fullName: true, phone: true, email: true } },
          },
        },
        academicSession: { select: { id: true, label: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      {
        mous: mous.map((m) => ({
          id: m.id,
          mouNumber: m.mouNumber,
          agentId: m.agentId,
          agencyName: m.agent.agencyName,
          agentCode: m.agent.agentCode,
          agentName: m.agent.user.fullName,
          agentAddress: m.agent.address,
          agentCity: m.agent.city,
          agentState: m.agent.state,
          agentPhone: m.agent.user.phone || m.agent.whatsappPhone,
          agentEmail: m.agent.user.email,
          agentPanNumber: m.agent.panNumber || m.agent.panMasked,
          academicSessionId: m.academicSessionId,
          sessionLabel: m.academicSession?.label ?? "All Sessions",
          effectiveFrom: m.effectiveFrom ? m.effectiveFrom.toISOString().slice(0, 10) : null,
          validUntil: m.validUntil ? m.validUntil.toISOString().slice(0, 10) : null,
          finalSettlementDeadline: m.finalSettlementDeadline
            ? m.finalSettlementDeadline.toISOString().slice(0, 10)
            : null,
          authorizedRepName: m.authorizedRepName,
          authorizedRepDesignation: m.authorizedRepDesignation || "Director",
          feeInclusions: normalizeFeeInclusions(m.feeInclusionsJson),
          paymentSchedule: normalizePaymentSchedule(m.paymentScheduleJson),
          termsAndConditions: m.termsAndConditions || DEFAULT_MOU_TERMS,
          status: m.status,
          signedCopyUrl: m.signedCopyUrl,
          signedAt: m.signedAt,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:manage");
    await ensureSimplifiedMou2026Schema();

    const parsed = createMouSchema.parse(await req.json());
    const mouNumber = await generateNextMouNumber(db);
    const feeInclusions = normalizeFeeInclusions(parsed.feeInclusions);
    const paymentSchedule = normalizePaymentSchedule(parsed.paymentSchedule);

    const created = await db.agentMouAgreement.create({
      data: {
        mouNumber,
        agentId: parsed.agentId,
        academicSessionId: parsed.academicSessionId || null,
        effectiveFrom: parsed.effectiveFrom ? new Date(parsed.effectiveFrom) : new Date(),
        validUntil: parsed.validUntil ? new Date(parsed.validUntil) : null,
        finalSettlementDeadline: parsed.finalSettlementDeadline
          ? new Date(parsed.finalSettlementDeadline)
          : null,
        authorizedRepName: parsed.authorizedRepName || null,
        authorizedRepDesignation: parsed.authorizedRepDesignation || "Director",
        feeInclusionsJson: feeInclusions as unknown as object,
        paymentScheduleJson: paymentSchedule as unknown as object,
        termsAndConditions: parsed.termsAndConditions || DEFAULT_MOU_TERMS,
        status: parsed.status,
        signedCopyUrl: parsed.signedCopyUrl || null,
        signedAt: parsed.status === "SIGNED" ? new Date() : null,
        createdBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "CREATE_AGENT_MOU",
      entityType: "AgentMouAgreement",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: { mouNumber, agentId: parsed.agentId, status: parsed.status },
    });

    return NextResponse.json({ mou: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
