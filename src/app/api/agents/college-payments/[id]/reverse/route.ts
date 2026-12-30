import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection, VoucherType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateNextJournalVoucherNo } from "@/lib/agent-commission-engine";
import {
  ensureAmkaCollegePaymentChartAccounts,
  ensureThreeLedgerAgent2026Schema,
  toNum,
} from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can reverse AMKA-to-College payments." },
        { status: 403 }
      );
    }
    await ensureThreeLedgerAgent2026Schema();
    const { id } = await context.params;

    const payment = await db.amkaCollegePayment.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true } },
        sourceAccount: { select: { id: true, name: true, bookType: true, collegeId: true } },
      },
    });
    if (!payment) return NextResponse.json({ error: "Payment voucher not found." }, { status: 404 });
    if (payment.status === "REVERSED") {
      return NextResponse.json({ error: "Already reversed." }, { status: 400 });
    }

    const amt = toNum(payment.amountInr);
    await db.$transaction(async (tx) => {
      const revJvNo = await generateNextJournalVoucherNo(tx, "COLREV");
      const { expenseAcc, assetAcc } = await ensureAmkaCollegePaymentChartAccounts(
        tx,
        payment.collegeId,
        payment.sourceAccount.bookType
      );

      await tx.journalVoucher.create({
        data: {
          voucherNo: revJvNo,
          collegeId: payment.collegeId,
          voucherType: VoucherType.JOURNAL,
          voucherDate: new Date(),
          narration: `REVERSAL of College Payment ${payment.voucherNo} (${payment.college.name})`,
          referenceType: "AMKA_COLLEGE_PAYMENT_REVERSAL",
          referenceId: payment.voucherNo,
          totalDebit: amt,
          totalCredit: amt,
          isVerified: true,
          createdById: ctx.userId,
          lines: {
            create: [
              { accountId: assetAcc.id, debit: amt, credit: 0, lineNote: `Restore ${payment.sourceAccount.name}` },
              { accountId: expenseAcc.id, debit: 0, credit: amt, lineNote: `Reversal ${payment.voucherNo}` },
            ],
          },
        },
      });

      await tx.ledgerTransaction.create({
        data: {
          collegeId: payment.sourceAccount.collegeId,
          accountBookId: payment.sourceAccount.id,
          direction: LedgerDirection.INCOME,
          amount: amt,
          voucherNo: `${payment.voucherNo}-REV`,
          voucherType: "REVERSAL",
          partyName: `${payment.college.name} (${payment.college.code})`,
          referenceType: "AMKA_COLLEGE_PAYMENT_REVERSAL",
          referenceId: payment.voucherNo,
          description: `Reversal of College Payment ${payment.voucherNo}`,
          txnDate: new Date(),
          createdById: ctx.userId,
        },
      });

      await tx.amkaCollegePayment.update({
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
      action: "REVERSE_AMKA_COLLEGE_PAYMENT",
      entityType: "AmkaCollegePayment",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { voucherNo: payment.voucherNo, amountInr: amt },
    });

    return NextResponse.json({ reversed: true });
  } catch (error) {
    return handleApiError(error);
  }
}
