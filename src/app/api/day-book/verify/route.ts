import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AccountBookType,
  DayBookClosingStatus,
  LedgerDirection,
  PettyCashMode,
  PettyCashTxnType,
  VoucherType,
} from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  postBalancedJournal,
  resolveOrCreateBook,
} from "@/lib/finance-helpers";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  closingId: z.string().min(1),
  action: z.enum(["VERIFY", "RETURN", "UNLOCK"]),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const parsed = verifySchema.parse(await req.json());

    if (parsed.action === "UNLOCK") {
      if (!isSuper) {
        return NextResponse.json(
          { error: "Forbidden: Only Super Admin can unlock a submitted or verified Day Book closing." },
          { status: 403 }
        );
      }
    } else if (!isSuper && !hasPermission(ctx.role, "daybook:verify")) {
      return NextResponse.json(
        { error: "Forbidden: Only Accountant or Super Admin can verify Day Book closings." },
        { status: 403 }
      );
    }

    const closing = await db.dayBookClosing.findUnique({
      where: { id: parsed.closingId },
      include: {
        wallet: true,
        transactions: true,
      },
    });
    if (!closing) {
      return NextResponse.json({ error: "Day Book closing not found." }, { status: 404 });
    }

    if (parsed.action === "RETURN") {
      await db.$transaction(async (tx) => {
        await tx.dayBookClosing.update({
          where: { id: closing.id },
          data: {
            status: DayBookClosingStatus.RETURNED,
            remarks: parsed.remarks || "Returned for clarification",
            verifiedById: ctx.userId,
          },
        });
        await tx.pettyCashTransaction.updateMany({
          where: { closingId: closing.id },
          data: { status: DayBookClosingStatus.RETURNED },
        });
      });
      await writeAuditLog({
        ctx,
        collegeId: closing.collegeId,
        module: "DAY_BOOK",
        action: "RETURN_DAY_CLOSING",
        entityType: "DayBookClosing",
        entityId: closing.id,
        newValue: { remarks: parsed.remarks },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, message: "Day Book closing returned to Admission Handler for clarification." });
    }

    if (parsed.action === "UNLOCK") {
      await db.$transaction(async (tx) => {
        await tx.dayBookClosing.update({
          where: { id: closing.id },
          data: {
            status: DayBookClosingStatus.OPEN,
            remarks: parsed.remarks || "Unlocked by Super Admin",
          },
        });
        await tx.pettyCashTransaction.updateMany({
          where: { closingId: closing.id },
          data: { status: DayBookClosingStatus.OPEN },
        });
      });
      await writeAuditLog({
        ctx,
        collegeId: closing.collegeId,
        module: "DAY_BOOK",
        action: "UNLOCK_DAY_CLOSING",
        entityType: "DayBookClosing",
        entityId: closing.id,
        newValue: { remarks: parsed.remarks },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, message: "Day Book closing unlocked for editing." });
    }

    // VERIFY & POST TO MAIN ACCOUNTS (atomic, idempotent)
    if (closing.status === DayBookClosingStatus.VERIFIED && closing.ledgerPostedAt) {
      return NextResponse.json({ error: "Already verified and posted to Main Accounts." }, { status: 409 });
    }

    const fallbackCollege = closing.collegeId
      ? { id: closing.collegeId }
      : await db.college.findFirst({ where: { isActive: true }, select: { id: true } });
    if (!fallbackCollege) {
      return NextResponse.json({ error: "No active college available to post ledger entries." }, { status: 400 });
    }

    const expenseTxns = closing.transactions.filter(
      (t) => t.txnType === PettyCashTxnType.EXPENSE && !t.ledgerTxnId
    );
    const totalAmount = expenseTxns.reduce((s, t) => s + Number(t.amount), 0);

    await db.$transaction(
      async (tx) => {
        const cashBook = await resolveOrCreateBook(tx, fallbackCollege.id, AccountBookType.CASH);
        const bankBook = await resolveOrCreateBook(tx, fallbackCollege.id, AccountBookType.BANK);

        for (const item of expenseTxns) {
          const targetBook = item.mode === PettyCashMode.OFFICE_UPI ? bankBook : cashBook;
          const ledger = await tx.ledgerTransaction.create({
            data: {
              collegeId: fallbackCollege.id,
              accountBookId: targetBook.id,
              direction: LedgerDirection.EXPENSE,
              amount: item.amount,
              voucherNo: item.voucherNo,
              voucherType: "DAY_BOOK_POST",
              partyName: item.partyName,
              referenceType: "DAY_BOOK",
              referenceId: item.id,
              description: `[Day Book] ${item.category} — ${item.partyName}${item.billNo ? ` (Bill: ${item.billNo})` : ""}`,
              txnDate: item.txnDate,
              billStorageKey: item.billStorageKey,
              billStorageDriver: item.billStorageDriver,
              billMimeType: item.billMimeType,
              isLocked: true,
              pettyCashClosingId: closing.id,
              createdById: ctx.userId,
            },
          });

          await tx.pettyCashTransaction.update({
            where: { id: item.id },
            data: {
              status: DayBookClosingStatus.VERIFIED,
              verifiedById: ctx.userId,
              verifiedAt: new Date(),
              ledgerTxnId: ledger.id,
            },
          });
        }

        if (totalAmount > 0) {
          await postBalancedJournal(tx, {
            collegeId: closing.collegeId,
            voucherType: VoucherType.DAY_BOOK_POST,
            voucherDate: closing.closingDate,
            narration: `Verified Day Book Expenses — ${closing.wallet.name} (${closing.closingDate.toISOString().slice(0, 10)})`,
            referenceType: "DayBookClosing",
            referenceId: closing.id,
            createdById: ctx.userId,
            verifiedById: ctx.userId,
            lines: [
              { accountCode: "4003", debit: totalAmount, credit: 0, note: `${expenseTxns.length} verified expense(s)` },
              { accountCode: "1002", debit: 0, credit: totalAmount, note: closing.wallet.name },
            ],
          });
        }

        await tx.dayBookClosing.update({
          where: { id: closing.id },
          data: {
            status: DayBookClosingStatus.VERIFIED,
            verifiedById: ctx.userId,
            verifiedAt: new Date(),
            ledgerPostedAt: new Date(),
            remarks: parsed.remarks || closing.remarks,
          },
        });
      },
      { maxWait: 10000, timeout: 25000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: closing.collegeId,
      module: "DAY_BOOK",
      action: "VERIFY_AND_POST_DAY_CLOSING",
      entityType: "DayBookClosing",
      entityId: closing.id,
      newValue: { postedExpenses: expenseTxns.length, totalAmount },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      postedCount: expenseTxns.length,
      totalAmount,
      message: `Verified & posted ${expenseTxns.length} petty cash expense(s) (₹${totalAmount.toLocaleString("en-IN")}) to Main Accounts.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
