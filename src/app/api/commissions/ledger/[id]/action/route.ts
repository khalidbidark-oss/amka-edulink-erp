import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("FORCE_UNLOCK"),
    remarks: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("HOLD"),
    remarks: z.string().trim().min(2, "Please provide a reason for hold/cancel").max(300),
  }),
  z.object({
    action: z.literal("RELEASE_HOLD"),
    remarks: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("ADJUST_AMOUNT"),
    grossCommissionInr: z.coerce.number().min(0).max(5000000),
    tdsDeductedInr: z.coerce.number().min(0).max(5000000).optional().default(0),
    remarks: z.string().trim().min(2, "Reason for adjustment is required").max(300),
  }),
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can force unlock, hold, or adjust commissions." },
        { status: 403 }
      );
    }
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const existing = await db.agentCommission.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Commission record not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = actionSchema.parse(body);

    let nextData: Record<string, unknown> = {};
    if (parsed.action === "FORCE_UNLOCK") {
      if (existing.status !== "LOCKED_WAITING_FEE" && existing.status !== "ON_HOLD_CANCELLED") {
        return NextResponse.json(
          { error: `Cannot force unlock a commission currently in status ${existing.status}.` },
          { status: 400 }
        );
      }
      nextData = {
        status: Number(existing.paidAmountInr) > 0 ? "PARTIALLY_PAID" : "PAYABLE",
        unlockedAt: new Date(),
        remarks: parsed.remarks
          ? `[Force Unlocked] ${parsed.remarks}`
          : `[Force Unlocked by ${ctx.fullName}]`,
      };
    } else if (parsed.action === "HOLD") {
      if (existing.status === "PAID") {
        return NextResponse.json(
          { error: "Cannot place a fully PAID commission on hold. Reverse the payout first." },
          { status: 409 }
        );
      }
      nextData = {
        status: "ON_HOLD_CANCELLED",
        remarks: `[On Hold] ${parsed.remarks}`,
      };
    } else if (parsed.action === "RELEASE_HOLD") {
      const paid = Number(existing.paidAmountInr);
      const net = Number(existing.netPayableInr);
      nextData = {
        status: paid >= net - 0.01 ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "PAYABLE",
        remarks: parsed.remarks || `[Released from hold by ${ctx.fullName}]`,
      };
    } else if (parsed.action === "ADJUST_AMOUNT") {
      const paid = Number(existing.paidAmountInr);
      const gross = round2(parsed.grossCommissionInr);
      const tds = round2(Math.min(gross, parsed.tdsDeductedInr));
      const net = round2(Math.max(0, gross - tds));
      if (net + 0.01 < paid) {
        return NextResponse.json(
          { error: `Adjusted net payable (₹${net}) cannot be less than already paid amount (₹${paid}).` },
          { status: 400 }
        );
      }
      const bal = round2(Math.max(0, net - paid));
      nextData = {
        grossCommissionInr: gross,
        tdsDeductedInr: tds,
        netPayableInr: net,
        balancePayableInr: bal,
        status:
          existing.status === "LOCKED_WAITING_FEE"
            ? "LOCKED_WAITING_FEE"
            : bal <= 0.01
              ? "PAID"
              : paid > 0
                ? "PARTIALLY_PAID"
                : "PAYABLE",
        remarks: `[Adjusted] ${parsed.remarks}`,
      };
    }

    const updated = await db.agentCommission.update({
      where: { id },
      data: nextData,
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "COMMISSIONS",
      action: `COMMISSION_${parsed.action}`,
      entityType: "AgentCommission",
      entityId: id,
      oldValue: {
        status: existing.status,
        grossCommissionInr: Number(existing.grossCommissionInr),
        netPayableInr: Number(existing.netPayableInr),
      },
      newValue: {
        status: updated.status,
        grossCommissionInr: Number(updated.grossCommissionInr),
        netPayableInr: Number(updated.netPayableInr),
        remarks: updated.remarks,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: {
        ...updated,
        grossCommissionInr: Number(updated.grossCommissionInr),
        tdsDeductedInr: Number(updated.tdsDeductedInr),
        netPayableInr: Number(updated.netPayableInr),
        paidAmountInr: Number(updated.paidAmountInr),
        balancePayableInr: Number(updated.balancePayableInr),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
