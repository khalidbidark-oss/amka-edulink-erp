import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection, VoucherType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateNextJournalVoucherNo } from "@/lib/agent-commission-engine";
import {
  ensureAgentAmkaPaymentChartAccounts,
  ensureAgentFixedRates2026Schema,
  toNum,
} from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can reverse Agent-to-AMKA payment vouchers." },
        { status: 403 }
      );
    }
    await ensureAgentFixedRates2026Schema();
    const { id } = await context.params;

    const payment = await db.agentAmkaPayment.findUnique({
      where: { id },
      include: {
        agent: { select: { agentCode: true, agencyName: true } },
        depositAccount: { select: { id: true, name: true, bookType: true, collegeId: true } },
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment voucher not found." }, { status: 404 });
    }
    if (payment.status === "REVERSED") {
      return NextResponse.json({ error: "This payment is already reversed." }, { status: 400 });
    }

    const amt = toNum(payment.amountInr);

    await db.$transaction(async (tx) => {
      const revJvNo = await generateNextJournalVoucherNo(tx, "AGREV");
      const { incomeAcc, assetAcc } = await ensureAgentAmkaPaymentChartAccounts(
        tx,
        payment.collegeId ?? payment.depositAccount.collegeId,
        payment.depositAccount.bookType
      );

      await tx.journalVoucher.create({
        data: {
          voucherNo: revJvNo,
          collegeId: payment.collegeId ?? payment.depositAccount.collegeId,
          voucherType: VoucherType.JOURNAL,
          voucherDate: new Date(),
          narration: `REVERSAL of Agent Payment ${payment.voucherNo} (${payment.agent.agencyName})`,
          referenceType: "AGENT_AMKA_PAYMENT_REVERSAL",
          referenceId: payment.voucherNo,
          totalDebit: amt,
          totalCredit: amt,
          isVerified: true,
          createdById: ctx.userId,
          lines: {
            create: [
              { accountId: incomeAcc.id, debit: amt, credit: 0, lineNote: `Reversal ${payment.voucherNo}` },
              { accountId: assetAcc.id, debit: 0, credit: amt, lineNote: `Debit ${payment.depositAccount.name}` },
            ],
          },
        },
      });

      await tx.ledgerTransaction.create({
        data: {
          collegeId: payment.depositAccount.collegeId,
          accountBookId: payment.depositAccount.id,
          direction: LedgerDirection.EXPENSE,
          amount: amt,
          voucherNo: `${payment.voucherNo}-REV`,
          voucherType: "REVERSAL",
          partyName: `${payment.agent.agencyName} (${payment.agent.agentCode})`,
          referenceType: "AGENT_AMKA_PAYMENT_REVERSAL",
          referenceId: payment.voucherNo,
          description: `Reversal of Agent Payment ${payment.voucherNo}`,
          txnDate: new Date(),
          createdById: ctx.userId,
        },
      });

      await tx.agentAmkaPayment.update({
        where: { id },
        data: {
          status: "REVERSED",
          remarks: `${payment.remarks ? `${payment.remarks} | ` : ""}Reversed by ${ctx.fullName}`,
        },
      });
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "REVERSE_AGENT_AMKA_PAYMENT",
      entityType: "AgentAmkaPayment",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { voucherNo: payment.voucherNo, amountInr: amt },
    });

    return NextResponse.json({ reversed: true });
  } catch (error) {
    return handleApiError(error);
  }
}
