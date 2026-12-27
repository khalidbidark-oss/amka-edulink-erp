import {
  AccountBookType,
  AccountGroup,
  CommissionCalcType,
  Prisma,
} from "@prisma/client";
import { db } from "@/lib/db";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";

export type TxClient = Prisma.TransactionClient | typeof db;

export const UNLOCK_TRIGGERS = [
  "ON_ADMISSION_CONFIRMED",
  "ON_MIN_FEE_PAID",
  "ON_FULL_YEAR1_FEE_PAID",
] as const;

export type UnlockTrigger = (typeof UNLOCK_TRIGGERS)[number];

export const COMMISSION_LEDGER_STATUSES = [
  "LOCKED_WAITING_FEE",
  "PAYABLE",
  "PARTIALLY_PAID",
  "PAID",
  "ON_HOLD_CANCELLED",
] as const;

export type AgentCommissionStatus = (typeof COMMISSION_LEDGER_STATUSES)[number];

export const AGENT_STATUSES = ["ACTIVE", "SUSPENDED", "INACTIVE"] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

export function normalizeIndianPhone(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function maskPan(raw: string | null | undefined): string | null {
  const clean = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!clean) return null;
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 2)}••••${clean.slice(-4)}`;
}

export function maskBankAcc(raw: string | null | undefined): string | null {
  const clean = String(raw ?? "").trim().replace(/\s+/g, "");
  if (!clean) return null;
  if (clean.length <= 4) return clean;
  return `••••${clean.slice(-4)}`;
}

export function parseAllowedCollegeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = String(item ?? "").trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * Returns `null` when agent has access to ALL colleges, or `string[]` when
 * restricted to SELECTED_COLLEGES.
 */
export function getAgentAllowedCollegeIds(agent: {
  collegeScopeMode?: string | null;
  allowedCollegeIds?: unknown;
}): string[] | null {
  if (agent.collegeScopeMode === "SELECTED_COLLEGES") {
    return parseAllowedCollegeIds(agent.allowedCollegeIds);
  }
  return null;
}

/**
 * Lower number = higher specificity/priority so Agent + Course + Session rules
 * automatically override generic College/Global rules.
 */
export function computeRulePriority(rule: {
  agentId?: string | null;
  courseId?: string | null;
  academicSessionId?: string | null;
  collegeId?: string | null;
}): number {
  const hasAgent = Boolean(rule.agentId);
  const hasCourse = Boolean(rule.courseId);
  const hasSession = Boolean(rule.academicSessionId);
  const hasCollege = Boolean(rule.collegeId);

  if (hasAgent && hasCourse && hasSession) return 10;
  if (hasAgent && hasCourse) return 20;
  if (hasCourse && hasSession) return 30;
  if (hasCourse) return 40;
  if (hasAgent && hasCollege && hasSession) return 45;
  if (hasAgent && hasCollege) return 50;
  if (hasAgent && hasSession) return 52;
  if (hasAgent) return 55;
  if (hasCollege && hasSession) return 60;
  if (hasCollege) return 70;
  if (hasSession) return 80;
  return 100;
}

export async function findBestCommissionRule(
  tx: TxClient,
  params: {
    collegeId: string;
    courseId: string;
    sessionId?: string | null;
    agentId: string;
  }
) {
  const rules = await tx.commissionRule.findMany({
    where: {
      isActive: true,
      AND: [
        { OR: [{ collegeId: params.collegeId }, { collegeId: null }] },
        { OR: [{ courseId: params.courseId }, { courseId: null }] },
        { OR: [{ agentId: params.agentId }, { agentId: null }] },
        params.sessionId
          ? { OR: [{ academicSessionId: params.sessionId }, { academicSessionId: null }] }
          : { academicSessionId: null },
      ],
    },
    orderBy: [{ priorityOrder: "asc" }, { createdAt: "desc" }],
  });

  if (rules.length === 0) return null;

  // Deterministic tie-break using computed specificity
  const ranked = rules
    .map((r) => ({ rule: r, rank: computeRulePriority(r) }))
    .sort((a, b) => a.rank - b.rank || a.rule.priorityOrder - b.rule.priorityOrder);

  return ranked[0].rule;
}

export interface StudentFeeSnapshot {
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  year1Billed: number;
  year1Paid: number;
  lastPaymentDate: Date | null;
}

export async function computeStudentFeeTotals(
  tx: TxClient,
  studentId: string
): Promise<StudentFeeSnapshot> {
  const [assignments, lastPay] = await Promise.all([
    tx.studentFeeAssignment.findMany({
      where: { studentId },
      select: {
        yearNumber: true,
        netAmount: true,
        installments: {
          select: { amountDue: true, lateFine: true, amountPaid: true },
        },
      },
    }),
    tx.payment.findFirst({
      where: { studentId, status: "CAPTURED" },
      orderBy: { paidAt: "desc" },
      select: { paidAt: true, createdAt: true },
    }),
  ]);

  let totalBilled = 0;
  let totalPaid = 0;
  let year1Billed = 0;
  let year1Paid = 0;

  for (const a of assignments) {
    let aBilled = 0;
    let aPaid = 0;
    if (a.installments.length > 0) {
      for (const inst of a.installments) {
        aBilled += Number(inst.amountDue) + Number(inst.lateFine);
        aPaid += Number(inst.amountPaid);
      }
    } else {
      aBilled = Number(a.netAmount);
    }
    totalBilled += aBilled;
    totalPaid += aPaid;
    if ((a.yearNumber ?? 1) === 1) {
      year1Billed += aBilled;
      year1Paid += aPaid;
    }
  }

  return {
    totalBilled: round2(totalBilled),
    totalPaid: round2(totalPaid),
    pendingBalance: Math.max(0, round2(totalBilled - totalPaid)),
    year1Billed: round2(year1Billed),
    year1Paid: round2(year1Paid),
    lastPaymentDate: lastPay?.paidAt ?? lastPay?.createdAt ?? null,
  };
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Estimates the 1st-year tuition fee base for percentage commission rules.
 */
async function resolveYear1FeeBase(
  tx: TxClient,
  params: { collegeId: string; courseId: string; sessionId?: string | null; studentId: string }
): Promise<number> {
  const feeSnap = await computeStudentFeeTotals(tx, params.studentId);
  if (feeSnap.year1Billed > 0) return feeSnap.year1Billed;
  if (feeSnap.totalBilled > 0) return feeSnap.totalBilled;

  if (params.sessionId) {
    const yearStruct = await tx.courseYearFeeStructure.findFirst({
      where: {
        collegeId: params.collegeId,
        courseId: params.courseId,
        sessionId: params.sessionId,
        yearNumber: 1,
        isActive: true,
      },
      include: { items: { select: { amount: true } } },
    });
    if (yearStruct && yearStruct.items.length > 0) {
      const sum = yearStruct.items.reduce((s, i) => s + Number(i.amount), 0);
      if (sum > 0) return round2(sum);
    }

    const legacy = await tx.feeStructure.findUnique({
      where: {
        collegeId_courseId_sessionId: {
          collegeId: params.collegeId,
          courseId: params.courseId,
          sessionId: params.sessionId,
        },
      },
      select: { totalAmount: true },
    });
    if (legacy && Number(legacy.totalAmount) > 0) return round2(Number(legacy.totalAmount));
  }

  return 0;
}

function shouldUnlockByTrigger(
  trigger: string,
  minThreshold: number,
  feeSnap: StudentFeeSnapshot
): boolean {
  if (trigger === "ON_ADMISSION_CONFIRMED") return true;
  if (trigger === "ON_MIN_FEE_PAID") {
    return feeSnap.totalPaid + 0.01 >= Math.max(0, minThreshold);
  }
  if (trigger === "ON_FULL_YEAR1_FEE_PAID") {
    const target = feeSnap.year1Billed > 0 ? feeSnap.year1Billed : minThreshold;
    return target > 0 && feeSnap.totalPaid + 0.01 >= target;
  }
  return true;
}

/**
 * Idempotently creates or evaluates an `agent_commissions` ledger row when a referred
 * student's admission is confirmed. Never duplicates (unique agent_id + student_id).
 */
export async function accrueAgentCommissionForStudent(
  tx: TxClient,
  params: {
    studentId: string;
    collegeId: string;
    courseId: string;
    sessionId?: string | null;
    agentId: string;
  }
): Promise<{ created: boolean; commissionId?: string; grossAmount?: number; status?: string }> {
  try {
    await ensureAgents2026Schema();
  } catch {
    return { created: false };
  }

  const existing = await tx.agentCommission.findUnique({
    where: {
      agentId_studentId: {
        agentId: params.agentId,
        studentId: params.studentId,
      },
    },
    select: { id: true, status: true, grossCommissionInr: true },
  });
  if (existing) {
    return {
      created: false,
      commissionId: existing.id,
      grossAmount: Number(existing.grossCommissionInr),
      status: existing.status,
    };
  }

  const [agent, rule, feeSnap] = await Promise.all([
    tx.agentProfile.findUnique({
      where: { id: params.agentId },
      select: { id: true, tdsApplicable: true, tdsRatePct: true },
    }),
    findBestCommissionRule(tx, {
      collegeId: params.collegeId,
      courseId: params.courseId,
      sessionId: params.sessionId ?? null,
      agentId: params.agentId,
    }),
    computeStudentFeeTotals(tx, params.studentId),
  ]);

  if (!agent || !rule) {
    return { created: false };
  }

  let grossAmount = Number(rule.value);
  if (rule.calcType === CommissionCalcType.PERCENTAGE) {
    const baseFee = await resolveYear1FeeBase(tx, params);
    grossAmount = Math.round((baseFee * Number(rule.value)) / 100);
  }
  grossAmount = round2(Math.max(0, grossAmount));
  if (grossAmount <= 0) {
    return { created: false };
  }

  const tdsRate = agent.tdsApplicable ? Math.max(0, Number(agent.tdsRatePct || 0)) : 0;
  const tdsAmount = round2((grossAmount * tdsRate) / 100);
  const netPayable = round2(Math.max(0, grossAmount - tdsAmount));

  const trigger = rule.unlockTrigger || "ON_ADMISSION_CONFIRMED";
  const minThreshold = round2(Number(rule.minFeeThresholdInr || 0));
  const unlocked = shouldUnlockByTrigger(trigger, minThreshold, feeSnap);

  const created = await tx.agentCommission.create({
    data: {
      agentId: params.agentId,
      studentId: params.studentId,
      collegeId: params.collegeId,
      courseId: params.courseId,
      academicSessionId: params.sessionId ?? null,
      ruleId: rule.id,
      grossCommissionInr: grossAmount,
      tdsDeductedInr: tdsAmount,
      netPayableInr: netPayable,
      paidAmountInr: 0,
      balancePayableInr: netPayable,
      status: unlocked ? "PAYABLE" : "LOCKED_WAITING_FEE",
      unlockTrigger: trigger,
      minFeeThresholdInr: minThreshold,
      unlockedAt: unlocked ? new Date() : null,
      remarks: unlocked
        ? `Auto-accrued via rule "${rule.label}"`
        : `Locked until student pays ${trigger === "ON_FULL_YEAR1_FEE_PAID" ? "full 1st year fee" : `≥ ₹${minThreshold.toLocaleString("en-IN")}`} (${rule.label})`,
    },
    select: { id: true, status: true, grossCommissionInr: true },
  });

  return {
    created: true,
    commissionId: created.id,
    grossAmount: Number(created.grossCommissionInr),
    status: created.status,
  };
}

/**
 * Re-evaluates all LOCKED_WAITING_FEE commissions for a student whenever they pay fees.
 * Automatically transitions qualifying rows from LOCKED_WAITING_FEE -> PAYABLE!
 */
export async function reevaluateAgentCommissionsForStudent(
  tx: TxClient,
  studentId: string
): Promise<number> {
  try {
    await ensureAgents2026Schema();
  } catch {
    return 0;
  }

  const locked = await tx.agentCommission.findMany({
    where: { studentId, status: "LOCKED_WAITING_FEE" },
    select: {
      id: true,
      unlockTrigger: true,
      minFeeThresholdInr: true,
      remarks: true,
    },
  });
  if (locked.length === 0) return 0;

  const feeSnap = await computeStudentFeeTotals(tx, studentId);
  let unlockedCount = 0;

  for (const row of locked) {
    const threshold = Number(row.minFeeThresholdInr || 0);
    if (shouldUnlockByTrigger(row.unlockTrigger, threshold, feeSnap)) {
      await tx.agentCommission.update({
        where: { id: row.id },
        data: {
          status: "PAYABLE",
          unlockedAt: new Date(),
          remarks: `${row.remarks ? `${row.remarks} | ` : ""}Auto-unlocked (student paid ₹${feeSnap.totalPaid.toLocaleString("en-IN")})`,
        },
      });
      unlockedCount++;
    }
  }
  return unlockedCount;
}

/**
 * Generates sequential payout voucher numbers: AGP-2026-0001
 */
export async function generateNextPayoutVoucherNo(tx: TxClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `AGP-${year}-`;
  const rows = await tx.agentPayout.findMany({
    where: { payoutVoucherNo: { startsWith: prefix } },
    select: { payoutVoucherNo: true },
  });

  let maxSeq = 0;
  for (const r of rows) {
    const m = r.payoutVoucherNo.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function generateNextJournalVoucherNo(
  tx: TxClient,
  prefixTag = "PAY"
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `JV-${prefixTag}-${year}-`;
  const rows = await tx.journalVoucher.findMany({
    where: { voucherNo: { startsWith: prefix } },
    select: { voucherNo: true },
  });
  let maxSeq = 0;
  for (const r of rows) {
    const m = r.voucherNo.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

/**
 * Ensures ChartOfAccount entries exist for Agent Commission Expense, TDS Payable,
 * and Cash/Bank book control account so every payout produces a balanced journal voucher.
 */
export async function ensureAgentCommissionChartAccounts(
  tx: TxClient,
  collegeId: string | null,
  bookType: AccountBookType
) {
  const expenseCode = "5201-AGENT-COMM";
  const tdsCode = "2105-TDS-PAYABLE";
  const assetCode = bookType === AccountBookType.CASH ? "1001-CASH-BOOK" : "1002-BANK-BOOK";

  const [expenseAcc, tdsAcc, assetAcc] = await Promise.all([
    tx.chartOfAccount.upsert({
      where: { code: expenseCode },
      update: {},
      create: {
        code: expenseCode,
        name: "Agent Commission Expense",
        group: AccountGroup.EXPENSE,
        collegeId,
        isSystem: true,
        isActive: true,
      },
    }),
    tx.chartOfAccount.upsert({
      where: { code: tdsCode },
      update: {},
      create: {
        code: tdsCode,
        name: "TDS Payable (Agent Commissions)",
        group: AccountGroup.LIABILITY,
        collegeId,
        isSystem: true,
        isActive: true,
      },
    }),
    tx.chartOfAccount.upsert({
      where: { code: assetCode },
      update: {},
      create: {
        code: assetCode,
        name: bookType === AccountBookType.CASH ? "Cash in Hand" : "Bank / UPI Accounts",
        group: AccountGroup.ASSET,
        collegeId,
        isSystem: true,
        isActive: true,
      },
    }),
  ]);

  return { expenseAcc, tdsAcc, assetAcc };
}

/**
 * Safely computes live balance for any AccountBook row.
 */
export function computeLiveBookBalance(
  openingBalance: number,
  txns: Array<{ direction: string; amount: number | Prisma.Decimal }>
): number {
  let bal = Number(openingBalance || 0);
  for (const t of txns) {
    const amt = Number(t.amount || 0);
    if (t.direction === "INCOME") bal += amt;
    else bal -= amt;
  }
  return round2(bal);
}
