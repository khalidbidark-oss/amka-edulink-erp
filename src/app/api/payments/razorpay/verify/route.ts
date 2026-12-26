import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { verifyRazorpaySchema } from "@/lib/validators/phase3";
import {
  createTestModeSignature,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay";
import { finalizeCapturedPayment } from "@/lib/fees-ledger";
import { safeEqual } from "@/lib/crypto";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:pay");
    const body = await req.json();
    const parsed = verifyRazorpaySchema.parse(body);

    const payment = await db.payment.findUnique({ where: { id: parsed.paymentId } });
    if (!payment || payment.razorpayOrderId !== parsed.razorpayOrderId) {
      return NextResponse.json({ error: "Payment order not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, payment.collegeId);
    if (ctx.role === "STUDENT" && payment.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const isValid = process.env.RAZORPAY_KEY_SECRET
      ? verifyRazorpayPaymentSignature({
          orderId: parsed.razorpayOrderId,
          paymentId: parsed.razorpayPaymentId,
          signature: parsed.razorpaySignature,
        })
      : (process.env.RAZORPAY_MODE ?? "test") !== "live" &&
        payment.isTestMode &&
        safeEqual(
          createTestModeSignature(parsed.razorpayOrderId, parsed.razorpayPaymentId),
          parsed.razorpaySignature
        );

    if (!isValid) {
      await writeAuditLog({
        ctx,
        collegeId: payment.collegeId,
        module: "PAYMENTS",
        action: "RAZORPAY_SIGNATURE_FAILED",
        entityType: "Payment",
        entityId: payment.id,
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json(
        { error: "Invalid payment signature. Transaction rejected." },
        { status: 400 }
      );
    }

    const finalized = await finalizeCapturedPayment({
      paymentId: payment.id,
      razorpayPaymentId: parsed.razorpayPaymentId,
      razorpaySignature: parsed.razorpaySignature,
      actorUserId: ctx.userId,
    });

    await writeAuditLog({
      ctx,
      collegeId: payment.collegeId,
      module: "PAYMENTS",
      action: finalized.alreadyProcessed ? "PAYMENT_ALREADY_CAPTURED" : "RAZORPAY_PAYMENT_CAPTURED",
      entityType: "Payment",
      entityId: payment.id,
      newValue: {
        receiptNo: finalized.receipt.receiptNo,
        amount: Number(payment.amount),
        razorpayPaymentId: parsed.razorpayPaymentId,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      receiptId: finalized.receipt.id,
      receiptNo: finalized.receipt.receiptNo,
      receiptPdfUrl: `/api/pdf/receipts/${finalized.receipt.id}`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
