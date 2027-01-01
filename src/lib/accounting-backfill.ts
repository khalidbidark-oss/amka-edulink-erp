import { LedgerDirection, PaymentStatus, PayrollStatus, PettyCashTxnType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { buildFeeBillLines, buildFeeCollectionLines } from "@/lib/fee-accounting";

export const LEGACY_TXN_EXCLUDED_REF_TYPES = new Set<string>([
  "PAYMENT",
  "FEE_PAYMENT",
  "CONTRA_IN",
  "CONTRA_OUT",
  "PAYROLL",
  "PAYROLL_PAYOUT",
  "STAFF_ADVANCE",
  "PETTY_CASH_TXN",
  "PETTY_CASH_FLOAT",
  "COLLEGE_CASH_ISSUE",
  "CASH_ISSUE_RETURN",
  "AGENT_AMKA_PAYMENT",
  "AMKA_COLLEGE_PAYMENT",
  "COLLEGE_RENT_INVOICE",
  "FEE_REFUND",
]);

export function shouldSkipBackfillByCutoff(
  txnDate: Date,
  openingBalanceAsOf: Date | null | undefined
): boolean {
  if (!openingBalanceAsOf) return false;
  return txnDate.getTime() < openingBalanceAsOf.getTime();
}

export function shouldSkipLegacyLedgerTxn(referenceType: string | null | undefined): boolean {
  if (!referenceType) return false;
  return LEGACY_TXN_EXCLUDED_REF_TYPES.has(referenceType.trim().toUpperCase());
}

export interface BackfillSourceBucket {
  scanned: number;
  toCreate: number;
  created: number;
  alreadyLinked: number;
  preCutoffSkipped: number;
  centralIntakeSkipped: number;
  excludedLegacyType: number;
  totalAmountInr: number;
}

function emptyBucket(): BackfillSourceBucket {
  return {
    scanned: 0,
    toCreate: 0,
    created: 0,
    alreadyLinked: 0,
    preCutoffSkipped: 0,
    centralIntakeSkipped: 0,
    excludedLegacyType: 0,
    totalAmountInr: 0,
  };
}

export async function runAccountingBackfill(params: {
  dryRun: boolean;
  actor?: { userId: string; email?: string | null; role?: string | null };
}) {
  await ensureAccountingMaster2026Schema();

  const primaryOrg = await db.organization.findFirst({
    where: { OR: [{ code: "ORG-AMKA" }, { isPrimary: true }] },
    select: { id: true },
  });
  const orgId = primaryOrg?.id ?? "ORG-AMKA";

  const setting = await db.accountingSetting.findUnique({
    where: { organizationId: orgId },
    select: { openingBalanceAsOf: true },
  });
  const cutoff = setting?.openingBalanceAsOf ?? null;

  const existingVouchers = await db.journalVoucher.findMany({
    where: { organizationId: orgId, referenceType: { not: null }, referenceId: { not: null } },
    select: { id: true, referenceType: true, referenceId: true },
  });
  const existingRefSet = new Set(
    existingVouchers.map((v) => `${v.referenceType}::${v.referenceId}`)
  );
  const validJvIdSet = new Set(existingVouchers.map((v) => v.id));

  const [
    books,
    assignments,
    payments,
    ledgerTxns,
    payrollRuns,
    staffAdvances,
    pettyTxns,
    agentAmkaPayments,
    amkaCollegePayments,
    rentInvoices,
    coaBooks,
  ] = await Promise.all([
    db.accountBook.findMany({
      where: { isActive: true },
      include: {
        college: { select: { id: true, code: true, name: true } },
        transactions: { select: { direction: true, amount: true } },
      },
    }),
    db.studentFeeAssignment.findMany({
      include: { college: { select: { id: true, isCentralIntake: true } } },
    }),
    db.payment.findMany({
      where: { status: PaymentStatus.CAPTURED },
      include: {
        college: { select: { id: true, isCentralIntake: true } },
        student: { select: { id: true, fullName: true, enrollmentNo: true } },
        receipt: { select: { receiptNo: true } },
      },
    }),
    db.ledgerTransaction.findMany({
      include: { accountBook: { select: { id: true, name: true, bookType: true } } },
    }),
    db.payrollRun.findMany({
      where: { status: PayrollStatus.PAID },
      include: { payslips: { select: { netSalary: true, advanceEmi: true } }, college: { select: { name: true } } },
    }),
    db.staffAdvance.findMany({
      include: { staff: { select: { fullName: true } } },
    }),
    db.pettyCashTransaction.findMany({
      where: { txnType: PettyCashTxnType.EXPENSE },
    }),
    db.agentAmkaPayment.findMany({
      where: { status: "POSTED" },
      include: { agent: { select: { agentCode: true, agencyName: true } }, depositAccount: { select: { id: true, name: true, bookType: true, collegeId: true } } },
    }),
    db.amkaCollegePayment.findMany({
      where: { status: "POSTED" },
      include: { college: { select: { id: true, name: true, code: true } }, sourceAccount: { select: { id: true, name: true, bookType: true } } },
    }),
    db.collegeSubscriptionInvoice.findMany({
      where: { paymentStatus: { in: ["PAID", "PARTIAL"] }, paidAmountInr: { gt: 0 } },
      include: { college: { select: { id: true, name: true } }, depositAccount: { select: { id: true, name: true, bookType: true, collegeId: true } } },
    }),
    db.chartOfAccount.findMany({
      where: { accountBookId: { not: null } },
      select: { id: true, accountBookId: true },
    }),
  ]);

  const coaByBookId = new Map(coaBooks.map((c) => [c.accountBookId!, c.id]));
  const errors: string[] = [];

  const sources = {
    accountBooksOpening: emptyBucket(),
    feeAssignments: emptyBucket(),
    feePayments: emptyBucket(),
    ledgerTransactions: emptyBucket(),
    payrollRuns: emptyBucket(),
    staffAdvances: emptyBucket(),
    pettyCash: emptyBucket(),
    agentAmkaPayments: emptyBucket(),
    amkaCollegePayments: emptyBucket(),
    subscriptionInvoices: emptyBucket(),
  };

  // 1. AccountBook Opening Balances
  for (const b of books) {
    sources.accountBooksOpening.scanned += 1;
    const op = Number(b.openingBalance);
    if (Math.abs(op) <= 0.009) continue;
    if (existingRefSet.has(`ACCOUNT_BOOK_OPENING::${b.id}`)) {
      sources.accountBooksOpening.alreadyLinked += 1;
      continue;
    }
    sources.accountBooksOpening.toCreate += 1;
    sources.accountBooksOpening.totalAmountInr += Math.abs(op);
    if (!params.dryRun) {
      try {
        const bookCoaId = coaByBookId.get(b.id);
        const bookTarget = bookCoaId
          ? { accountId: bookCoaId }
          : { accountCode: b.bookType === "BANK" ? "1010" : "1001" };
        const absOp = Math.abs(op);
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: b.isTrustHq ? null : b.collegeId,
            voucherTypeCode: "OPENING_BALANCE",
            voucherDate: cutoff ?? new Date("2026-04-01T00:00:00.000Z"),
            narration: `Opening Balance: ${b.name}`,
            referenceType: "ACCOUNT_BOOK_OPENING",
            referenceId: b.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            actorEmail: params.actor?.email ?? null,
            actorRole: params.actor?.role ?? null,
            lines:
              op > 0
                ? [
                    { ...bookTarget, debit: absOp, credit: 0, lineNote: b.name },
                    { accountCode: "2090", debit: 0, credit: absOp, lineNote: "Opening Balance Equity" },
                  ]
                : [
                    { accountCode: "2090", debit: absOp, credit: 0, lineNote: "Opening Balance Equity" },
                    { ...bookTarget, debit: 0, credit: absOp, lineNote: b.name },
                  ],
          })
        );
        sources.accountBooksOpening.created += 1;
      } catch (e) {
        errors.push(`Book ${b.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // 2. Fee Assignments (Skip unpaid Central Intake!)
  for (const a of assignments) {
    sources.feeAssignments.scanned += 1;
    if (a.college.isCentralIntake) {
      sources.feeAssignments.centralIntakeSkipped += 1;
      continue;
    }
    if (shouldSkipBackfillByCutoff(a.createdAt, cutoff)) {
      sources.feeAssignments.preCutoffSkipped += 1;
      continue;
    }
    if (existingRefSet.has(`FEE_ASSIGNMENT::${a.id}`)) {
      sources.feeAssignments.alreadyLinked += 1;
      continue;
    }
    const amt = Number(a.netAmount);
    if (amt <= 0) continue;
    sources.feeAssignments.toCreate += 1;
    sources.feeAssignments.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const lines = buildFeeBillLines({
          amount: amt,
          isCentralIntake: false,
          studentId: a.studentId,
          note: a.title,
        });
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: a.collegeId,
            voucherTypeCode: "FEE_BILL",
            voucherDate: a.createdAt,
            narration: `Backfill Fee Billed: ${a.title}`,
            referenceType: "FEE_ASSIGNMENT",
            referenceId: a.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines,
          })
        );
        sources.feeAssignments.created += 1;
      } catch (e) {
        errors.push(`FeeAssignment ${a.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // 3. Fee Payments (Central Intake -> 2020 Advance, Allocated -> 1100 Receivable)
  for (const p of payments) {
    sources.feePayments.scanned += 1;
    const dt = p.paidAt ?? p.createdAt;
    if (shouldSkipBackfillByCutoff(dt, cutoff)) {
      sources.feePayments.preCutoffSkipped += 1;
      continue;
    }
    if (existingRefSet.has(`FEE_PAYMENT::${p.id}`)) {
      sources.feePayments.alreadyLinked += 1;
      continue;
    }
    const amt = Number(p.amount);
    if (amt <= 0) continue;
    sources.feePayments.toCreate += 1;
    sources.feePayments.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const fallbackBook = books.find((b) => b.collegeId === p.collegeId) ?? books[0];
        const bookCoaId = fallbackBook ? coaByBookId.get(fallbackBook.id) : null;
        const lines = buildFeeCollectionLines({
          amount: amt,
          isCentralIntake: p.college.isCentralIntake,
          remainingReceivable: amt,
          bookCoaId,
          fallbackBookCode: p.method === "CASH" ? "1001" : "1010",
          studentId: p.studentId,
          note: p.receipt?.receiptNo ? `Receipt ${p.receipt.receiptNo}` : "Fee Receipt",
        });
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: p.collegeId,
            voucherTypeCode: "RECEIPT",
            voucherDate: dt,
            narration: `Backfill Fee Receipt ${p.receipt?.receiptNo ?? p.id} — ${p.student.fullName}`,
            referenceType: "FEE_PAYMENT",
            referenceId: p.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines,
          })
        );
        sources.feePayments.created += 1;
      } catch (e) {
        errors.push(`Payment ${p.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // 4. LedgerTransactions (Exclude types already covered by dedicated modules)
  for (const t of ledgerTxns) {
    sources.ledgerTransactions.scanned += 1;
    if (shouldSkipLegacyLedgerTxn(t.referenceType)) {
      sources.ledgerTransactions.excludedLegacyType += 1;
      continue;
    }
    if (shouldSkipBackfillByCutoff(t.txnDate, cutoff)) {
      sources.ledgerTransactions.preCutoffSkipped += 1;
      continue;
    }
    if (existingRefSet.has(`LEDGER_TXN::${t.id}`)) {
      sources.ledgerTransactions.alreadyLinked += 1;
      continue;
    }
    const amt = Number(t.amount);
    if (amt <= 0) continue;
    sources.ledgerTransactions.toCreate += 1;
    sources.ledgerTransactions.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const bookCoaId = coaByBookId.get(t.accountBookId);
        const bookTarget = bookCoaId
          ? { accountId: bookCoaId }
          : { accountCode: t.accountBook.bookType === "BANK" ? "1010" : "1001" };
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: t.collegeId,
            voucherTypeCode: t.direction === LedgerDirection.INCOME ? "RECEIPT" : "PAYMENT",
            voucherDate: t.txnDate,
            narration: `Backfill: ${t.description}`,
            referenceType: "LEDGER_TXN",
            referenceId: t.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines:
              t.direction === LedgerDirection.INCOME
                ? [
                    { ...bookTarget, debit: amt, credit: 0, lineNote: t.accountBook.name },
                    { accountCode: "3002", debit: 0, credit: amt, lineNote: t.description },
                  ]
                : [
                    { accountCode: "4005", debit: amt, credit: 0, lineNote: t.description },
                    { ...bookTarget, debit: 0, credit: amt, lineNote: t.accountBook.name },
                  ],
          })
        );
        sources.ledgerTransactions.created += 1;
      } catch (e) {
        errors.push(`LedgerTxn ${t.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // 5. Payroll Runs
  for (const run of payrollRuns) {
    sources.payrollRuns.scanned += 1;
    const dt = run.payoutDate ?? run.createdAt;
    if (shouldSkipBackfillByCutoff(dt, cutoff)) {
      sources.payrollRuns.preCutoffSkipped += 1;
      continue;
    }
    if (existingRefSet.has(`PAYROLL_RUN::${run.id}`) || existingRefSet.has(`PayrollRun::${run.id}`)) {
      sources.payrollRuns.alreadyLinked += 1;
      continue;
    }
    const net = run.payslips.reduce((s, p) => s + Number(p.netSalary), 0);
    const emi = run.payslips.reduce((s, p) => s + Number(p.advanceEmi || 0), 0);
    if (net <= 0) continue;
    sources.payrollRuns.toCreate += 1;
    sources.payrollRuns.totalAmountInr += net + emi;
    if (!params.dryRun) {
      try {
        const bookCoaId = run.payoutBookId ? coaByBookId.get(run.payoutBookId) : null;
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: run.collegeId,
            voucherTypeCode: "PAYROLL",
            voucherDate: dt,
            narration: `Backfill Payroll ${run.month}/${run.year} — ${run.college.name}`,
            referenceType: "PAYROLL_RUN",
            referenceId: run.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines: [
              { accountCode: "4001", debit: net + emi, credit: 0, lineNote: "Staff Salaries" },
              {
                ...(bookCoaId ? { accountId: bookCoaId } : { accountCode: "1010" }),
                debit: 0,
                credit: net,
                lineNote: "Payroll Payout",
              },
              ...(emi > 0
                ? [{ accountCode: "1020", debit: 0, credit: emi, lineNote: "Advance EMI Recovery" }]
                : []),
            ],
          })
        );
        sources.payrollRuns.created += 1;
      } catch (e) {
        errors.push(`PayrollRun ${run.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // 6. Staff Advances & Petty Cash Expenses
  for (const adv of staffAdvances) {
    sources.staffAdvances.scanned += 1;
    if (shouldSkipBackfillByCutoff(adv.issueDate, cutoff)) {
      sources.staffAdvances.preCutoffSkipped += 1;
      continue;
    }
    if (existingRefSet.has(`STAFF_ADVANCE::${adv.id}`) || existingRefSet.has(`StaffAdvance::${adv.id}`)) {
      sources.staffAdvances.alreadyLinked += 1;
      continue;
    }
    const amt = Number(adv.amount);
    sources.staffAdvances.toCreate += 1;
    sources.staffAdvances.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const bookCoaId = adv.sourceBookId ? coaByBookId.get(adv.sourceBookId) : null;
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: adv.collegeId,
            voucherTypeCode: "PAYMENT",
            voucherDate: adv.issueDate,
            narration: `Backfill Staff Advance: ${adv.staff.fullName}`,
            referenceType: "STAFF_ADVANCE",
            referenceId: adv.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines: [
              { accountCode: "1020", debit: amt, credit: 0, staffId: adv.staffId, lineNote: adv.staff.fullName },
              { ...(bookCoaId ? { accountId: bookCoaId } : { accountCode: "1001" }), debit: 0, credit: amt },
            ],
          })
        );
        sources.staffAdvances.created += 1;
      } catch (e) {
        errors.push(`StaffAdvance ${adv.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  for (const pt of pettyTxns) {
    sources.pettyCash.scanned += 1;
    if (shouldSkipBackfillByCutoff(pt.txnDate, cutoff)) {
      sources.pettyCash.preCutoffSkipped += 1;
      continue;
    }
    if (existingRefSet.has(`PETTY_CASH_TXN::${pt.id}`)) {
      sources.pettyCash.alreadyLinked += 1;
      continue;
    }
    const amt = Number(pt.amount);
    sources.pettyCash.toCreate += 1;
    sources.pettyCash.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: pt.collegeId,
            voucherTypeCode: "PAYMENT",
            voucherDate: pt.txnDate,
            narration: `Backfill Petty Cash: ${pt.category} — ${pt.partyName}`,
            referenceType: "PETTY_CASH_TXN",
            referenceId: pt.id,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines: [
              { accountCode: "4003", debit: amt, credit: 0, lineNote: pt.category },
              { accountCode: "1002", debit: 0, credit: amt, lineNote: "Petty Cash Imprest" },
            ],
          })
        );
        sources.pettyCash.created += 1;
      } catch (e) {
        errors.push(`PettyCash ${pt.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // 7. Ledger 2 (Agent -> AMKA), Ledger 3 (AMKA -> College), Subscription Rent (External -> isInterEntity: false)
  for (const ap of agentAmkaPayments) {
    sources.agentAmkaPayments.scanned += 1;
    if (shouldSkipBackfillByCutoff(ap.paymentDate, cutoff)) {
      sources.agentAmkaPayments.preCutoffSkipped += 1;
      continue;
    }
    if ((ap.journalVoucherId && validJvIdSet.has(ap.journalVoucherId)) || existingRefSet.has(`AGENT_AMKA_PAYMENT::${ap.voucherNo}`)) {
      sources.agentAmkaPayments.alreadyLinked += 1;
      continue;
    }
    const amt = Number(ap.amountInr);
    sources.agentAmkaPayments.toCreate += 1;
    sources.agentAmkaPayments.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const bookCoaId = coaByBookId.get(ap.depositAccountId);
        const res = await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: ap.collegeId ?? ap.depositAccount.collegeId,
            voucherTypeCode: "RECEIPT",
            voucherDate: ap.paymentDate,
            narration: `Backfill Ledger 2 (${ap.voucherNo}) — ${ap.agent.agencyName}`,
            referenceType: "AGENT_AMKA_PAYMENT",
            referenceId: ap.voucherNo,
            isInterEntity: false,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines: [
              { ...(bookCoaId ? { accountId: bookCoaId } : { accountCode: "1010" }), debit: amt, credit: 0 },
              { accountCode: "2030", debit: 0, credit: amt, lineNote: ap.voucherNo },
            ],
          })
        );
        await db.agentAmkaPayment.update({ where: { id: ap.id }, data: { journalVoucherId: res.voucher.id } });
        sources.agentAmkaPayments.created += 1;
      } catch (e) {
        errors.push(`AgentAmkaPayment ${ap.voucherNo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  for (const cp of amkaCollegePayments) {
    sources.amkaCollegePayments.scanned += 1;
    if (shouldSkipBackfillByCutoff(cp.paymentDate, cutoff)) {
      sources.amkaCollegePayments.preCutoffSkipped += 1;
      continue;
    }
    if ((cp.journalVoucherId && validJvIdSet.has(cp.journalVoucherId)) || existingRefSet.has(`AMKA_COLLEGE_PAYMENT::${cp.voucherNo}`)) {
      sources.amkaCollegePayments.alreadyLinked += 1;
      continue;
    }
    const amt = Number(cp.amountInr);
    sources.amkaCollegePayments.toCreate += 1;
    sources.amkaCollegePayments.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const bookCoaId = coaByBookId.get(cp.sourceAccountId);
        const res = await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: cp.collegeId,
            voucherTypeCode: "PAYMENT",
            voucherDate: cp.paymentDate,
            narration: `Backfill Ledger 3 (${cp.voucherNo}) -> ${cp.college.name}`,
            referenceType: "AMKA_COLLEGE_PAYMENT",
            referenceId: cp.voucherNo,
            isInterEntity: false,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines: [
              { accountCode: "4020", debit: amt, credit: 0, lineNote: cp.voucherNo },
              { ...(bookCoaId ? { accountId: bookCoaId } : { accountCode: "1010" }), debit: 0, credit: amt },
            ],
          })
        );
        await db.amkaCollegePayment.update({ where: { id: cp.id }, data: { journalVoucherId: res.voucher.id } });
        sources.amkaCollegePayments.created += 1;
      } catch (e) {
        errors.push(`AmkaCollegePayment ${cp.voucherNo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  for (const inv of rentInvoices) {
    sources.subscriptionInvoices.scanned += 1;
    const dt = inv.paidAt ?? inv.createdAt;
    if (shouldSkipBackfillByCutoff(dt, cutoff)) {
      sources.subscriptionInvoices.preCutoffSkipped += 1;
      continue;
    }
    if ((inv.journalVoucherId && validJvIdSet.has(inv.journalVoucherId)) || existingRefSet.has(`COLLEGE_RENT_INVOICE::${inv.id}`) || existingRefSet.has(`COLLEGE_RENT_INVOICE::${inv.invoiceNo}`)) {
      sources.subscriptionInvoices.alreadyLinked += 1;
      continue;
    }
    const amt = Number(inv.paidAmountInr);
    sources.subscriptionInvoices.toCreate += 1;
    sources.subscriptionInvoices.totalAmountInr += amt;
    if (!params.dryRun) {
      try {
        const bookCoaId = inv.depositAccountId ? coaByBookId.get(inv.depositAccountId) : null;
        const res = await db.$transaction((tx) =>
          postJournalVoucherInTx(tx, {
            organizationId: orgId,
            collegeId: inv.depositAccount?.collegeId ?? inv.collegeId,
            voucherTypeCode: "RECEIPT",
            voucherDate: dt,
            narration: `Backfill ERP Rent (${inv.invoiceNo}) — ${inv.college.name}`,
            referenceType: "COLLEGE_RENT_INVOICE",
            referenceId: inv.id,
            isInterEntity: false,
            isSystemAutoPost: true,
            createdById: params.actor?.userId ?? null,
            lines: [
              { ...(bookCoaId ? { accountId: bookCoaId } : { accountCode: "1010" }), debit: amt, credit: 0 },
              { accountCode: "3010", debit: 0, credit: amt, lineNote: inv.invoiceNo },
            ],
          })
        );
        await db.collegeSubscriptionInvoice.update({ where: { id: inv.id }, data: { journalVoucherId: res.voucher.id } });
        sources.subscriptionInvoices.created += 1;
      } catch (e) {
        errors.push(`RentInvoice ${inv.invoiceNo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // Reconciliation Verification
  const postedAgg = await db.journalVoucher.aggregate({
    where: { status: "POSTED" },
    _sum: { totalDebit: true, totalCredit: true },
  });
  const totalPostedDebit = Number(postedAgg._sum.totalDebit ?? 0);
  const totalPostedCredit = Number(postedAgg._sum.totalCredit ?? 0);

  const accountBookComparison = await Promise.all(
    books.map(async (b) => {
      let legacyBalance = Number(b.openingBalance);
      for (const t of b.transactions) {
        if (t.direction === LedgerDirection.INCOME) legacyBalance += Number(t.amount);
        else legacyBalance -= Number(t.amount);
      }
      const coaId = coaByBookId.get(b.id);
      let coaBalance = Number(b.openingBalance);
      if (coaId) {
        const lineAgg = await db.journalLine.aggregate({
          where: { accountId: coaId, voucher: { status: "POSTED" } },
          _sum: { debit: true, credit: true },
        });
        coaBalance =
          Number(b.openingBalance) +
          Number(lineAgg._sum.debit ?? 0) -
          Number(lineAgg._sum.credit ?? 0);
      }
      return {
        id: b.id,
        name: b.name,
        collegeCode: b.college?.code ?? "HQ",
        legacyBalance: Math.round(legacyBalance * 100) / 100,
        coaBalance: Math.round(coaBalance * 100) / 100,
        variance: Math.round((legacyBalance - coaBalance) * 100) / 100,
      };
    })
  );

  const totals = Object.values(sources).reduce(
    (acc, s) => ({
      scanned: acc.scanned + s.scanned,
      toCreate: acc.toCreate + s.toCreate,
      created: acc.created + s.created,
      alreadyLinked: acc.alreadyLinked + s.alreadyLinked,
      preCutoffSkipped: acc.preCutoffSkipped + s.preCutoffSkipped,
      centralIntakeSkipped: acc.centralIntakeSkipped + s.centralIntakeSkipped,
      excludedLegacyType: acc.excludedLegacyType + s.excludedLegacyType,
    }),
    {
      scanned: 0,
      toCreate: 0,
      created: 0,
      alreadyLinked: 0,
      preCutoffSkipped: 0,
      centralIntakeSkipped: 0,
      excludedLegacyType: 0,
    }
  );

  return {
    dryRun: params.dryRun,
    openingBalanceAsOf: cutoff ? cutoff.toISOString().slice(0, 10) : null,
    totals,
    sources,
    reconciliation: {
      totalPostedDebit: Math.round(totalPostedDebit * 100) / 100,
      totalPostedCredit: Math.round(totalPostedCredit * 100) / 100,
      debitCreditDiff: Math.round((totalPostedDebit - totalPostedCredit) * 100) / 100,
      accountBooks: accountBookComparison,
    },
    errors,
  };
}
