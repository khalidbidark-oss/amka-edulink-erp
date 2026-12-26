import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { manualPaymentSchema } from "@/lib/validators/phase3";
import { finalizeCapturedPayment } from "@/lib/fees-ledger";
import { PaymentStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    const body = await req.json();
    const parsed = manualPaymentSchema.parse(body);

    const inst = await db.feeInstallment.findUnique({
      where: { id: parsed.installmentId },
      include: { assignment: true },
    });
    if (!inst) return NextResponse.json({ error: "Fee record not found." }, { status: 404 });
    assertCollegeAccess(ctx, inst.collegeId);

    const balance = Math.max(
      0,
      Number(inst.amountDue) + Number(inst.lateFine) - Number(inst.amountPaid)
    );
    if (balance <= 0) {
      return NextResponse.json({ error: "This fee is already fully paid." }, { status: 409 });
    }
    if (parsed.amount > balance + 0.01) {
      return NextResponse.json(
        { error: `Amount exceeds remaining balance (₹${balance.toFixed(2)}).` },
        { status: 400 }
      );
    }

    let paidAtDate = new Date();
    if (parsed.paidAt) {
      const candidate = new Date(`${parsed.paidAt}T12:00:00.000Z`);
      if (!Number.isNaN(candidate.getTime())) {
        paidAtDate = candidate;
      }
    }

    const payment = await db.payment.create({
      data: {
        collegeId: inst.collegeId,
        studentId: inst.assignment.studentId,
        method: parsed.method,
        status: PaymentStatus.CREATED,
        amount: parsed.amount,
        referenceNo: parsed.referenceNo || null,
        notes: parsed.notes || null,
        paidAt: paidAtDate,
        idempotencyKey: `man_${inst.id}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
        isTestMode: false,
        createdById: ctx.userId,
        allocations: {
          create: { installmentId: inst.id, amount: parsed.amount },
        },
      },
    });

    const finalized = await finalizeCapturedPayment({
      paymentId: payment.id,
      accountBookId: parsed.accountBookId,
      actorUserId: ctx.userId,
    });

    const newTotalPaid = Number(inst.amountPaid) + parsed.amount;
    const totalDue = Number(inst.amountDue) + Number(inst.lateFine);
    const remainingBalance = Math.max(0, totalDue - newTotalPaid);

    await writeAuditLog({
      ctx,
      collegeId: inst.collegeId,
      module: "PAYMENTS",
      action: "MANUAL_PAYMENT_RECORDED",
      entityType: "Payment",
      entityId: payment.id,
      newValue: {
        method: parsed.method,
        amount: parsed.amount,
        receiptNo: finalized.receipt.receiptNo,
        referenceNo: parsed.referenceNo,
        remainingBalance,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        receiptId: finalized.receipt.id,
        receiptNo: finalized.receipt.receiptNo,
        receiptPdfUrl: `/api/pdf/receipts/${finalized.receipt.id}`,
        totalPaid: newTotalPaid,
        remainingBalance,
        status: remainingBalance <= 0.01 ? "PAID" : "PARTIAL",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
