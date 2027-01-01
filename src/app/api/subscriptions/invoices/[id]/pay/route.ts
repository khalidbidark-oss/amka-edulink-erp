import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  ensureCollegeSubscriptions2026Schema,
  ensureRentIncomeChartAccounts,
} from "@/lib/college-subscriptions";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const payInvoiceSchema = z.object({
  amountInr: z.coerce.number().positive("Amount must be > 0"),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
  depositAccountId: z.string().trim().min(1, "Deposit account is required"),
  referenceUtr: z.string().trim().max(120).optional().nullable(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();
    const { id } = await context.params;
    const parsed = payInvoiceSchema.parse(await req.json());

    const [invoice, book] = await Promise.all([
      db.collegeSubscriptionInvoice.findUnique({
        where: { id },
        include: { college: { select: { id: true, name: true, code: true } } },
      }),
      db.accountBook.findUnique({
        where: { id: parsed.depositAccountId },
        select: { id: true, name: true, bookType: true, collegeId: true, isActive: true },
      }),
    ]);

    if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    if (!book || !book.isActive) return NextResponse.json({ error: "Deposit account not found." }, { status: 404 });

    const newPaid = toNum(invoice.paidAmountInr) + parsed.amountInr;
    const total = toNum(invoice.totalAmountInr);
    const nextStatus = newPaid >= total ? "PAID" : "PARTIAL";

    const updated = await db.$transaction(async (tx) => {
      const [{ incomeAcc, assetAcc }, bookCoa] = await Promise.all([
        ensureRentIncomeChartAccounts(tx, book.collegeId, book.bookType),
        tx.chartOfAccount.findFirst({ where: { accountBookId: book.id }, select: { id: true } }),
      ]);
      const narration = `ERP Subscription Rent from ${invoice.college.name} (${invoice.invoiceNo})${
        parsed.referenceUtr ? ` • UTR: ${parsed.referenceUtr}` : ""
      }`;

      const posted = await postJournalVoucherInTx(tx, {
        collegeId: book.collegeId,
        voucherTypeCode: "RECEIPT",
        voucherDate: new Date(),
        narration,
        referenceType: "COLLEGE_RENT_INVOICE",
        referenceId: invoice.id,
        isInterEntity: false, // External client college ERP rent is genuine AMKA HQ income
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines: [
          { accountId: bookCoa?.id ?? assetAcc.id, debit: parsed.amountInr, credit: 0, lineNote: `Deposited to ${book.name}` },
          { accountId: incomeAcc.id, debit: 0, credit: parsed.amountInr, lineNote: `Rent Invoice ${invoice.invoiceNo}` },
        ],
      });
      const jv = posted.voucher;

      await tx.ledgerTransaction.create({
        data: {
          collegeId: book.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.INCOME,
          amount: parsed.amountInr,
          voucherNo: invoice.invoiceNo,
          voucherType: "RECEIPT",
          partyName: `${invoice.college.name} (${invoice.college.code})`,
          referenceType: "COLLEGE_RENT_INVOICE",
          referenceId: invoice.invoiceNo,
          description: narration,
          txnDate: new Date(),
          createdById: ctx.userId,
        },
      });

      return tx.collegeSubscriptionInvoice.update({
        where: { id },
        data: {
          paidAmountInr: newPaid,
          paymentStatus: nextStatus,
          paymentMode: parsed.paymentMode,
          referenceUtr: parsed.referenceUtr || invoice.referenceUtr,
          depositAccountId: book.id,
          journalVoucherId: jv.id,
          paidAt: new Date(),
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: invoice.collegeId,
      module: "subscriptions",
      action: "RECORD_RENT_PAYMENT",
      entityType: "CollegeSubscriptionInvoice",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { invoiceNo: invoice.invoiceNo, amountInr: parsed.amountInr, nextStatus },
    });

    return NextResponse.json({ invoice: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
