import { AccountGroup, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";

export interface AccountingReportFilter {
  organizationId: string;
  collegeId?: string | null; // null / "CONSOLIDATED" => org-wide
  financialYearId?: string | null;
  startDate?: string | null; // YYYY-MM-DD
  endDate?: string | null;   // YYYY-MM-DD
  costCentreId?: string | null;
  eliminateInterEntity?: boolean;
}

const ZERO = new Prisma.Decimal("0.00");

function d(val: Prisma.Decimal | number | string | null | undefined): Prisma.Decimal {
  if (val === null || val === undefined || val === "") return ZERO;
  if (val instanceof Prisma.Decimal) return val.toDecimalPlaces(2);
  const n = typeof val === "number" ? val.toFixed(2) : String(val).trim();
  return new Prisma.Decimal(n || "0").toDecimalPlaces(2);
}

function num(val: Prisma.Decimal): number {
  return Number(val.toFixed(2));
}

function parseDateBound(dateStr: string | null | undefined, endOfDay = false): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  return new Date(`${dateStr.trim()}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
}

function isDebitNormalGroup(group: AccountGroup): boolean {
  return group === AccountGroup.ASSET || group === AccountGroup.EXPENSE;
}

function toSignedOpening(amount: Prisma.Decimal, drCr: string | null | undefined): Prisma.Decimal {
  // Positive = Debit balance, Negative = Credit balance
  const abs = amount.abs();
  return String(drCr || "DR").toUpperCase() === "CR" ? abs.neg() : abs;
}

function formatDrCr(signed: Prisma.Decimal): { amount: number; drCr: "DR" | "CR" } {
  if (signed.greaterThanOrEqualTo(ZERO)) {
    return { amount: num(signed), drCr: "DR" };
  }
  return { amount: num(signed.abs()), drCr: "CR" };
}

async function resolveDateWindow(filter: AccountingReportFilter) {
  let start = parseDateBound(filter.startDate, false);
  let end = parseDateBound(filter.endDate, true);
  let fyName = "Custom / All Dates";

  if (filter.financialYearId) {
    const fy = await db.accountingFinancialYear.findUnique({
      where: { id: filter.financialYearId },
      select: { id: true, name: true, startDate: true, endDate: true },
    });
    if (fy) {
      fyName = fy.name;
      if (!start) start = fy.startDate;
      if (!end) end = fy.endDate;
    }
  }

  return { start, end, fyName };
}

function buildVoucherWhere(
  filter: AccountingReportFilter,
  start: Date | null,
  end: Date | null,
  mode: "IN_PERIOD" | "BEFORE_START" | "UP_TO_END"
): Prisma.JournalVoucherWhereInput {
  const isConsolidated = !filter.collegeId || filter.collegeId === "CONSOLIDATED";
  const where: Prisma.JournalVoucherWhereInput = {
    organizationId: filter.organizationId,
    status: { in: ["POSTED", "REVERSED"] },
  };

  if (!isConsolidated) {
    where.collegeId = filter.collegeId!;
  }
  if (filter.eliminateInterEntity && isConsolidated) {
    where.isInterEntity = false;
  }

  if (mode === "IN_PERIOD" && (start || end)) {
    where.voucherDate = {};
    if (start) where.voucherDate.gte = start;
    if (end) where.voucherDate.lte = end;
  } else if (mode === "BEFORE_START" && start) {
    where.voucherDate = { lt: start };
  } else if (mode === "UP_TO_END" && end) {
    where.voucherDate = { lte: end };
  }

  return where;
}

async function loadScopedAccounts(filter: AccountingReportFilter) {
  const isConsolidated = !filter.collegeId || filter.collegeId === "CONSOLIDATED";
  return db.chartOfAccount.findMany({
    where: {
      isActive: true,
      OR: [{ organizationId: filter.organizationId }, { organizationId: null }],
      ...(isConsolidated
        ? {}
        : {
            OR: [{ collegeId: filter.collegeId! }, { collegeId: null }],
          }),
    },
    orderBy: [{ group: "asc" }, { code: "asc" }],
  });
}

async function aggregateLinesByAccount(
  voucherWhere: Prisma.JournalVoucherWhereInput,
  costCentreId?: string | null
) {
  const grouped = await db.journalLine.groupBy({
    by: ["accountId"],
    where: {
      voucher: voucherWhere,
      ...(costCentreId ? { costCentreId } : {}),
    },
    _sum: {
      debit: true,
      credit: true,
    },
  });

  const map = new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();
  for (const row of grouped) {
    map.set(row.accountId, {
      debit: d(row._sum.debit),
      credit: d(row._sum.credit),
    });
  }
  return map;
}

export async function getTrialBalance(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const { start, end, fyName } = await resolveDateWindow(filter);
  const accounts = await loadScopedAccounts(filter);

  const periodWhere = buildVoucherWhere(filter, start, end, "IN_PERIOD");
  const periodMap = await aggregateLinesByAccount(periodWhere, filter.costCentreId);

  const preMap = start
    ? await aggregateLinesByAccount(buildVoucherWhere(filter, start, end, "BEFORE_START"), filter.costCentreId)
    : new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();

  const rows: Array<{
    accountId: string;
    code: string;
    name: string;
    group: AccountGroup;
    accountType: string;
    openingDebit: number;
    openingCredit: number;
    periodDebit: number;
    periodCredit: number;
    closingDebit: number;
    closingCredit: number;
  }> = [];

  let totalOpeningDebit = ZERO;
  let totalOpeningCredit = ZERO;
  let totalPeriodDebit = ZERO;
  let totalPeriodCredit = ZERO;
  let totalClosingDebit = ZERO;
  let totalClosingCredit = ZERO;

  for (const acc of accounts) {
    const baseOpening = toSignedOpening(d(acc.openingBalance), acc.openingDrCr);
    const pre = preMap.get(acc.id);
    const preNet = pre ? pre.debit.minus(pre.credit) : ZERO;
    const openingSigned = baseOpening.plus(preNet);

    const per = periodMap.get(acc.id);
    const periodDebit = per ? per.debit : ZERO;
    const periodCredit = per ? per.credit : ZERO;

    const closingSigned = openingSigned.plus(periodDebit).minus(periodCredit);

    if (
      openingSigned.isZero() &&
      periodDebit.isZero() &&
      periodCredit.isZero() &&
      closingSigned.isZero()
    ) {
      continue;
    }

    const opDr = openingSigned.greaterThan(ZERO) ? openingSigned : ZERO;
    const opCr = openingSigned.lessThan(ZERO) ? openingSigned.abs() : ZERO;
    const clDr = closingSigned.greaterThan(ZERO) ? closingSigned : ZERO;
    const clCr = closingSigned.lessThan(ZERO) ? closingSigned.abs() : ZERO;

    totalOpeningDebit = totalOpeningDebit.plus(opDr);
    totalOpeningCredit = totalOpeningCredit.plus(opCr);
    totalPeriodDebit = totalPeriodDebit.plus(periodDebit);
    totalPeriodCredit = totalPeriodCredit.plus(periodCredit);
    totalClosingDebit = totalClosingDebit.plus(clDr);
    totalClosingCredit = totalClosingCredit.plus(clCr);

    rows.push({
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      group: acc.group,
      accountType: acc.accountType,
      openingDebit: num(opDr),
      openingCredit: num(opCr),
      periodDebit: num(periodDebit),
      periodCredit: num(periodCredit),
      closingDebit: num(clDr),
      closingCredit: num(clCr),
    });
  }

  return {
    meta: {
      financialYearName: fyName,
      startDate: start ? start.toISOString().slice(0, 10) : null,
      endDate: end ? end.toISOString().slice(0, 10) : null,
      scope: filter.collegeId || "CONSOLIDATED",
      eliminateInterEntity: Boolean(filter.eliminateInterEntity),
    },
    rows,
    totals: {
      openingDebit: num(totalOpeningDebit),
      openingCredit: num(totalOpeningCredit),
      periodDebit: num(totalPeriodDebit),
      periodCredit: num(totalPeriodCredit),
      closingDebit: num(totalClosingDebit),
      closingCredit: num(totalClosingCredit),
      isPeriodBalanced: totalPeriodDebit.equals(totalPeriodCredit),
      isClosingBalanced: totalClosingDebit.equals(totalClosingCredit),
    },
  };
}

export async function getGeneralLedger(
  filter: AccountingReportFilter & { accountId?: string | null }
) {
  await ensureAccountingMaster2026Schema();
  const { start, end, fyName } = await resolveDateWindow(filter);
  const accounts = await loadScopedAccounts(filter);

  const selectedAccount =
    (filter.accountId ? accounts.find((a) => a.id === filter.accountId) : null) ||
    accounts.find((a) => a.code === "1001") ||
    accounts[0] ||
    null;

  if (!selectedAccount) {
    return {
      meta: { financialYearName: fyName, startDate: null, endDate: null },
      accounts: [],
      selectedAccount: null,
      openingBalance: { amount: 0, drCr: "DR" as const },
      closingBalance: { amount: 0, drCr: "DR" as const },
      totals: { debit: 0, credit: 0 },
      entries: [],
    };
  }

  let openingSigned = toSignedOpening(d(selectedAccount.openingBalance), selectedAccount.openingDrCr);
  if (start) {
    const preAgg = await db.journalLine.aggregate({
      where: {
        accountId: selectedAccount.id,
        voucher: buildVoucherWhere(filter, start, end, "BEFORE_START"),
        ...(filter.costCentreId ? { costCentreId: filter.costCentreId } : {}),
      },
      _sum: { debit: true, credit: true },
    });
    openingSigned = openingSigned.plus(d(preAgg._sum.debit)).minus(d(preAgg._sum.credit));
  }

  const lines = await db.journalLine.findMany({
    where: {
      accountId: selectedAccount.id,
      voucher: buildVoucherWhere(filter, start, end, "IN_PERIOD"),
      ...(filter.costCentreId ? { costCentreId: filter.costCentreId } : {}),
    },
    include: {
      voucher: {
        select: {
          id: true,
          voucherNo: true,
          voucherType: true,
          voucherDate: true,
          narration: true,
          referenceType: true,
          referenceId: true,
          status: true,
          isInterEntity: true,
          college: { select: { code: true, name: true } },
        },
      },
    },
    orderBy: [{ voucher: { voucherDate: "asc" } }, { voucher: { createdAt: "asc" } }],
    take: 1000,
  });

  let running = openingSigned;
  let totalDebit = ZERO;
  let totalCredit = ZERO;

  const entries = lines.map((l) => {
    const dr = d(l.debit);
    const cr = d(l.credit);
    totalDebit = totalDebit.plus(dr);
    totalCredit = totalCredit.plus(cr);
    running = running.plus(dr).minus(cr);
    const bal = formatDrCr(running);

    return {
      lineId: l.id,
      voucherId: l.voucher.id,
      voucherNo: l.voucher.voucherNo,
      voucherType: l.voucher.voucherType,
      voucherDate: l.voucher.voucherDate.toISOString().slice(0, 10),
      narration: l.lineNote ? `${l.voucher.narration} (${l.lineNote})` : l.voucher.narration,
      referenceType: l.voucher.referenceType,
      collegeName: l.voucher.college?.name || "AMKA HQ",
      status: l.voucher.status,
      debit: num(dr),
      credit: num(cr),
      runningBalance: bal.amount,
      runningDrCr: bal.drCr,
    };
  });

  return {
    meta: {
      financialYearName: fyName,
      startDate: start ? start.toISOString().slice(0, 10) : null,
      endDate: end ? end.toISOString().slice(0, 10) : null,
    },
    accounts: accounts.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      group: a.group,
    })),
    selectedAccount: {
      id: selectedAccount.id,
      code: selectedAccount.code,
      name: selectedAccount.name,
      group: selectedAccount.group,
    },
    openingBalance: formatDrCr(openingSigned),
    closingBalance: formatDrCr(running),
    totals: { debit: num(totalDebit), credit: num(totalCredit) },
    entries,
  };
}

export async function getAccountRegisters(
  filter: AccountingReportFilter & { registerType?: "CASH" | "BANK" | "ALL" }
) {
  await ensureAccountingMaster2026Schema();
  const tb = await getTrialBalance(filter);
  const regType = filter.registerType || "ALL";

  const cashBankRows = tb.rows.filter((r) => {
    if (r.group !== AccountGroup.ASSET) return false;
    const upper = r.name.toUpperCase();
    const isCash = r.code === "1001" || r.code === "1003" || upper.includes("CASH");
    const isBank = r.code === "1002" || upper.includes("BANK") || upper.includes("UPI");
    if (regType === "CASH") return isCash;
    if (regType === "BANK") return isBank;
    return isCash || isBank;
  });

  return {
    meta: tb.meta,
    registerType: regType,
    registers: cashBankRows.map((r) => {
      const opening = r.openingDebit - r.openingCredit;
      const closing = r.closingDebit - r.closingCredit;
      return {
        accountId: r.accountId,
        code: r.code,
        name: r.name,
        kind: r.code === "1001" || r.code === "1003" || r.name.toUpperCase().includes("CASH") ? "CASH" : "BANK",
        openingBalance: Number(opening.toFixed(2)),
        receiptsDebit: r.periodDebit,
        paymentsCredit: r.periodCredit,
        closingBalance: Number(closing.toFixed(2)),
      };
    }),
  };
}

export async function getProfitAndLoss(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const { start, end, fyName } = await resolveDateWindow(filter);
  const accounts = await loadScopedAccounts(filter);
  const periodMap = await aggregateLinesByAccount(
    buildVoucherWhere(filter, start, end, "IN_PERIOD"),
    filter.costCentreId
  );

  const incomeRows: Array<{ accountId: string; code: string; name: string; amount: number }> = [];
  const expenseRows: Array<{ accountId: string; code: string; name: string; amount: number }> = [];

  let totalIncome = ZERO;
  let totalExpense = ZERO;

  for (const acc of accounts) {
    const agg = periodMap.get(acc.id);
    if (!agg) continue;
    if (acc.group === AccountGroup.INCOME) {
      const net = agg.credit.minus(agg.debit);
      if (!net.isZero()) {
        totalIncome = totalIncome.plus(net);
        incomeRows.push({ accountId: acc.id, code: acc.code, name: acc.name, amount: num(net) });
      }
    } else if (acc.group === AccountGroup.EXPENSE) {
      const net = agg.debit.minus(agg.credit);
      if (!net.isZero()) {
        totalExpense = totalExpense.plus(net);
        expenseRows.push({ accountId: acc.id, code: acc.code, name: acc.name, amount: num(net) });
      }
    }
  }

  const netSurplus = totalIncome.minus(totalExpense);

  return {
    meta: {
      financialYearName: fyName,
      startDate: start ? start.toISOString().slice(0, 10) : null,
      endDate: end ? end.toISOString().slice(0, 10) : null,
      scope: filter.collegeId || "CONSOLIDATED",
      eliminateInterEntity: Boolean(filter.eliminateInterEntity),
    },
    income: incomeRows,
    expenses: expenseRows,
    totals: {
      totalIncome: num(totalIncome),
      totalExpense: num(totalExpense),
      netSurplus: num(netSurplus),
      status: netSurplus.greaterThanOrEqualTo(ZERO) ? ("SURPLUS" as const) : ("DEFICIT" as const),
    },
  };
}

export async function getBalanceSheet(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const { start, end, fyName } = await resolveDateWindow(filter);
  const accounts = await loadScopedAccounts(filter);

  const upToEndMap = await aggregateLinesByAccount(
    buildVoucherWhere(filter, start, end, "UP_TO_END"),
    filter.costCentreId
  );

  const assets: Array<{ accountId: string; code: string; name: string; amount: number }> = [];
  const liabilities: Array<{ accountId: string; code: string; name: string; amount: number }> = [];
  const equity: Array<{ accountId: string; code: string; name: string; amount: number }> = [];

  let totalAssets = ZERO;
  let totalLiabilities = ZERO;
  let totalEquity = ZERO;
  let retainedEarnings = ZERO;

  for (const acc of accounts) {
    const baseOpening = toSignedOpening(d(acc.openingBalance), acc.openingDrCr);
    const mov = upToEndMap.get(acc.id);
    const netMov = mov ? mov.debit.minus(mov.credit) : ZERO;
    const closingSigned = baseOpening.plus(netMov);

    if (acc.group === AccountGroup.ASSET) {
      if (!closingSigned.isZero()) {
        totalAssets = totalAssets.plus(closingSigned);
        assets.push({ accountId: acc.id, code: acc.code, name: acc.name, amount: num(closingSigned) });
      }
    } else if (acc.group === AccountGroup.LIABILITY) {
      const creditBal = closingSigned.neg();
      if (!creditBal.isZero()) {
        totalLiabilities = totalLiabilities.plus(creditBal);
        liabilities.push({ accountId: acc.id, code: acc.code, name: acc.name, amount: num(creditBal) });
      }
    } else if (acc.group === AccountGroup.TRUST_FUND) {
      const creditBal = closingSigned.neg();
      if (!creditBal.isZero()) {
        totalEquity = totalEquity.plus(creditBal);
        equity.push({ accountId: acc.id, code: acc.code, name: acc.name, amount: num(creditBal) });
      }
    } else if (acc.group === AccountGroup.INCOME || acc.group === AccountGroup.EXPENSE) {
      // Cumulative net surplus (Credit-normal) flows into Retained Earnings / Surplus
      retainedEarnings = retainedEarnings.plus(closingSigned.neg());
    }
  }

  if (!retainedEarnings.isZero()) {
    totalEquity = totalEquity.plus(retainedEarnings);
    equity.push({
      accountId: "retained-surplus",
      code: "3999",
      name: "Current & Accumulated Surplus / (Deficit)",
      amount: num(retainedEarnings),
    });
  }

  const totalLiabilitiesAndEquity = totalLiabilities.plus(totalEquity);

  return {
    meta: {
      financialYearName: fyName,
      asOfDate: end ? end.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
      scope: filter.collegeId || "CONSOLIDATED",
      eliminateInterEntity: Boolean(filter.eliminateInterEntity),
    },
    assets,
    liabilities,
    equity,
    totals: {
      totalAssets: num(totalAssets),
      totalLiabilities: num(totalLiabilities),
      totalEquity: num(totalEquity),
      totalLiabilitiesAndEquity: num(totalLiabilitiesAndEquity),
      isBalanced: totalAssets.equals(totalLiabilitiesAndEquity),
    },
  };
}

export async function getCashFlowStatement(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const { start, end, fyName } = await resolveDateWindow(filter);
  const accounts = await loadScopedAccounts(filter);

  const cashAccounts = accounts.filter((a) => {
    if (a.group !== AccountGroup.ASSET) return false;
    const u = a.name.toUpperCase();
    return a.code === "1001" || a.code === "1002" || a.code === "1003" || u.includes("CASH") || u.includes("BANK") || u.includes("UPI");
  });
  const cashAccountIds = cashAccounts.map((a) => a.id);

  if (cashAccountIds.length === 0) {
    return {
      meta: { financialYearName: fyName, startDate: null, endDate: null },
      operating: { inflows: 0, outflows: 0, net: 0 },
      investing: { inflows: 0, outflows: 0, net: 0 },
      financing: { inflows: 0, outflows: 0, net: 0 },
      summary: { openingCash: 0, netChangeInCash: 0, closingCash: 0 },
    };
  }

  let openingCash = ZERO;
  for (const ca of cashAccounts) {
    openingCash = openingCash.plus(toSignedOpening(d(ca.openingBalance), ca.openingDrCr));
  }
  if (start) {
    const preAgg = await db.journalLine.aggregate({
      where: {
        accountId: { in: cashAccountIds },
        voucher: buildVoucherWhere(filter, start, end, "BEFORE_START"),
        ...(filter.costCentreId ? { costCentreId: filter.costCentreId } : {}),
      },
      _sum: { debit: true, credit: true },
    });
    openingCash = openingCash.plus(d(preAgg._sum.debit)).minus(d(preAgg._sum.credit));
  }

  const cashLines = await db.journalLine.findMany({
    where: {
      accountId: { in: cashAccountIds },
      voucher: buildVoucherWhere(filter, start, end, "IN_PERIOD"),
      ...(filter.costCentreId ? { costCentreId: filter.costCentreId } : {}),
    },
    include: {
      voucher: { select: { voucherType: true, referenceType: true } },
    },
  });

  let opIn = ZERO;
  let opOut = ZERO;
  let invIn = ZERO;
  let invOut = ZERO;
  let finIn = ZERO;
  let finOut = ZERO;

  for (const line of cashLines) {
    const dr = d(line.debit);
    const cr = d(line.credit);
    const ref = (line.voucher.referenceType || "").toUpperCase();
    if (ref.includes("ASSET") || ref.includes("CAPEX")) {
      invIn = invIn.plus(dr);
      invOut = invOut.plus(cr);
    } else if (ref.includes("CAPITAL") || ref.includes("LOAN") || ref.includes("EQUITY")) {
      finIn = finIn.plus(dr);
      finOut = finOut.plus(cr);
    } else {
      opIn = opIn.plus(dr);
      opOut = opOut.plus(cr);
    }
  }

  const opNet = opIn.minus(opOut);
  const invNet = invIn.minus(invOut);
  const finNet = finIn.minus(finOut);
  const netChange = opNet.plus(invNet).plus(finNet);
  const closingCash = openingCash.plus(netChange);

  return {
    meta: {
      financialYearName: fyName,
      startDate: start ? start.toISOString().slice(0, 10) : null,
      endDate: end ? end.toISOString().slice(0, 10) : null,
    },
    operating: { inflows: num(opIn), outflows: num(opOut), net: num(opNet) },
    investing: { inflows: num(invIn), outflows: num(invOut), net: num(invNet) },
    financing: { inflows: num(finIn), outflows: num(finOut), net: num(finNet) },
    summary: {
      openingCash: num(openingCash),
      netChangeInCash: num(netChange),
      closingCash: num(closingCash),
    },
  };
}

export async function getStudentFeeOutstandingAging(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const isConsolidated = !filter.collegeId || filter.collegeId === "CONSOLIDATED";
  const now = new Date();

  const assignments = await db.studentFeeAssignment.findMany({
    where: {
      student: {
        organizationId: filter.organizationId,
        status: { in: ["ACTIVE", "ON_HOLD"] },
      },
      ...(isConsolidated ? {} : { collegeId: filter.collegeId! }),
    },
    include: {
      college: { select: { id: true, name: true, code: true } },
      student: {
        select: {
          id: true,
          fullName: true,
          enrollmentNo: true,
          phone: true,
          createdAt: true,
        },
      },
    },
  });

  const payments = await db.payment.groupBy({
    by: ["studentId"],
    where: {
      status: "CAPTURED",
      student: { organizationId: filter.organizationId },
      ...(isConsolidated ? {} : { collegeId: filter.collegeId! }),
    },
    _sum: { amount: true },
  });

  const paidByStudent = new Map<string, Prisma.Decimal>();
  for (const p of payments) {
    paidByStudent.set(p.studentId, d(p._sum?.amount));
  }

  const byStudent = new Map<
    string,
    {
      studentId: string;
      registrationNo: string;
      fullName: string;
      phone: string | null;
      collegeName: string;
      collegeCode: string;
      totalFee: Prisma.Decimal;
      oldestDueDate: Date;
    }
  >();

  for (const a of assignments) {
    const existing = byStudent.get(a.studentId);
    const refDate = a.student.createdAt || a.createdAt;
    if (!existing) {
      byStudent.set(a.studentId, {
        studentId: a.student.id,
        registrationNo: a.student.enrollmentNo,
        fullName: a.student.fullName,
        phone: a.student.phone,
        collegeName: a.college.name,
        collegeCode: a.college.code,
        totalFee: d(a.netAmount),
        oldestDueDate: refDate,
      });
    } else {
      existing.totalFee = existing.totalFee.plus(d(a.netAmount));
      if (refDate < existing.oldestDueDate) existing.oldestDueDate = refDate;
    }
  }

  const buckets = {
    bucket0to30: ZERO,
    bucket31to60: ZERO,
    bucket61to90: ZERO,
    bucket90Plus: ZERO,
    totalPending: ZERO,
  };

  const rows: Array<{
    studentId: string;
    registrationNo: string;
    fullName: string;
    phone: string | null;
    collegeName: string;
    totalFee: number;
    paidFee: number;
    pendingFee: number;
    ageDays: number;
    bucket: "0-30" | "31-60" | "61-90" | "90+";
  }> = [];

  for (const s of byStudent.values()) {
    const paid = paidByStudent.get(s.studentId) ?? ZERO;
    const pending = s.totalFee.minus(paid);
    if (pending.lessThanOrEqualTo(ZERO)) continue;

    const ageDays = Math.max(
      0,
      Math.floor((now.getTime() - s.oldestDueDate.getTime()) / (1000 * 60 * 60 * 24))
    );
    let bucket: "0-30" | "31-60" | "61-90" | "90+" = "0-30";
    if (ageDays > 90) {
      bucket = "90+";
      buckets.bucket90Plus = buckets.bucket90Plus.plus(pending);
    } else if (ageDays > 60) {
      bucket = "61-90";
      buckets.bucket61to90 = buckets.bucket61to90.plus(pending);
    } else if (ageDays > 30) {
      bucket = "31-60";
      buckets.bucket31to60 = buckets.bucket31to60.plus(pending);
    } else {
      buckets.bucket0to30 = buckets.bucket0to30.plus(pending);
    }
    buckets.totalPending = buckets.totalPending.plus(pending);

    rows.push({
      studentId: s.studentId,
      registrationNo: s.registrationNo,
      fullName: s.fullName,
      phone: s.phone,
      collegeName: `${s.collegeName} (${s.collegeCode})`,
      totalFee: num(s.totalFee),
      paidFee: num(paid),
      pendingFee: num(pending),
      ageDays,
      bucket,
    });
  }

  rows.sort((a, b) => b.pendingFee - a.pendingFee);

  return {
    summary: {
      studentCount: rows.length,
      totalPending: num(buckets.totalPending),
      bucket0to30: num(buckets.bucket0to30),
      bucket31to60: num(buckets.bucket31to60),
      bucket61to90: num(buckets.bucket61to90),
      bucket90Plus: num(buckets.bucket90Plus),
    },
    rows,
  };
}

export async function getInstitutionBreakdown(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const { start, end, fyName } = await resolveDateWindow(filter);

  const colleges = await db.college.findMany({
    where: {
      organizationId: filter.organizationId,
      isActive: true,
      ...(filter.collegeId && filter.collegeId !== "CONSOLIDATED" ? { id: filter.collegeId } : {}),
    },
    select: { id: true, name: true, code: true, isCentralIntake: true },
    orderBy: [{ isCentralIntake: "desc" }, { name: "asc" }],
  });

  const rows: Array<{
    collegeId: string;
    collegeName: string;
    collegeCode: string;
    isCentralIntake: boolean;
    income: number;
    expenses: number;
    netSurplus: number;
    cashAndBank: number;
    studentReceivable: number;
    studentAdvanceLiability: number;
  }> = [];

  for (const col of colleges) {
    const subFilter: AccountingReportFilter = { ...filter, collegeId: col.id };
    const [pnl, bs] = await Promise.all([
      getProfitAndLoss(subFilter),
      getBalanceSheet(subFilter),
    ]);

    const cashAndBank = bs.assets
      .filter((a) => ["1001", "1002", "1003"].includes(a.code) || a.name.toUpperCase().includes("BANK") || a.name.toUpperCase().includes("CASH"))
      .reduce((acc, a) => acc + a.amount, 0);
    const studentReceivable = bs.assets
      .filter((a) => a.code === "1100")
      .reduce((acc, a) => acc + a.amount, 0);
    const studentAdvanceLiability = bs.liabilities
      .filter((l) => l.code === "2020")
      .reduce((acc, l) => acc + l.amount, 0);

    rows.push({
      collegeId: col.id,
      collegeName: col.name,
      collegeCode: col.code,
      isCentralIntake: col.isCentralIntake,
      income: pnl.totals.totalIncome,
      expenses: pnl.totals.totalExpense,
      netSurplus: pnl.totals.netSurplus,
      cashAndBank: Number(cashAndBank.toFixed(2)),
      studentReceivable: Number(studentReceivable.toFixed(2)),
      studentAdvanceLiability: Number(studentAdvanceLiability.toFixed(2)),
    });
  }

  return {
    meta: {
      financialYearName: fyName,
      startDate: start ? start.toISOString().slice(0, 10) : null,
      endDate: end ? end.toISOString().slice(0, 10) : null,
    },
    rows,
  };
}

export async function getAccountingDashboard(filter: AccountingReportFilter) {
  await ensureAccountingMaster2026Schema();
  const [tb, pnl, bs, cf, registers, breakdown] = await Promise.all([
    getTrialBalance(filter),
    getProfitAndLoss(filter),
    getBalanceSheet(filter),
    getCashFlowStatement(filter),
    getAccountRegisters({ ...filter, registerType: "ALL" }),
    getInstitutionBreakdown(filter),
  ]);

  const isConsolidated = !filter.collegeId || filter.collegeId === "CONSOLIDATED";
  const recentVouchers = await db.journalVoucher.findMany({
    where: {
      organizationId: filter.organizationId,
      status: { in: ["POSTED", "REVERSED"] },
      ...(isConsolidated ? {} : { collegeId: filter.collegeId! }),
      ...(filter.eliminateInterEntity && isConsolidated ? { isInterEntity: false } : {}),
    },
    include: { college: { select: { name: true, code: true } } },
    orderBy: [{ voucherDate: "desc" }, { createdAt: "desc" }],
    take: 15,
  });

  const cashAndBankBalance = registers.registers.reduce((acc, r) => acc + r.closingBalance, 0);
  const studentReceivable = bs.assets
    .filter((a) => a.code === "1100")
    .reduce((acc, a) => acc + a.amount, 0);
  const studentAdvanceLiability = bs.liabilities
    .filter((l) => l.code === "2020")
    .reduce((acc, l) => acc + l.amount, 0);
  const erpRentIncome = pnl.income
    .filter((i) => i.code === "3010")
    .reduce((acc, i) => acc + i.amount, 0);

  return {
    meta: tb.meta,
    kpis: {
      totalAssets: bs.totals.totalAssets,
      totalLiabilities: bs.totals.totalLiabilities,
      totalIncome: pnl.totals.totalIncome,
      totalExpenses: pnl.totals.totalExpense,
      netSurplus: pnl.totals.netSurplus,
      cashAndBankBalance: Number(cashAndBankBalance.toFixed(2)),
      studentReceivable: Number(studentReceivable.toFixed(2)),
      studentAdvanceLiability: Number(studentAdvanceLiability.toFixed(2)),
      erpRentIncome: Number(erpRentIncome.toFixed(2)),
      isTrialBalanceBalanced: tb.totals.isClosingBalanced,
      isBalanceSheetBalanced: bs.totals.isBalanced,
    },
    cashFlowSummary: cf.summary,
    registers: registers.registers,
    institutionBreakdown: breakdown.rows,
    recentVouchers: recentVouchers.map((v) => ({
      id: v.id,
      voucherNo: v.voucherNo,
      voucherType: v.voucherType,
      voucherDate: v.voucherDate.toISOString().slice(0, 10),
      narration: v.narration,
      referenceType: v.referenceType,
      status: v.status,
      isInterEntity: v.isInterEntity,
      collegeName: v.college ? `${v.college.name} (${v.college.code})` : "AMKA HQ",
      totalDebit: Number(d(v.totalDebit).toFixed(2)),
    })),
  };
}
