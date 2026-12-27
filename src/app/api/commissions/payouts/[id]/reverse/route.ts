import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

const reverseSchema = z.object({
  reason: z.string().trim().min(3, "Please provide a reversal reason").max(300),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may reverse or void a payout voucher." },
        { status: 403 }
      );
    }
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const body = await req.json();
    const parsed = reverseSchema.parse(body);

    const reversed = await db.$transaction(
      async (tx) => {
        const payout = await tx.agentPayout.findUnique({ where: { id } });
        if (!payout) {
          throw Object.assign(new Error("Payout voucher not found."), { status: 404 });
        }
        if (payout.status === "REVERSED") {
          throw Object.assign(new Error("This payout voucher is already reversed."), { status: 409 });
        }

        // 1. Restore linked agent_commissions balances
        const items = Array.isArray(payout.commissionIdsJson)
          ? (payout.commissionIdsJson as Array<{ commissionId?: string; amount?: number }>)
          : [];
        for (const item of items) {
          if (!item.commissionId || !item.amount) continue;
          const comm = await tx.agentCommission.findUnique({ where: { id: item.commissionId } });
          if (!comm) continue;
          const newPaid = Math.max(0, round2(Number(comm.paidAmountInr) - Number(item.amount)));
          const newBal = Math.min(
            Number(comm.netPayableInr),
            round2(Number(comm.netPayableInr) - newPaid)
          );
          await tx.agentCommission.update({
            where: { id: comm.id },
            data: {
              paidAmountInr: newPaid,
              balancePayableInr: newBal,
              status: newPaid <= 0.01 ? "PAYABLE" : "PARTIALLY_PAID",
            },
          });
        }

        // 2. Remove linked LedgerTransaction to restore AccountBook balance atomically
        if (payout.ledgerTransactionId) {
          await tx.ledgerTransaction
            .delete({ where: { id: payout.ledgerTransactionId } })
            .catch(() => null);
        } else {
          await tx.ledgerTransaction
            .deleteMany({
              where: {
                referenceType: "AGENT_PAYOUT",
                referenceId: payout.payoutVoucherNo,
              },
            })
            .catch(() => null);
        }

        // 3. Remove linked JournalVoucher (cascade deletes JournalLine) so books stay balanced
        if (payout.journalVoucherId) {
          await tx.journalVoucher
            .delete({ where: { id: payout.journalVoucherId } })
            .catch(() => null);
        }

        // 4. Mark payout voucher REVERSED (kept permanently for audit trail!)
        return tx.agentPayout.update({
          where: { id },
          data: {
            status: "REVERSED",
            reversedAt: new Date(),
            reversedBy: ctx.fullName,
            reversalReason: parsed.reason,
          },
        });
      },
      { maxWait: 10000, timeout: 25000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: reversed.collegeId,
      module: "COMMISSIONS",
      action: "REVERSE_AGENT_PAYOUT",
      entityType: "AgentPayout",
      entityId: id,
      newValue: {
        payoutVoucherNo: reversed.payoutVoucherNo,
        reason: parsed.reason,
        netReversed: Number(reversed.netPaidAmount),
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Payout ${reversed.payoutVoucherNo} reversed and Accounts balance restored.`,
    });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && typeof err.status === "number") {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Reversal failed" },
        { status: err.status }
      );
    }
    return handleApiError(err);
  }
}
