import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  DayBookClosingStatus,
  LedgerDirection,
  PettyCashMode,
  PettyCashTxnType,
} from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateSequentialPettyVoucherNo } from "@/lib/finance-helpers";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const floatSchema = z.object({
  walletId: z.string().min(1),
  sourceBookId: z.string().min(1),
  amount: z.coerce.number().positive(),
  txnDate: z.string().optional(),
  remarks: z.string().trim().max(240).optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuper && !hasPermission(ctx.role, "daybook:verify")) {
      return NextResponse.json(
        { error: "Forbidden: Only Accountant or Super Admin can issue Petty Cash Float." },
        { status: 403 }
      );
    }

    const parsed = floatSchema.parse(await req.json());
    const dateKey = parsed.txnDate || getIstDateKey();
    const dbDate = new Date(`${dateKey}T00:00:00.000Z`);

    const [wallet, sourceBook] = await Promise.all([
      db.pettyCashWallet.findUnique({ where: { id: parsed.walletId } }),
      db.accountBook.findUnique({ where: { id: parsed.sourceBookId } }),
    ]);
    if (!wallet) return NextResponse.json({ error: "Petty cash wallet not found." }, { status: 404 });
    if (!sourceBook) return NextResponse.json({ error: "Source Cash/Bank book not found." }, { status: 404 });

    const created = await db.$transaction(async (tx) => {
      const voucherNo = await generateSequentialPettyVoucherNo(tx);
      const ledger = await tx.ledgerTransaction.create({
        data: {
          collegeId: sourceBook.collegeId,
          accountBookId: sourceBook.id,
          direction: LedgerDirection.PAYOUT,
          amount: parsed.amount,
          voucherNo,
          voucherType: "FLOAT_ISSUE",
          partyName: wallet.name,
          referenceType: "PETTY_CASH_FLOAT",
          description: `Petty Cash Float issued to ${wallet.name}${parsed.remarks ? ` — ${parsed.remarks}` : ""}`,
          txnDate: dbDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });

      const petty = await tx.pettyCashTransaction.create({
        data: {
          voucherNo,
          walletId: wallet.id,
          collegeId: wallet.collegeId,
          txnDate: dbDate,
          txnType: PettyCashTxnType.FLOAT_TOPUP,
          category: "Float / Imprest Top-Up",
          partyName: `From ${sourceBook.name}`,
          amount: parsed.amount,
          mode: PettyCashMode.PETTY_CASH,
          sourceBookId: sourceBook.id,
          remarks: parsed.remarks || null,
          status: DayBookClosingStatus.VERIFIED,
          createdById: ctx.userId,
          verifiedById: ctx.userId,
          verifiedAt: new Date(),
          ledgerTxnId: ledger.id,
        },
      });

      await tx.pettyCashWallet.update({
        where: { id: wallet.id },
        data: {
          currentBalance: { increment: parsed.amount },
          openingFloat: Number(wallet.openingFloat) === 0 ? parsed.amount : undefined,
        },
      });

      const sourceCoa = await tx.chartOfAccount.findFirst({
        where: { accountBookId: sourceBook.id },
        select: { id: true },
      });
      await postJournalVoucherInTx(tx, {
        collegeId: wallet.collegeId,
        voucherTypeCode: "CONTRA",
        voucherDate: dbDate,
        narration: `Petty Cash Float issued from ${sourceBook.name} to ${wallet.name}`,
        referenceType: "PETTY_CASH_FLOAT",
        referenceId: petty.id,
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines: [
          { accountCode: "1002", debit: parsed.amount, credit: 0, lineNote: wallet.name },
          {
            ...(sourceCoa ? { accountId: sourceCoa.id } : { accountCode: sourceBook.bookType === "BANK" ? "1010" : "1001" }),
            debit: 0,
            credit: parsed.amount,
            lineNote: sourceBook.name,
          },
        ],
      });

      return petty;
    });

    await writeAuditLog({
      ctx,
      collegeId: wallet.collegeId,
      module: "DAY_BOOK",
      action: "ISSUE_PETTY_CASH_FLOAT",
      entityType: "PettyCashWallet",
      entityId: wallet.id,
      newValue: { amount: parsed.amount, sourceBook: sourceBook.name, voucherNo: created.voucherNo },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: created,
      message: `Issued ₹${parsed.amount.toLocaleString("en-IN")} float to ${wallet.name} (${created.voucherNo}).`,
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
