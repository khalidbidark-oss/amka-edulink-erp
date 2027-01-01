import crypto from "crypto";
import { Prisma, VoucherType } from "@prisma/client";
import { db } from "@/lib/db";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";

export type TxClient = Prisma.TransactionClient | typeof db;

export class AccountingEngineError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "ACCOUNTING_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface VoucherLineInput {
  accountId?: string;
  accountCode?: string;
  debit: number | string | Prisma.Decimal;
  credit: number | string | Prisma.Decimal;
  costCentreId?: string | null;
  studentId?: string | null;
  staffId?: string | null;
  lineNote?: string | null;
}

export interface PostVoucherInput {
  organizationId?: string | null;
  collegeId?: string | null;
  campusId?: string | null;
  voucherTypeCode: string;
  voucherDate: Date;
  narration: string;
  referenceType?: string | null;
  referenceId?: string | null;
  idempotencyKey?: string | null;
  isInterEntity?: boolean;
  requestedStatus?: "DRAFT" | "PENDING_APPROVAL" | "POSTED";
  isSystemAutoPost?: boolean;
  createdById?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  correlationId?: string | null;
  lines: VoucherLineInput[];
}

export function toDecimal2(val: number | string | Prisma.Decimal): Prisma.Decimal {
  const d = val instanceof Prisma.Decimal ? val : new Prisma.Decimal(val || 0);
  return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function validateVoucherLinesDecimal(lines: VoucherLineInput[]): {
  totalDebit: Prisma.Decimal;
  totalCredit: Prisma.Decimal;
  normalized: Array<VoucherLineInput & { debitDec: Prisma.Decimal; creditDec: Prisma.Decimal }>;
} {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new AccountingEngineError("A double-entry voucher requires at least 2 lines.", 400, "MIN_LINES");
  }
  let totalDebit = new Prisma.Decimal(0);
  let totalCredit = new Prisma.Decimal(0);
  const normalized: Array<VoucherLineInput & { debitDec: Prisma.Decimal; creditDec: Prisma.Decimal }> = [];

  for (const line of lines) {
    const d = toDecimal2(line.debit ?? 0);
    const c = toDecimal2(line.credit ?? 0);
    if (d.isNegative() || c.isNegative()) {
      throw new AccountingEngineError("Debit and credit amounts cannot be negative.", 400, "NEGATIVE_AMOUNT");
    }
    if (d.greaterThan(0) && c.greaterThan(0)) {
      throw new AccountingEngineError("A single journal line cannot have both Debit and Credit > 0.", 400, "BOTH_SIDES");
    }
    if (d.isZero() && c.isZero()) {
      throw new AccountingEngineError("A journal line must have either Debit > 0 or Credit > 0.", 400, "ZERO_LINE");
    }
    totalDebit = totalDebit.plus(d);
    totalCredit = totalCredit.plus(c);
    normalized.push({ ...line, debitDec: d, creditDec: c });
  }

  if (!totalDebit.equals(totalCredit) || totalDebit.lte(0)) {
    throw new AccountingEngineError(
      `Unbalanced voucher: Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)}).`,
      400,
      "UNBALANCED_VOUCHER"
    );
  }
  return { totalDebit, totalCredit, normalized };
}

export function assertMakerChecker(createdById: string | null | undefined, actorUserId: string): void {
  if (createdById && actorUserId && createdById === actorUserId) {
    throw new AccountingEngineError(
      "Maker-Checker Violation: You cannot approve your own voucher.",
      403,
      "MAKER_CHECKER_VIOLATION"
    );
  }
}

export function mapVoucherTypeCodeToEnum(code: string): VoucherType {
  const upper = code.trim().toUpperCase();
  const valid = new Set<string>([
    "PAYMENT",
    "RECEIPT",
    "JOURNAL",
    "CONTRA",
    "FLOAT_ISSUE",
    "PAYROLL_PAYOUT",
    "DAY_BOOK_POST",
    "FEE_BILL",
    "FEE_REFUND",
    "OPENING_BALANCE",
    "CREDIT_NOTE",
    "DEBIT_NOTE",
    "PAYROLL",
  ]);
  if (valid.has(upper)) return upper as VoucherType;
  return VoucherType.JOURNAL;
}

