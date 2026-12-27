import { NextRequest, NextResponse } from "next/server";
import { CashIssueStatus, CashIssueType, LedgerDirection, VoucherType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { postBalancedJournal } from "@/lib/finance-helpers";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const patchIssueSchema = z.object({
  action: z.enum(["ACKNOWLEDGE", "SETTLE", "CANCEL"]),
  settledAmount: z.coerce.number().min(0).optional(),
  returnedCashAmount: z.coerce.number().min(0).optional(),
  returnAccountId: z.string().optional().nullable(),
  remarks: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("accounts:write");
    const { id } = await context.params;
    const existing = await db.collegeCashIssue.findUnique({
      where: { id },
      include: { targetCollege: { select: { name: true, code: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Cash issue record not found." }, { status: 404 });

    const parsed = patchIssueSchema.parse(await req.json());

    if (parsed.action === "ACKNOWLEDGE") {
      const updated = await db.collegeCashIssue.update({
        where: { id },
        data: { status: CashIssueStatus.ACKNOWLEDGED, remarks: parsed.remarks || existing.remarks },
      });
      return NextResponse.json({ data: updated, message: "Marked acknowledged." });
    }

    if (parsed.action === "CANCEL") {
      if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
        return NextResponse.json(
          { error: "Forbidden: Only Super Admin can cancel issued cash vouchers." },
          { status: 403 }
        );
      }
      await db.$transaction(async (tx) => {
        if (existing.pettyCashTxnId) {
          const p = await tx.pettyCashTransaction.findUnique({ where: { id: existing.pettyCashTxnId } });
          if (p) {
            await tx.pettyCashWallet.update({
              where: { id: p.walletId },
              data: { currentBalance: { decrement: Number(p.amount) } },
            });
            await tx.pettyCashTransaction.delete({ where: { id: p.id } });
          }
        }
        if (existing.ledgerTxnId) {
          await tx.ledgerTransaction.delete({ where: { id: existing.ledgerTxnId } }).catch(() => null);
        }
        if (existing.journalVoucherId) {
          await tx.journalVoucher.delete({ where: { id: existing.journalVoucherId } }).catch(() => null);
        }
        await tx.collegeCashIssue.update({
          where: { id },
          data: { status: CashIssueStatus.CANCELLED, remarks: parsed.remarks || "Cancelled by Super Admin" },
        });
      });
      await writeAuditLog({
        ctx,
        collegeId: existing.targetCollegeId,
        module: "ACCOUNTS",
        action: "CANCEL_COLLEGE_CASH_ISSUE",
        entityType: "CollegeCashIssue",
        entityId: id,
        oldValue: { issueVoucherNo: existing.issueVoucherNo, amount: Number(existing.amount) },
        newValue: { status: "CANCELLED", remarks: parsed.remarks },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, message: `Voucher ${existing.issueVoucherNo} cancelled and reversed.` });
    }

    // SETTLE / Return unspent cash
    const totalAmt = Number(existing.amount);
    const settledAmt = Math.max(0, Number(parsed.settledAmount ?? 0));
    const returnAmt = Math.max(0, Number(parsed.returnedCashAmount ?? 0));
    if (settledAmt + returnAmt > totalAmt + 0.01) {
      return NextResponse.json(
        { error: `Settled + Returned (₹${settledAmt + returnAmt}) cannot exceed issued amount (₹${totalAmt}).` },
        { status: 400 }
      );
    }

    const dbDate = new Date(`${getIstDateKey()}T00:00:00.000Z`);
    await db.$transaction(async (tx) => {
      if (returnAmt > 0) {
        const retAccId = parsed.returnAccountId || existing.sourceAccountId;
        const retBook = await tx.accountBook.findUnique({ where: { id: retAccId } });
        if (!retBook) throw new Error("Return destination account not found.");

        await tx.ledgerTransaction.create({
          data: {
            collegeId: retBook.collegeId,
            accountBookId: retBook.id,
            direction: LedgerDirection.INCOME,
            amount: returnAmt,
            voucherNo: `${existing.issueVoucherNo}-RET`,
            voucherType: "CASH_ISSUE_RETURN",
            partyName: `${existing.issuedToName} (${existing.targetCollege.code})`,
            referenceType: "CASH_ISSUE_RETURN",
            referenceId: existing.issueVoucherNo,
            description: `Unspent cash returned against ${existing.issueVoucherNo} (${existing.targetCollege.name})`,
            txnDate: dbDate,
            isLocked: true,
            createdById: ctx.userId,
          },
        });

        if (existing.issueType === CashIssueType.PETTY_CASH_FLOAT) {
          const wallet = await tx.pettyCashWallet.findFirst({
            where: { collegeId: existing.targetCollegeId, isActive: true },
          });
          if (wallet) {
            await tx.pettyCashWallet.update({
              where: { id: wallet.id },
              data: { currentBalance: { decrement: returnAmt } },
            });
          }
        }

        await postBalancedJournal(tx, {
          collegeId: existing.targetCollegeId,
          voucherType: VoucherType.RECEIPT,
          voucherDate: dbDate,
          narration: `Cash Returned against ${existing.issueVoucherNo} from ${existing.targetCollege.name}`,
          referenceType: "CollegeCashIssueReturn",
          referenceId: existing.issueVoucherNo,
          createdById: ctx.userId,
          verifiedById: ctx.userId,
          lines: [
            {
              accountCode: retBook.bookType === "CASH" ? "1001" : "1010",
              debit: returnAmt,
              credit: 0,
              note: retBook.name,
            },
            {
              accountCode: existing.issueType === CashIssueType.PETTY_CASH_FLOAT ? "1002" : "1020",
              debit: 0,
              credit: returnAmt,
              note: existing.issueVoucherNo,
            },
          ],
        });
      }

      const fullySettled = Math.abs(settledAmt + returnAmt - totalAmt) < 0.01;
      await tx.collegeCashIssue.update({
        where: { id },
        data: {
          settledAmount: settledAmt,
          returnedCashAmount: returnAmt,
          status: fullySettled ? CashIssueStatus.SETTLED : existing.status,
          remarks: parsed.remarks || existing.remarks,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.targetCollegeId,
      module: "ACCOUNTS",
      action: "SETTLE_COLLEGE_CASH_ISSUE",
      entityType: "CollegeCashIssue",
      entityId: id,
      newValue: { issueVoucherNo: existing.issueVoucherNo, settledAmount: settledAmt, returnedCashAmount: returnAmt },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Settlement saved for ${existing.issueVoucherNo}!${returnAmt > 0 ? ` ₹${returnAmt.toLocaleString("en-IN")} returned to Cash/Bank.` : ""}`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("accounts:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete cash issue records." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.collegeCashIssue.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });

    await db.$transaction(async (tx) => {
      if (existing.pettyCashTxnId) {
        const p = await tx.pettyCashTransaction.findUnique({ where: { id: existing.pettyCashTxnId } });
        if (p) {
          await tx.pettyCashWallet.update({
            where: { id: p.walletId },
            data: { currentBalance: { decrement: Number(p.amount) } },
          });
          await tx.pettyCashTransaction.delete({ where: { id: p.id } });
        }
      }
      if (existing.ledgerTxnId) {
        await tx.ledgerTransaction.delete({ where: { id: existing.ledgerTxnId } }).catch(() => null);
      }
      if (existing.journalVoucherId) {
        await tx.journalVoucher.delete({ where: { id: existing.journalVoucherId } }).catch(() => null);
      }
      await tx.collegeCashIssue.delete({ where: { id } });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.targetCollegeId,
      module: "ACCOUNTS",
      action: "DELETE_COLLEGE_CASH_ISSUE",
      entityType: "CollegeCashIssue",
      entityId: id,
      oldValue: { issueVoucherNo: existing.issueVoucherNo, amount: Number(existing.amount) },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, message: "Cash issue deleted and reversed." });
  } catch (err) {
    return handleApiError(err);
  }
}
