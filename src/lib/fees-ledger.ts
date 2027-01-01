import crypto from "crypto";
import { db } from "@/lib/db";
import { reevaluateAgentCommissionsForStudent } from "@/lib/agent-commission-engine";
import { postFeeReceiptVoucherInTx } from "@/lib/fee-accounting";
import {
  AccountBookType,
  InstallmentStatus,
  LedgerDirection,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from "@prisma/client";

export const TX_OPTIONS = {
  maxWait: 10000,
  timeout: 25000,
};

function getAcademicYearTag(date: Date): string {
  const y = date.getFullYear();
  const m = date.getMonth(); // 0-indexed (April = 3)
  if (m >= 3) {
    return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  }
  return `${y - 1}-${String(y % 100).padStart(2, "0")}`;
}

/**
 * Generates next sequential receipt number for a college inside a transaction,
 * e.g. AMKA/RCP/2026-27/0001 (avoids collisions even if older rows were voided/deleted).
 */
async function generateReceiptNo(
  tx: Prisma.TransactionClient,
  collegeId: string,
  collegeCode: string,
  paidAt: Date
): Promise<string> {
  const ay = getAcademicYearTag(paidAt);
  const prefix = `${collegeCode}/RCP/${ay}/`;
  const existing = await tx.receipt.findMany({
    where: { collegeId },
    select: { receiptNo: true },
  });

  let maxSeq = 0;
  for (const r of existing) {
    const match = r.receiptNo.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

/**
 * Resolves (or auto-creates) the default Cash or Bank/UPI AccountBook for a college
 * so fee collection accounting sync NEVER crashes or drops entries.
 */
export async function ensureAccountBook(
  tx: Prisma.TransactionClient,
  collegeId: string,
  method: PaymentMethod,
  preferredBookId?: string | null
) {
  if (preferredBookId) {
    const explicit = await tx.accountBook.findFirst({
      where: { id: preferredBookId, collegeId, isActive: true },
    });
    if (explicit) return explicit;
  }

  const targetType: AccountBookType =
    method === PaymentMethod.CASH ? AccountBookType.CASH : AccountBookType.BANK;

  const existing = await tx.accountBook.findFirst({
    where: { collegeId, bookType: targetType, isActive: true },
    orderBy: { isDefault: "desc" },
  });
  if (existing) return existing;

  const fallback = await tx.accountBook.findFirst({
    where: { collegeId, isActive: true },
  });
  if (fallback) return fallback;

  // Auto-create default Cash or Bank/UPI ledger book cleanly
  const defaultName =
    targetType === AccountBookType.CASH ? "Cash Book (Main)" : "Bank / UPI Book (Main)";
  return tx.accountBook.create({
    data: {
      collegeId,
      name: defaultName,
      bookType: targetType,
      openingBalance: 0,
      isDefault: true,
      isActive: true,
    },
  });
}

/**
 * Single atomic transaction for manual fee collection (supports 1 OR multiple fee heads
 * combined onto ONE official receipt). Fixes P2028 cross-region timeout completely!
 */
export async function recordManualPaymentAtomic(params: {
  collegeId: string;
  collegeCode: string;
  studentId: string;
  studentName: string;
  enrollmentNo: string;
  method: PaymentMethod;
  paidAt: Date;
  referenceNo?: string | null;
  notes?: string | null;
  accountBookId?: string | null;
  actorUserId: string;
  receivedByName: string;
  allocations: Array<{
    installmentId: string;
    amount: number;
    currentPaid: number;
    totalDue: number;
    status: InstallmentStatus;
  }>;
}) {
  const totalAmount =
    Math.round(params.allocations.reduce((s, a) => s + a.amount, 0) * 100) / 100;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        // Parallel pre-reads inside tx to minimize round-trip latency
        const [receiptNo, book, collegeRow, openInsts] = await Promise.all([
          generateReceiptNo(tx, params.collegeId, params.collegeCode, params.paidAt),
          ensureAccountBook(tx, params.collegeId, params.method, params.accountBookId),
          tx.college.findUnique({ where: { id: params.collegeId }, select: { isCentralIntake: true } }),
          tx.feeInstallment.findMany({
            where: { assignment: { studentId: params.studentId } },
            select: { amountDue: true, lateFine: true, amountPaid: true },
          }),
        ]);
        const remainingReceivableBefore = Math.max(
          0,
          Math.round(
            openInsts.reduce(
              (s, r) => s + Math.max(0, Number(r.amountDue) + Number(r.lateFine) - Number(r.amountPaid)),
              0
            ) * 100
          ) / 100
        );

        const payment = await tx.payment.create({
          data: {
            collegeId: params.collegeId,
            studentId: params.studentId,
            method: params.method,
            status: PaymentStatus.CAPTURED,
            amount: totalAmount,
            referenceNo: params.referenceNo || null,
            notes: params.notes || null,
            paidAt: params.paidAt,
            idempotencyKey: `man_${params.studentId}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
            isTestMode: false,
            createdById: params.actorUserId,
            receivedByName: params.receivedByName,
            allocations: {
              create: params.allocations.map((a) => ({
                installmentId: a.installmentId,
                amount: a.amount,
              })),
            },
          },
        });

        // Parallel installment updates + receipt + ledger entry
        await Promise.all(
          params.allocations.map((a) => {
            const newPaid = Math.round((a.currentPaid + a.amount) * 100) / 100;
            const newStatus =
              newPaid >= a.totalDue - 0.01
                ? InstallmentStatus.PAID
                : newPaid > 0
                  ? InstallmentStatus.PARTIAL
                  : a.status;
            return tx.feeInstallment.update({
              where: { id: a.installmentId },
              data: { amountPaid: newPaid, status: newStatus },
            });
          })
        );

        const [receipt] = await Promise.all([
          tx.receipt.create({
            data: {
              collegeId: params.collegeId,
              paymentId: payment.id,
              receiptNo,
            },
          }),
          tx.ledgerTransaction.create({
            data: {
              collegeId: params.collegeId,
              accountBookId: book.id,
              direction: LedgerDirection.INCOME,
              amount: totalAmount,
              referenceType: "PAYMENT",
              referenceId: payment.id,
              description: `Fee Receipt ${receiptNo} — ${params.studentName} (${params.enrollmentNo}) [${params.method}]`,
              txnDate: params.paidAt,
              createdById: params.actorUserId,
            },
          }),
        ]);

        await postFeeReceiptVoucherInTx(tx, {
          paymentId: payment.id,
          collegeId: params.collegeId,
          isCentralIntake: Boolean(collegeRow?.isCentralIntake),
          studentId: params.studentId,
          amount: totalAmount,
          remainingReceivable: remainingReceivableBefore,
          bookId: book.id,
          bookType: book.bookType === "CASH" ? "CASH" : "BANK",
          paidAt: params.paidAt,
          narration: `Fee Receipt ${receiptNo} — ${params.studentName} (${params.enrollmentNo}) [${params.method}]`,
          actorUserId: params.actorUserId,
        });

        await reevaluateAgentCommissionsForStudent(tx, params.studentId);

        return { payment, receipt, totalAmount, bookName: book.name };
      }, TX_OPTIONS);
    } catch (err) {
      const isUniqueReceipt =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002" &&
        String((err.meta as { target?: unknown })?.target ?? "").includes("receiptNo");
      if (isUniqueReceipt && attempt < 3) continue;
      throw err;
    }
  }
  throw new Error("Could not allocate a unique receipt number. Please try again.");
}

/**
 * Used by Razorpay order verification / webhook (extended timeout + auto AccountBook).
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

    if (payment.status === PaymentStatus.CAPTURED && payment.receipt) {
      return { payment, receipt: payment.receipt, alreadyProcessed: true };
    }

    const paidAt = payment.paidAt ?? new Date();
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.CAPTURED,
        paidAt,
        ...(params.razorpayPaymentId ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
        ...(params.razorpaySignature ? { razorpaySignature: params.razorpaySignature } : {}),
      },
    });

    await Promise.all(
      payment.allocations.map((alloc) => {
        const inst = alloc.installment;
        const newPaid = Math.round((Number(inst.amountPaid) + Number(alloc.amount)) * 100) / 100;
        const totalRequired = Number(inst.amountDue) + Number(inst.lateFine);
        const newStatus =
          newPaid >= totalRequired - 0.01
            ? InstallmentStatus.PAID
            : newPaid > 0
              ? InstallmentStatus.PARTIAL
              : inst.status;
        return tx.feeInstallment.update({
          where: { id: inst.id },
          data: { amountPaid: newPaid, status: newStatus },
        });
      })
    );

    let receipt = payment.receipt;
    if (!receipt) {
      const receiptNo = await generateReceiptNo(tx, payment.collegeId, payment.college.code, paidAt);
      receipt = await tx.receipt.create({
        data: {
          collegeId: payment.collegeId,
          paymentId: payment.id,
          receiptNo,
        },
      });
    }

    const [existingLedger, book] = await Promise.all([
      tx.ledgerTransaction.findFirst({
        where: { referenceType: "PAYMENT", referenceId: payment.id },
      }),
      ensureAccountBook(tx, payment.collegeId, payment.method, params.accountBookId),
    ]);

    if (!existingLedger) {
      await tx.ledgerTransaction.create({
        data: {
          collegeId: payment.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.INCOME,
          amount: payment.amount,
          referenceType: "PAYMENT",
          referenceId: payment.id,
          description: `Fee Receipt ${receipt.receiptNo} — ${payment.student.fullName} (${payment.student.enrollmentNo})`,
          txnDate: paidAt,
          createdById: params.actorUserId ?? payment.createdById ?? null,
        },
      });
    }

    const colRow = await tx.college.findUnique({
      where: { id: payment.collegeId },
      select: { isCentralIntake: true },
    });
    await postFeeReceiptVoucherInTx(tx, {
      paymentId: payment.id,
      collegeId: payment.collegeId,
      isCentralIntake: Boolean(colRow?.isCentralIntake),
      studentId: payment.studentId,
      amount: Number(payment.amount),
      remainingReceivable: Number(payment.amount),
      bookId: book.id,
      bookType: book.bookType === "CASH" ? "CASH" : "BANK",
      paidAt,
      narration: `Fee Receipt ${receipt.receiptNo} — ${payment.student.fullName} (${payment.student.enrollmentNo})`,
      actorUserId: params.actorUserId ?? payment.createdById ?? null,
    });

    await reevaluateAgentCommissionsForStudent(tx, payment.studentId);

    return { payment: updatedPayment, receipt, alreadyProcessed: false };
  }, TX_OPTIONS);
}
