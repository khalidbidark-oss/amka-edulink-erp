import { NextRequest, NextResponse } from "next/server";
import { InstallmentStatus, LedgerDirection, PaymentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { voidPaymentSchema } from "@/lib/validators/phase3";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can void or refund payments." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = voidPaymentSchema.parse(body);

    const existing = await db.payment.findUnique({
      where: { id },
      include: {
        receipt: true,
        student: { select: { fullName: true, enrollmentNo: true } },
        allocations: { include: { installment: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    }
    if (existing.status !== PaymentStatus.CAPTURED) {
      return NextResponse.json(
        { error: `Payment is already marked ${existing.status}.` },
        { status: 409 }
      );
    }

    const nextStatus =
      parsed.action === "REFUND" ? PaymentStatus.REFUNDED : PaymentStatus.VOIDED;

    await db.$transaction(
      async (tx) => {
        await tx.payment.update({
          where: { id },
          data: {
            status: nextStatus,
            voidedAt: new Date(),
            voidReason: parsed.reason,
            voidedById: ctx.userId,
          },
        });

        // Reverse allocated amounts back onto each FeeInstallment
        for (const alloc of existing.allocations) {
          const inst = alloc.installment;
          const revertedPaid = Math.max(
            0,
            Math.round((Number(inst.amountPaid) - Number(alloc.amount)) * 100) / 100
          );
          const totalDue = Number(inst.amountDue) + Number(inst.lateFine);
          const instStatus =
            revertedPaid <= 0.009
              ? InstallmentStatus.PENDING
              : revertedPaid >= totalDue - 0.01
                ? InstallmentStatus.PAID
                : InstallmentStatus.PARTIAL;
          await tx.feeInstallment.update({
            where: { id: inst.id },
            data: { amountPaid: revertedPaid, status: instStatus },
          });
        }

        // Post reversing entry to the original AccountBook so Accounts & Ledgers stay accurate
        const originalLedger = await tx.ledgerTransaction.findFirst({
          where: { referenceType: "PAYMENT", referenceId: id },
        });
        if (originalLedger) {
          await tx.ledgerTransaction.create({
            data: {
              collegeId: existing.collegeId,
              accountBookId: originalLedger.accountBookId,
              direction: LedgerDirection.EXPENSE,
              amount: existing.amount,
              referenceType: parsed.action === "REFUND" ? "PAYMENT_REFUND" : "PAYMENT_VOID",
              referenceId: id,
              description: `${parsed.action === "REFUND" ? "REFUND" : "VOID REVERSAL"} of ${existing.receipt?.receiptNo ?? id} — ${existing.student.fullName} (${parsed.reason})`,
              txnDate: new Date(),
              createdById: ctx.userId,
            },
          });
        }
      },
      { maxWait: 10000, timeout: 25000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "PAYMENTS",
      action: parsed.action === "REFUND" ? "PAYMENT_REFUNDED" : "PAYMENT_VOIDED",
      entityType: "Payment",
      entityId: id,
      oldValue: { status: "CAPTURED", amount: Number(existing.amount) },
      newValue: { status: nextStatus, reason: parsed.reason },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      status: nextStatus,
      message: `Payment ${nextStatus.toLowerCase()}. Student pending balance restored and ledger reversed.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
