import { InstallmentStatus, PaymentStatus, Prisma } from "@prisma/client";
import {
  AccountingEngineError,
  postJournalVoucherInTx,
  reverseJournalVoucherInTx,
  toDecimal2,
  type TxClient,
  type VoucherLineInput,
} from "@/lib/accounting-engine";

export function splitPaymentReceivableVsAdvance(
  paymentAmount: number | string | Prisma.Decimal,
  remainingReceivable: number | string | Prisma.Decimal
): { receivablePortion: Prisma.Decimal; advancePortion: Prisma.Decimal } {
  const pay = toDecimal2(paymentAmount);
  const rem = Prisma.Decimal.max(new Prisma.Decimal(0), toDecimal2(remainingReceivable));
  if (pay.lte(0)) {
    throw new AccountingEngineError("Payment amount must be greater than 0.", 400, "INVALID_AMOUNT");
  }
  const receivablePortion = Prisma.Decimal.min(pay, rem);
  const advancePortion = pay.minus(receivablePortion);
  return { receivablePortion, advancePortion };
}

export function buildFeeBillLines(params: {
  amount: number | string | Prisma.Decimal;
  isCentralIntake: boolean;
  studentId: string;
  incomeAccountCode?: string;
  note?: string;
}): VoucherLineInput[] {
  if (params.isCentralIntake) {
    throw new AccountingEngineError(
      "Central Intake (AMKA EduLink) unpaid assignments must NOT post Fee Income or Advance Liability.",
      400,
      "CENTRAL_INTAKE_NO_BILL"
    );
  }
  const amt = toDecimal2(params.amount);
  return [
    {
      accountCode: "1100",
      debit: amt,
      credit: 0,
      studentId: params.studentId,
      lineNote: params.note || "Student Fee Billed",
    },
    {
      accountCode: params.incomeAccountCode || "3001",
      debit: 0,
      credit: amt,
      studentId: params.studentId,
      lineNote: params.note || "Tuition & Academic Fees",
    },
  ];
}

export function buildFeeCollectionLines(params: {
  amount: number | string | Prisma.Decimal;
  isCentralIntake: boolean;
  remainingReceivable: number | string | Prisma.Decimal;
  bookCoaId?: string | null;
  fallbackBookCode?: string;
  studentId: string;
  note?: string;
}): VoucherLineInput[] {
  const pay = toDecimal2(params.amount);
  const bookTarget = params.bookCoaId
    ? { accountId: params.bookCoaId }
    : { accountCode: params.fallbackBookCode || "1001" };

  if (params.isCentralIntake) {
    return [
      { ...bookTarget, debit: pay, credit: 0, studentId: params.studentId, lineNote: params.note },
      {
        accountCode: "2020",
        debit: 0,
        credit: pay,
        studentId: params.studentId,
        lineNote: "Central Intake Advance Fee Liability",
      },
    ];
  }

  const { receivablePortion, advancePortion } = splitPaymentReceivableVsAdvance(
    pay,
    params.remainingReceivable
  );

  const lines: VoucherLineInput[] = [
    { ...bookTarget, debit: pay, credit: 0, studentId: params.studentId, lineNote: params.note },
  ];
  if (receivablePortion.gt(0)) {
    lines.push({
      accountCode: "1100",
      debit: 0,
      credit: receivablePortion,
      studentId: params.studentId,
      lineNote: "Against Student Receivable",
    });
  }
  if (advancePortion.gt(0)) {
    lines.push({
      accountCode: "2020",
      debit: 0,
      credit: advancePortion,
      studentId: params.studentId,
      lineNote: "Excess Fee Advance Liability",
    });
  }
  return lines;
}

export function buildCentralIntakeAllocationTransferLines(params: {
  advanceBalance: number | string | Prisma.Decimal;
  billedReceivable: number | string | Prisma.Decimal;
  isCrossBank: boolean;
  studentId: string;
}): { appliedAmount: Prisma.Decimal; lines: VoucherLineInput[] } {
  const adv = Prisma.Decimal.max(new Prisma.Decimal(0), toDecimal2(params.advanceBalance));
  const bill = Prisma.Decimal.max(new Prisma.Decimal(0), toDecimal2(params.billedReceivable));
  const appliedAmount = Prisma.Decimal.min(adv, bill);

  if (appliedAmount.lte(0)) {
    return { appliedAmount: new Prisma.Decimal(0), lines: [] };
  }

  if (!params.isCrossBank) {
    return {
      appliedAmount,
      lines: [
        {
          accountCode: "2020",
          debit: appliedAmount,
          credit: 0,
          studentId: params.studentId,
          lineNote: "Advance adjusted on college allocation",
        },
        {
          accountCode: "1100",
          debit: 0,
          credit: appliedAmount,
          studentId: params.studentId,
          lineNote: "Receivable settled from Central Intake Advance",
        },
      ],
    };
  }

  // Cross-bank holding: route through 1150 Inter-Entity Clearing so HQ & College Balance Sheets both balance
  return {
    appliedAmount,
    lines: [
      {
        accountCode: "2020",
        debit: appliedAmount,
        credit: 0,
        studentId: params.studentId,
        lineNote: "HQ Advance cleared on allocation",
      },
      {
        accountCode: "1150",
        debit: 0,
        credit: appliedAmount,
        studentId: params.studentId,
        lineNote: "Due to Allocated College (Inter-Entity)",
      },
      {
        accountCode: "1150",
        debit: appliedAmount,
        credit: 0,
        studentId: params.studentId,
        lineNote: "Due from HQ Clearing (Inter-Entity)",
      },
      {
        accountCode: "1100",
        debit: 0,
        credit: appliedAmount,
        studentId: params.studentId,
        lineNote: "Student Receivable settled via HQ Clearing",
      },
    ],
  };
}