export async function assertPeriodOpenInTx(
  tx: TxClient,
  params: { organizationId: string; collegeId: string | null; date: Date }
) {
  const { organizationId, collegeId, date } = params;
  const periodMonth = date.toISOString().slice(0, 7);

  const fy = await tx.accountingFinancialYear.findFirst({
    where: {
      OR: [{ organizationId }, { organizationId: null }],
      startDate: { lte: date },
      endDate: { gte: date },
    },
    orderBy: { organizationId: "desc" },
  });

  if (fy?.isLocked) {
    throw new AccountingEngineError(
      `Financial Year ${fy.code} is locked. Posting to ${periodMonth} is not permitted.`,
      403,
      "FY_LOCKED"
    );
  }

  const lock = await tx.accountingPeriodLock.findFirst({
    where: {
      periodMonth,
      isLocked: true,
      AND: [
        { OR: [{ organizationId }, { organizationId: null }] },
        { OR: [{ collegeId: null }, ...(collegeId ? [{ collegeId }] : [])] },
      ],
    },
  });

  if (lock) {
    throw new AccountingEngineError(
      `Accounting period ${periodMonth} is locked. Unlock it in Accounting Master before posting.`,
      403,
      "PERIOD_LOCKED"
    );
  }

  return fy;
}

export async function allocateVoucherNumberInTx(
  tx: TxClient,
  params: {
    organizationId: string;
    collegeId: string | null;
    financialYearId: string;
    voucherTypeCode: string;
    prefix: string;
    fyCode: string;
  }
): Promise<string> {
  const collegeKey = params.collegeId || "__ORG__";
  const seqId = `seq_${crypto.randomBytes(8).toString("hex")}`;
  const rows = await tx.$queryRawUnsafe<Array<{ next_number: number }>>(
    `
    INSERT INTO "voucher_sequences" ("id", "organization_id", "college_id", "financial_year_id", "voucher_type_code", "next_number", "updated_at")
    VALUES ($1, $2, $3, $4, $5, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id", "college_id", "financial_year_id", "voucher_type_code")
    DO UPDATE SET "next_number" = "voucher_sequences"."next_number" + 1, "updated_at" = CURRENT_TIMESTAMP
    RETURNING "next_number";
    `,
    seqId,
    params.organizationId,
    collegeKey,
    params.financialYearId,
    params.voucherTypeCode
  );
  const seq = Number(rows[0]?.next_number ?? 1);
  return `${params.prefix}/${params.fyCode}/${String(seq).padStart(5, "0")}`;
}

