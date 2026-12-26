import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { createPaymentOrderSchema } from "@/lib/validators/phase3";
import { createRazorpayOrder, createTestModeSignature } from "@/lib/razorpay";
import { PaymentMethod, PaymentStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:pay");
    const body = await req.json();
    const parsed = createPaymentOrderSchema.parse(body);

    const inst = await db.feeInstallment.findUnique({
      where: { id: parsed.installmentId },
      include: { assignment: { include: { student: true } } },
    });
    if (!inst) return NextResponse.json({ error: "Installment not found." }, { status: 404 });

    assertCollegeAccess(ctx, inst.collegeId);
    if (ctx.role === "STUDENT" && inst.assignment.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden: you can only pay your own fees.", 403);
    }

    const balance = Math.max(
      0,
      Number(inst.amountDue) + Number(inst.lateFine) - Number(inst.amountPaid)
    );
    if (balance <= 0) {
      return NextResponse.json({ error: "This installment is already fully paid." }, { status: 409 });
    }
    if (parsed.amount > balance + 0.01) {
      return NextResponse.json(
        { error: `Payment cannot exceed remaining balance (₹${balance.toFixed(2)}).` },
        { status: 400 }
      );
    }

    const idempotencyKey = `rzp_${inst.id}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const order = await createRazorpayOrder({
      amountINR: parsed.amount,
      receiptRef: idempotencyKey,
      notes: {
        collegeId: inst.collegeId,
        studentId: inst.assignment.studentId,
        installmentId: inst.id,
      },
    });

    const payment = await db.payment.create({
      data: {
        collegeId: inst.collegeId,
        studentId: inst.assignment.studentId,
        razorpayOrderId: order.orderId,
        method: PaymentMethod.RAZORPAY,
        status: PaymentStatus.CREATED,
        amount: parsed.amount,
        idempotencyKey,
        isTestMode: order.isTestMode,
        createdById: ctx.userId,
        allocations: {
          create: { installmentId: inst.id, amount: parsed.amount },
        },
      },
    });

    // When no Razorpay keys are configured, provide a deterministic simulated test payment ID & signature
    // so the complete checkout → verify → receipt → ledger flow can be exercised safely in test mode.
    const testSimulation = !order.keyId
      ? (() => {
          const fakePaymentId = `pay_test_${crypto.randomBytes(6).toString("hex")}`;
          return {
            razorpayPaymentId: fakePaymentId,
            razorpaySignature: createTestModeSignature(order.orderId, fakePaymentId),
          };
        })()
      : null;

    return NextResponse.json({
      paymentId: payment.id,
      orderId: order.orderId,
      amountPaise: order.amountPaise,
      currency: order.currency,
      keyId: order.keyId,
      isTestMode: order.isTestMode,
      studentName: inst.assignment.student.fullName,
      studentEmail: inst.assignment.student.email,
      studentPhone: inst.assignment.student.phone,
      testSimulation,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
