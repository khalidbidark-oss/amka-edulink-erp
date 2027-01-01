import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { AccountingEngineError } from "@/lib/accounting-engine";
import { reverseFeePaymentInTx } from "@/lib/fee-accounting";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const reversePaymentSchema = z.object({
  reason: z.string().trim().min(3, "Reversal reason (min 3 chars) is required").max(300),
  reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { paymentId } = await context.params;
    const parsed = reversePaymentSchema.parse(await req.json());

    const payment = await db.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, collegeId: true, studentId: true, amount: true },
    });
    if (!payment) {
      return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
    }
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      assertCollegeAccess(ctx, payment.collegeId);
    }

    const reversalDate = new Date(`${parsed.reversalDate || getIstDateKey()}T00:00:00.000Z`);
    const correlationId = req.headers.get("x-request-id") || undefined;

    const result = await db.$transaction((tx) =>
      reverseFeePaymentInTx(tx, {
        paymentId,
        reason: parsed.reason,
        reversalDate,
        actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
        correlationId,
      })
    );

    await writeAuditLog({
      ctx,
      collegeId: payment.collegeId,
      module: "FEES",
      action: "REVERSE_FEE_PAYMENT",
      entityType: "Payment",
      entityId: paymentId,
      newValue: {
        amount: Number(payment.amount),
        reason: parsed.reason,
        reversalVoucherNo: result.reversalVoucher?.voucherNo ?? null,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: result,
      message: result.reversalVoucher
        ? `Payment reversed via Voucher ${result.reversalVoucher.voucherNo}.`
        : "Payment marked REVERSED and installment balances restored.",
    });
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
