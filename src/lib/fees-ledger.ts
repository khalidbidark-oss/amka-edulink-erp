import { db } from "@/lib/db";
import {
  InstallmentStatus,
  LedgerDirection,
  PaymentStatus,
} from "@prisma/client";

/**
 * Atomically marks a Payment as CAPTURED, allocates funds across its linked
 * FeeInstallment(s), creates an auto-numbered Receipt, and posts an INCOME
 * entry to the college's Cash or Bank book.
 * Fully idempotent: safe if called by both Checkout Verify and Webhook.
 */
export async function finalizeCapturedPayment(params: {
  paymentId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  accountBookId?: string | null;
  actorUserId?: string | null;
}) {
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: params.paymentId },
      include: {
        college: { select: { id: true, code: true } },
        student: { select: { id: true, fullName: true, enrollmentNo: true } },
        allocations: { include: { installment: true } },
        receipt: true,
      },
    });

    if (!payment) {
      throw new Error("Payment not found");
    }

    // Idempotent guard — already captured & receipt issued
    if (payment.status === PaymentStatus.CAPTURED && payment.receipt) {
      return { payment, receipt: payment.receipt, alreadyProcessed: true };
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.CAPTURED,
        paidAt: payment.paidAt ?? new Date(),
        ...(params.razorpayPaymentId ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
        ...(params.razorpaySignature ? { razorpaySignature: params.razorpaySignature } : {}),
      },
    });

    // Update allocated installments
    for (const alloc of payment.allocations) {
      const inst = alloc.installment;
      const newPaid = Number(inst.amountPaid) + Number(alloc.amount);
      const totalRequired = Number(inst.amountDue) + Number(inst.lateFine);
      const newStatus =
        newPaid >= totalRequired - 0.01
          ? InstallmentStatus.PAID
          : newPaid > 0
            ? InstallmentStatus.PARTIAL
            : inst.status;

      await tx.feeInstallment.update({
        where: { id: inst.id },
        data: { amountPaid: newPaid, status: newStatus },
      });
    }

    // Generate sequential college-scoped receipt number
    let receipt = payment.receipt;
    if (!receipt) {
      const count = await tx.receipt.count({ where: { collegeId: payment.collegeId } });
      const year = new Date().getFullYear();
      const receiptNo = `${payment.college.code}-RCPT-${year}-${String(count + 1).padStart(4, "0")}`;
      receipt = await tx.receipt.create({
        data: {
          collegeId: payment.collegeId,
          paymentId: payment.id,
          receiptNo,
        },
      });
    }

    // Auto-post INCOME to college Cash/Bank AccountBook
    const existingLedger = await tx.ledgerTransaction.findFirst({
      where: { referenceType: "PAYMENT", referenceId: payment.id },
    });

    if (!existingLedger) {
      const preferredType = payment.method === "CASH" ? "CASH" : "BANK";
      const book =
        (params.accountBookId
          ? await tx.accountBook.findFirst({
              where: { id: params.accountBookId, collegeId: payment.collegeId },
            })
          : null) ??
        (await tx.accountBook.findFirst({
          where: { collegeId: payment.collegeId, bookType: preferredType, isActive: true },
          orderBy: { isDefault: "desc" },
        })) ??
        (await tx.accountBook.findFirst({
          where: { collegeId: payment.collegeId, isActive: true },
        }));

      if (book) {
        await tx.ledgerTransaction.create({
          data: {
            collegeId: payment.collegeId,
            accountBookId: book.id,
            direction: LedgerDirection.INCOME,
            amount: payment.amount,
            referenceType: "PAYMENT",
            referenceId: payment.id,
            description: `Fee Receipt ${receipt.receiptNo} — ${payment.student.fullName} (${payment.student.enrollmentNo})`,
            txnDate: payment.paidAt ?? new Date(),
            createdById: params.actorUserId ?? payment.createdById ?? null,
          },
        });
      }
    }

    return { payment: updatedPayment, receipt, alreadyProcessed: false };
  });
}