export async function postJournalVoucherInTx(tx: TxClient, input: PostVoucherInput) {
  await ensureAccountingMaster2026Schema();

  // Resolve primary organization if omitted
  let orgId = input.organizationId ?? null;
  if (!orgId && input.collegeId) {
    const col = await tx.college.findUnique({
      where: { id: input.collegeId },
      select: { organizationId: true },
    });
    orgId = col?.organizationId ?? null;
  }
  if (!orgId) {
    const primaryOrg = await tx.organization.findFirst({
      where: { OR: [{ code: "ORG-AMKA" }, { isPrimary: true }] },
      select: { id: true },
    });
    orgId = primaryOrg?.id ?? "ORG-AMKA";
  }

  // Idempotency checks
  if (input.idempotencyKey) {
    const existingByKey = await tx.journalVoucher.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { lines: true },
    });
    if (existingByKey) {
      return { voucher: existingByKey, replayed: true };
    }
  }

  if (input.referenceType && input.referenceId) {
    const existingByRef = await tx.journalVoucher.findFirst({
      where: {
        organizationId: orgId,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
      },
      include: { lines: true },
    });
    if (existingByRef) {
      return { voucher: existingByRef, replayed: true };
    }
  }

  const { totalDebit, totalCredit, normalized } = validateVoucherLinesDecimal(input.lines);
  const fy = await assertPeriodOpenInTx(tx, {
    organizationId: orgId,
    collegeId: input.collegeId ?? null,
    date: input.voucherDate,
  });

  const vTypeMaster = await tx.voucherTypeMaster.findUnique({
    where: { code: input.voucherTypeCode.trim().toUpperCase() },
  });
  const prefix = vTypeMaster?.prefix ?? input.voucherTypeCode.slice(0, 3).toUpperCase();
  const fyId = fy?.id ?? "FY-DEFAULT";
  const fyCode = fy?.code ?? String(input.voucherDate.getUTCFullYear());

  // Validate every COA ledger account
  const resolvedLines: Array<{
    accountId: string;
    debit: Prisma.Decimal;
    credit: Prisma.Decimal;
    costCentreId: string | null;
    studentId: string | null;
    staffId: string | null;
    lineNote: string | null;
  }> = [];

  for (const line of normalized) {
    const acct = line.accountId
      ? await tx.chartOfAccount.findUnique({ where: { id: line.accountId } })
      : line.accountCode
        ? await tx.chartOfAccount.findUnique({ where: { code: line.accountCode } })
        : null;

    if (!acct || !acct.isActive) {
      throw new AccountingEngineError(
        `Account ${line.accountCode || line.accountId || "unknown"} not found or inactive.`,
        400,
        "INVALID_ACCOUNT"
      );
    }
    if (acct.accountType === "GROUP") {
      throw new AccountingEngineError(
        `Cannot post directly to GROUP account "${acct.code} — ${acct.name}". Select a LEDGER account.`,
        400,
        "GROUP_ACCOUNT_FORBIDDEN"
      );
    }
    if (acct.organizationId && acct.organizationId !== orgId) {
      throw new AccountingEngineError(
        `Account "${acct.code}" belongs to another organization.`,
        403,
        "CROSS_ORG_ACCOUNT"
      );
    }
    resolvedLines.push({
      accountId: acct.id,
      debit: line.debitDec,
      credit: line.creditDec,
      costCentreId: line.costCentreId ?? null,
      studentId: line.studentId ?? null,
      staffId: line.staffId ?? null,
      lineNote: line.lineNote ?? null,
    });
  }

  // Determine lifecycle status
  let finalStatus: "DRAFT" | "PENDING_APPROVAL" | "POSTED" = "POSTED";
  if (input.requestedStatus === "DRAFT") {
    finalStatus = "DRAFT";
  } else if (!input.isSystemAutoPost && vTypeMaster?.requiresApproval) {
    finalStatus = "PENDING_APPROVAL";
  } else if (input.requestedStatus === "PENDING_APPROVAL") {
    finalStatus = "PENDING_APPROVAL";
  }

  const voucherNo = await allocateVoucherNumberInTx(tx, {
    organizationId: orgId,
    collegeId: input.collegeId ?? null,
    financialYearId: fyId,
    voucherTypeCode: input.voucherTypeCode.trim().toUpperCase(),
    prefix,
    fyCode,
  });

  const voucher = await tx.journalVoucher.create({
    data: {
      voucherNo,
      organizationId: orgId,
      collegeId: input.collegeId ?? null,
      campusId: input.campusId ?? null,
      financialYearId: fy?.id ?? null,
      voucherType: mapVoucherTypeCodeToEnum(input.voucherTypeCode),
      voucherDate: input.voucherDate,
      narration: input.narration,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      status: finalStatus,
      idempotencyKey: input.idempotencyKey ?? null,
      isInterEntity: Boolean(input.isInterEntity),
      totalDebit,
      totalCredit,
      isVerified: finalStatus === "POSTED",
      isLocked: finalStatus === "POSTED",
      createdById: input.createdById ?? null,
      verifiedById: finalStatus === "POSTED" ? input.createdById ?? null : null,
      lines: {
        create: resolvedLines,
      },
    },
    include: { lines: true },
  });

  await tx.auditLog.create({
    data: {
      organizationId: orgId,
      collegeId: input.collegeId ?? null,
      actorUserId: input.createdById ?? null,
      actorEmail: input.actorEmail ?? null,
      actorRole: input.actorRole ?? null,
      correlationId: input.correlationId ?? crypto.randomUUID(),
      module: "ACCOUNTS",
      action: `VOUCHER_${finalStatus}`,
      entityType: "JournalVoucher",
      entityId: voucher.id,
      newValue: {
        voucherNo: voucher.voucherNo,
        voucherType: voucher.voucherType,
        status: finalStatus,
        totalDebit: totalDebit.toFixed(2),
        totalCredit: totalCredit.toFixed(2),
      } as Prisma.InputJsonValue,
    },
  });

  return { voucher, replayed: false };
}

