import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection, PaymentMethod, PaymentStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { AccountingEngineError, postJournalVoucherInTx } from "@/lib/accounting-engine";
import { buildFeeRefundLines, getStudentAdvanceBalanceInTx } from "@/lib/fee-accounting";
import { ensureAccountBook } from "@/lib/fees-ledger";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const refundSchema = z.object({
  studentId: z.string().trim().min(1),
  amount: z.coerce.number().positive("Refund amount must be greater than 0"),
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.BANK_TRANSFER),
  accountBookId: z.string().trim().optional().nullable(),
  referenceNo: z.string().trim().max(120).optional().nullable(),
  reason: z.string().trim().min(3, "Refund reason is required").max(300),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = refundSchema.parse(await req.json());
    const student = await db.student.findUnique({
      where: { id: parsed.studentId },
      select: {
        id: true,
        collegeId: true,
        organizationId: true,
        fullName: true,
        enrollmentNo: true,
      },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, student.collegeId);

    const todayDate = new Date(`${getIstDateKey()}T00:00:00.000Z`);
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const advBalance = await getStudentAdvanceBalanceInTx(tx, student.id);
      if (Number(advBalance) < parsed.amount - 0.01) {
        throw new AccountingEngineError(
          `Refund (₹${parsed.amount}) exceeds available Student Advance Balance (₹${Number(advBalance)}).`,
          400,
          "REFUND_EXCEEDS_ADVANCE"
        );
      }

      const book = await ensureAccountBook(
        tx,
        student.collegeId,
        parsed.method,
        parsed.accountBookId
      );
      const bookCoa = await tx.chartOfAccount.findFirst({
        where: { accountBookId: book.id },
        select: { id: true },
      });

      const refundPayment = await tx.payment.create({
        data: {
          collegeId: student.collegeId,
          studentId: student.id,
          method: parsed.method,
          status: PaymentStatus.REFUNDED,
          amount: parsed.amount,
          referenceNo: parsed.referenceNo || null,
          notes: `REFUND: ${parsed.reason}`,
          paidAt: todayDate,
          idempotencyKey: `ref_${student.id}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
          isTestMode: false,
          createdById: ctx.userId,
          receivedByName: ctx.fullName ?? ctx.email,
        },
      });

      await tx.ledgerTransaction.create({
        data: {
          collegeId: student.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.PAYOUT,
          amount: parsed.amount,
          referenceType: "FEE_REFUND",
          referenceId: refundPayment.id,
          partyName: student.fullName,
          description: `Fee Refund — ${student.fullName} (${student.enrollmentNo}): ${parsed.reason}`,
          txnDate: todayDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });

      const lines = buildFeeRefundLines({
        amount: parsed.amount,
        bookCoaId: bookCoa?.id ?? null,
        fallbackBookCode: book.bookType === "BANK" ? "1010" : "1001",
        studentId: student.id,
        reason: parsed.reason,
      });

      const posted = await postJournalVoucherInTx(tx, {
        organizationId: student.organizationId,
        collegeId: student.collegeId,
        voucherTypeCode: "FEE_REFUND",
        voucherDate: todayDate,
        narration: `Fee Refund to ${student.fullName} (${student.enrollmentNo}): ${parsed.reason}`,
        referenceType: "FEE_REFUND",
        referenceId: refundPayment.id,
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines,
      });

      return { refundPayment, voucher: posted.voucher };
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "FEES",
      action: "ISSUE_FEE_REFUND",
      entityType: "Payment",
      entityId: result.refundPayment.id,
      newValue: {
        studentId: student.id,
        amount: parsed.amount,
        reason: parsed.reason,
        voucherNo: result.voucher.voucherNo,
      },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      data: result,
      message: `Fee Refund of ₹${parsed.amount.toLocaleString("en-IN")} posted (${result.voucher.voucherNo}).`,
    });
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