export function buildFeeAdjustmentLines(params: {
  adjustmentType: "SCHOLARSHIP" | "DISCOUNT" | "WAIVER" | "EXTRA_CHARGE";
  amount: number | string | Prisma.Decimal;
  studentId: string;
  reason: string;
}): VoucherLineInput[] {
  const amt = toDecimal2(params.amount);
  if (amt.lte(0)) {
    throw new AccountingEngineError("Adjustment amount must be greater than 0.", 400, "INVALID_AMOUNT");
  }
  if (params.adjustmentType === "EXTRA_CHARGE") {
    return [
      { accountCode: "1100", debit: amt, credit: 0, studentId: params.studentId, lineNote: params.reason },
      { accountCode: "3001", debit: 0, credit: amt, studentId: params.studentId, lineNote: params.reason },
    ];
  }
  return [
    { accountCode: "4010", debit: amt, credit: 0, studentId: params.studentId, lineNote: params.reason },
    { accountCode: "1100", debit: 0, credit: amt, studentId: params.studentId, lineNote: params.reason },
  ];
}

export function buildFeeRefundLines(params: {
  amount: number | string | Prisma.Decimal;
  bookCoaId?: string | null;
  fallbackBookCode?: string;
  studentId: string;
  reason: string;
}): VoucherLineInput[] {
  const amt = toDecimal2(params.amount);
  if (amt.lte(0)) {
    throw new AccountingEngineError("Refund amount must be greater than 0.", 400, "INVALID_AMOUNT");
  }
  const bookTarget = params.bookCoaId
    ? { accountId: params.bookCoaId }
    : { accountCode: params.fallbackBookCode || "1001" };
  return [
    { accountCode: "2020", debit: amt, credit: 0, studentId: params.studentId, lineNote: params.reason },
    { ...bookTarget, debit: 0, credit: amt, studentId: params.studentId, lineNote: params.reason },
  ];
}

export async function postFeeBillVoucherInTx(
  tx: TxClient,
  params: {
    assignmentId: string;
    collegeId: string;
    isCentralIntake: boolean;
    studentId: string;
    amount: number;
    billDate: Date;
    narration: string;
    actorUserId?: string | null;
  }
) {
  if (params.isCentralIntake || params.amount <= 0) {
    return null;
  }
  const lines = buildFeeBillLines({
    amount: params.amount,
    isCentralIntake: false,
    studentId: params.studentId,
    note: params.narration,
  });
  return postJournalVoucherInTx(tx, {
    collegeId: params.collegeId,
    voucherTypeCode: "FEE_BILL",
    voucherDate: params.billDate,
    narration: params.narration,
    referenceType: "FEE_ASSIGNMENT",
    referenceId: params.assignmentId,
    isSystemAutoPost: true,
    createdById: params.actorUserId ?? null,
    lines,
  });
}

export async function postFeeReceiptVoucherInTx(
  tx: TxClient,
  params: {
    paymentId: string;
    collegeId: string;
    isCentralIntake: boolean;
    studentId: string;
    amount: number;
    remainingReceivable: number;
    bookId: string;
    bookType: "CASH" | "BANK";
    paidAt: Date;
    narration: string;
    actorUserId?: string | null;
  }
) {
  const bookCoa = await tx.chartOfAccount.findFirst({
    where: { accountBookId: params.bookId },
    select: { id: true },
  });
  const lines = buildFeeCollectionLines({
    amount: params.amount,
    isCentralIntake: params.isCentralIntake,
    remainingReceivable: params.remainingReceivable,
    bookCoaId: bookCoa?.id ?? null,
    fallbackBookCode: params.bookType === "BANK" ? "1010" : "1001",
    studentId: params.studentId,
    note: params.narration,
  });
  return postJournalVoucherInTx(tx, {
    collegeId: params.collegeId,
    voucherTypeCode: "RECEIPT",
    voucherDate: params.paidAt,
    narration: params.narration,
    referenceType: "FEE_PAYMENT",
    referenceId: params.paymentId,
    isSystemAutoPost: true,
    createdById: params.actorUserId ?? null,
    lines,
  });
}