export async function transitionVoucherStatusInTx(
  tx: TxClient,
  params: {
    voucherId: string;
    action: "SUBMIT" | "APPROVE" | "REJECT" | "CANCEL";
    actor: { userId: string; email?: string | null; role?: string | null };
    reason?: string | null;
    correlationId?: string | null;
  }
) {
  const { voucherId, action, actor, reason } = params;
  const voucher = await tx.journalVoucher.findUnique({
    where: { id: voucherId },
    include: { lines: true },
  });
  if (!voucher) {
    throw new AccountingEngineError("Voucher not found.", 404, "NOT_FOUND");
  }

  if (action === "SUBMIT") {
    if (voucher.status !== "DRAFT") {
      throw new AccountingEngineError("Only DRAFT vouchers can be submitted.", 400, "INVALID_STATE");
    }
    const updated = await tx.journalVoucher.update({
      where: { id: voucher.id },
      data: { status: "PENDING_APPROVAL" },
    });
    return updated;
  }

  if (action === "APPROVE") {
    if (voucher.status !== "PENDING_APPROVAL") {
      throw new AccountingEngineError("Only PENDING_APPROVAL vouchers can be approved.", 400, "INVALID_STATE");
    }
    assertMakerChecker(voucher.createdById, actor.userId);
    await assertPeriodOpenInTx(tx, {
      organizationId: voucher.organizationId ?? "ORG-AMKA",
      collegeId: voucher.collegeId ?? null,
      date: voucher.voucherDate,
    });
    const updated = await tx.journalVoucher.update({
      where: { id: voucher.id },
      data: {
        status: "POSTED",
        isVerified: true,
        isLocked: true,
        verifiedById: actor.userId,
      },
    });
    await tx.auditLog.create({
      data: {
        organizationId: voucher.organizationId,
        collegeId: voucher.collegeId,
        actorUserId: actor.userId,
        actorEmail: actor.email ?? null,
        actorRole: actor.role ?? null,
        correlationId: params.correlationId ?? crypto.randomUUID(),
        module: "ACCOUNTS",
        action: "VOUCHER_APPROVED_POSTED",
        entityType: "JournalVoucher",
        entityId: voucher.id,
        newValue: { voucherNo: voucher.voucherNo, status: "POSTED" } as Prisma.InputJsonValue,
      },
    });
    return updated;
  }

  if (action === "REJECT") {
    if (voucher.status !== "PENDING_APPROVAL") {
      throw new AccountingEngineError("Only PENDING_APPROVAL vouchers can be rejected.", 400, "INVALID_STATE");
    }
    const updated = await tx.journalVoucher.update({
      where: { id: voucher.id },
      data: {
        status: "REJECTED",
        narration: reason ? `${voucher.narration} [REJECTED: ${reason}]` : voucher.narration,
      },
    });
    await tx.auditLog.create({
      data: {
        organizationId: voucher.organizationId,
        collegeId: voucher.collegeId,
        actorUserId: actor.userId,
        actorEmail: actor.email ?? null,
        actorRole: actor.role ?? null,
        correlationId: params.correlationId ?? crypto.randomUUID(),
        module: "ACCOUNTS",
        action: "VOUCHER_REJECTED",
        entityType: "JournalVoucher",
        entityId: voucher.id,
        newValue: { voucherNo: voucher.voucherNo, reason: reason || null } as Prisma.InputJsonValue,
      },
    });
    return updated;
  }

  // CANCEL
  if (!["DRAFT", "PENDING_APPROVAL"].includes(voucher.status)) {
    throw new AccountingEngineError("Posted vouchers cannot be cancelled; use Reversal Voucher.", 400, "INVALID_STATE");
  }
  return tx.journalVoucher.update({
    where: { id: voucher.id },
    data: { status: "CANCELLED" },
  });
}

