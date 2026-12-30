import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  ensureSimplifiedMou2026Schema,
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

const patchMouSchema = z.object({
  academicSessionId: z.string().trim().optional().nullable(),
  effectiveFrom: z.string().trim().optional().nullable(),
  validUntil: z.string().trim().optional().nullable(),
  finalSettlementDeadline: z.string().trim().optional().nullable(),
  authorizedRepName: z.string().trim().max(120).optional().nullable(),
  authorizedRepDesignation: z.string().trim().max(120).optional().nullable(),
  feeInclusions: z.array(feeItemSchema).optional(),
  paymentSchedule: z.array(paymentStageSchema).optional(),
  termsAndConditions: z.string().trim().max(12000).optional(),
  status: z.enum(["DRAFT", "ACTIVE_ISSUED", "SIGNED"]).optional(),
  signedCopyUrl: z.string().trim().url().optional().nullable().or(z.literal("")),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    await ensureSimplifiedMou2026Schema();
    const { id } = await context.params;
    const parsed = patchMouSchema.parse(await req.json());

    const existing = await db.agentMouAgreement.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "MoU agreement not found." }, { status: 404 });
    }

    const updated = await db.agentMouAgreement.update({
      where: { id },
      data: {
        ...(parsed.academicSessionId !== undefined
          ? { academicSessionId: parsed.academicSessionId || null }
          : {}),
        ...(parsed.effectiveFrom !== undefined
          ? { effectiveFrom: parsed.effectiveFrom ? new Date(parsed.effectiveFrom) : null }
          : {}),
        ...(parsed.validUntil !== undefined
          ? { validUntil: parsed.validUntil ? new Date(parsed.validUntil) : null }
          : {}),
        ...(parsed.finalSettlementDeadline !== undefined
          ? {
              finalSettlementDeadline: parsed.finalSettlementDeadline
                ? new Date(parsed.finalSettlementDeadline)
                : null,
            }
          : {}),
        ...(parsed.authorizedRepName !== undefined
          ? { authorizedRepName: parsed.authorizedRepName || null }
          : {}),
        ...(parsed.authorizedRepDesignation !== undefined
          ? { authorizedRepDesignation: parsed.authorizedRepDesignation || null }
          : {}),
        ...(parsed.feeInclusions !== undefined
          ? { feeInclusionsJson: normalizeFeeInclusions(parsed.feeInclusions) as unknown as object }
          : {}),
        ...(parsed.paymentSchedule !== undefined
          ? { paymentScheduleJson: normalizePaymentSchedule(parsed.paymentSchedule) as unknown as object }
          : {}),
        ...(parsed.termsAndConditions !== undefined
          ? { termsAndConditions: parsed.termsAndConditions }
          : {}),
        ...(parsed.status !== undefined
          ? {
              status: parsed.status,
              signedAt: parsed.status === "SIGNED" ? existing.signedAt ?? new Date() : existing.signedAt,
            }
          : {}),
        ...(parsed.signedCopyUrl !== undefined
          ? { signedCopyUrl: parsed.signedCopyUrl || null }
          : {}),
      },
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "UPDATE_AGENT_MOU",
      entityType: "AgentMouAgreement",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { status: updated.status },
    });

    return NextResponse.json({ mou: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can delete MoU agreements." },
        { status: 403 }
      );
    }
    await ensureSimplifiedMou2026Schema();
    const { id } = await context.params;
    await db.agentMouAgreement.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "DELETE_AGENT_MOU",
      entityType: "AgentMouAgreement",
      entityId: id,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