export async function getStudentAdvanceBalanceInTx(
  tx: TxClient,
  studentId: string
): Promise<Prisma.Decimal> {
  const advCoa = await tx.chartOfAccount.findUnique({
    where: { code: "2020" },
    select: { id: true },
  });
  if (!advCoa) return new Prisma.Decimal(0);

  const lines = await tx.journalLine.findMany({
    where: {
      accountId: advCoa.id,
      studentId,
      voucher: { status: "POSTED" },
    },
    select: { debit: true, credit: true },
  });
  let net = new Prisma.Decimal(0);
  for (const l of lines) {
    net = net.plus(l.credit).minus(l.debit);
  }
  return Prisma.Decimal.max(new Prisma.Decimal(0), net);
}

export async function transferCentralIntakeAdvanceInTx(
  tx: TxClient,
  params: {
    studentId: string;
    targetCollegeId: string;
    billedReceivable: number;
    isCrossBank: boolean;
    transferDate: Date;
    actorUserId?: string | null;
  }
) {
  const advBal = await getStudentAdvanceBalanceInTx(tx, params.studentId);
  const { appliedAmount, lines } = buildCentralIntakeAllocationTransferLines({
    advanceBalance: advBal,
    billedReceivable: params.billedReceivable,
    isCrossBank: params.isCrossBank,
    studentId: params.studentId,
  });
  if (appliedAmount.lte(0) || lines.length === 0) return null;

  return postJournalVoucherInTx(tx, {
    collegeId: params.targetCollegeId,
    voucherTypeCode: "JOURNAL",
    voucherDate: params.transferDate,
    narration: `Central Intake Advance Transfer on College Allocation (₹${appliedAmount.toFixed(2)})`,
    referenceType: "CENTRAL_ADVANCE_TRANSFER",
    referenceId: `${params.studentId}:${params.targetCollegeId}`,
    isInterEntity: params.isCrossBank,
    isSystemAutoPost: true,
    createdById: params.actorUserId ?? null,
    lines,
  });
}

export async function reverseFeePaymentInTx(
  tx: TxClient,
  params: {
    paymentId: string;
    reason: string;
    reversalDate: Date;
    actor: { userId: string; email?: string | null; role?: string | null };
    correlationId?: string | null;
  }
) {
  const payment = await tx.payment.findUnique({
    where: { id: params.paymentId },
    include: {
      allocations: { include: { installment: true } },
      receipt: true,
    },
  });
  if (!payment) {
    throw new AccountingEngineError("Payment not found.", 404, "NOT_FOUND");
  }
  if (payment.status === PaymentStatus.REVERSED || payment.status === PaymentStatus.VOIDED) {
    throw new AccountingEngineError("Payment is already reversed.", 409, "ALREADY_REVERSED");
  }

  // Restore installment balances
  for (const alloc of payment.allocations) {
    const inst = alloc.installment;
    const totalDue = Number(inst.amountDue) + Number(inst.lateFine);
    const nextPaid = Math.max(0, Math.round((Number(inst.amountPaid) - Number(alloc.amount)) * 100) / 100);
    const nextStatus =
      nextPaid <= 0.009
        ? InstallmentStatus.PENDING
        : nextPaid >= totalDue - 0.01
          ? InstallmentStatus.PAID
          : InstallmentStatus.PARTIAL;
    await tx.feeInstallment.update({
      where: { id: inst.id },
      data: { amountPaid: nextPaid, status: nextStatus },
    });
  }

  await tx.payment.update({
    where: { id: payment.id },
    data: {
      status: PaymentStatus.REVERSED,
      voidedAt: new Date(),
      voidReason: params.reason,
      voidedById: params.actor.userId,
    },
  });

  if (payment.receipt) {
    await tx.receipt.update({
      where: { id: payment.receipt.id },
      data: { status: "REVERSED" },
    });
  }

  const linkedVoucher = await tx.journalVoucher.findFirst({
    where: { referenceType: "FEE_PAYMENT", referenceId: payment.id, status: "POSTED" },
    select: { id: true },
  });

  let reversalVoucher = null;
  if (linkedVoucher) {
    const rev = await reverseJournalVoucherInTx(tx, {
      voucherId: linkedVoucher.id,
      reason: params.reason,
      reversalDate: params.reversalDate,
      actor: params.actor,
      correlationId: params.correlationId,
    });
    reversalVoucher = rev.reversal;
  }

  return { paymentId: payment.id, reversalVoucher };
}