export async function reverseJournalVoucherInTx(
  tx: TxClient,
  params: {
    voucherId: string;
    reason: string;
    reversalDate: Date;
    actor: { userId: string; email?: string | null; role?: string | null };
    correlationId?: string | null;
  }
) {
  const { voucherId, reason, reversalDate, actor } = params;
  if (!reason || reason.trim().length < 3) {
    throw new AccountingEngineError("A reversal reason (min 3 chars) is required.", 400, "REASON_REQUIRED");
  }

  const original = await tx.journalVoucher.findUnique({
    where: { id: voucherId },
    include: { lines: true },
  });
  if (!original) {
    throw new AccountingEngineError("Original voucher not found.", 404, "NOT_FOUND");
  }
  if (original.status !== "POSTED" || original.reversedByVoucherId) {
    throw new AccountingEngineError(
      `Voucher ${original.voucherNo} cannot be reversed (status: ${original.status}).`,
      409,
      "ALREADY_REVERSED"
    );
  }

  const orgId = original.organizationId ?? "ORG-AMKA";
  const fy = await assertPeriodOpenInTx(tx, {
    organizationId: orgId,
    collegeId: original.collegeId ?? null,
    date: reversalDate,
  });

  const voucherNo = await allocateVoucherNumberInTx(tx, {
    organizationId: orgId,
    collegeId: original.collegeId ?? null,
    financialYearId: fy?.id ?? original.financialYearId ?? "FY-DEFAULT",
    voucherTypeCode: String(original.voucherType),
    prefix: "REV",
    fyCode: fy?.code ?? String(reversalDate.getUTCFullYear()),
  });

  const reversal = await tx.journalVoucher.create({
    data: {
      voucherNo,
      organizationId: orgId,
      collegeId: original.collegeId,
      campusId: original.campusId,
      financialYearId: fy?.id ?? original.financialYearId,
      voucherType: original.voucherType,
      voucherDate: reversalDate,
      narration: `REVERSAL of ${original.voucherNo}: ${reason.trim()}`,
      referenceType: "REVERSAL",
      referenceId: original.id,
      status: "POSTED",
      reversalOfVoucherId: original.id,
      isInterEntity: original.isInterEntity,
      totalDebit: original.totalCredit,
      totalCredit: original.totalDebit,
      isVerified: true,
      isLocked: true,
      createdById: actor.userId,
      verifiedById: actor.userId,
      lines: {
        create: original.lines.map((l) => ({
          accountId: l.accountId,
          costCentreId: l.costCentreId,
          studentId: l.studentId,
          staffId: l.staffId,
          debit: l.credit, // Swap Debit <-> Credit
          credit: l.debit,
          lineNote: l.lineNote ? `Rev: ${l.lineNote}` : `Reversal of ${original.voucherNo}`,
        })),
      },
    },
    include: { lines: true },
  });

  await tx.journalVoucher.update({
    where: { id: original.id },
    data: {
      status: "REVERSED",
      reversedByVoucherId: reversal.id,
    },
  });

  await tx.auditLog.create({
    data: {
      organizationId: orgId,
      collegeId: original.collegeId,
      actorUserId: actor.userId,
      actorEmail: actor.email ?? null,
      actorRole: actor.role ?? null,
      correlationId: params.correlationId ?? crypto.randomUUID(),
      module: "ACCOUNTS",
      action: "VOUCHER_REVERSED",
      entityType: "JournalVoucher",
      entityId: original.id,
      newValue: {
        originalVoucherNo: original.voucherNo,
        reversalVoucherNo: reversal.voucherNo,
        reason: reason.trim(),
      } as Prisma.InputJsonValue,
    },
  });

  return { originalId: original.id, reversal };
}
