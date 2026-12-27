import {
  AccountBookType,
  AccountGroup,
  Prisma,
  VoucherType,
} from "@prisma/client";
import { db } from "@/lib/db";

type TxClient = Prisma.TransactionClient | typeof db;

export const PETTY_CASH_CATEGORIES = [
  "Stationery & Printing",
  "Tea & Hospitality",
  "Courier & Postage",
  "Local Travel / Conveyance",
  "Electricity / Internet / Utility",
  "Cleaning & Maintenance",
  "Hospital / Inspection Misc.",
  "Repairs",
  "Other",
] as const;

export const DEFAULT_LEAVE_TYPES = [
  { code: "CL", name: "Casual Leave (CL)", annualQuota: 12, isPaid: true },
  { code: "SL", name: "Sick / Medical Leave (SL)", annualQuota: 10, isPaid: true },
  { code: "EL", name: "Earned / Privilege Leave (EL)", annualQuota: 15, isPaid: true },
  { code: "OD", name: "Official / Inspection Duty (OD)", annualQuota: 10, isPaid: true },
  { code: "LOP", name: "Loss of Pay / Unpaid (LOP)", annualQuota: 365, isPaid: false },
];

export const STANDARD_COA: Array<{
  code: string;
  name: string;
  group: AccountGroup;
}> = [
  { code: "1001", name: "Cash in Hand (Main)", group: "ASSET" },
  { code: "1002", name: "Petty Cash Imprest", group: "ASSET" },
  { code: "1010", name: "Bank Accounts", group: "ASSET" },
  { code: "1020", name: "Staff Advances Receivable", group: "ASSET" },
  { code: "2001", name: "Trust Corpus / General Fund", group: "TRUST_FUND" },
  { code: "2010", name: "Statutory Dues Payable (PF/ESI/PT/TDS)", group: "LIABILITY" },
  { code: "3001", name: "Student Tuition & Academic Fees", group: "INCOME" },
  { code: "3002", name: "Other Receipts & Miscellaneous Income", group: "INCOME" },
  { code: "4001", name: "Staff Salaries & Allowances", group: "EXPENSE" },
  { code: "4002", name: "Agent Commissions & Incentives", group: "EXPENSE" },
  { code: "4003", name: "Petty Cash & Office Expenses", group: "EXPENSE" },
  { code: "4004", name: "Utilities, Rent & Maintenance", group: "EXPENSE" },
  { code: "4005", name: "General Operating Expenses", group: "EXPENSE" },
];

export async function ensureStandardCoa(tx: TxClient = db) {
  for (const row of STANDARD_COA) {
    await tx.chartOfAccount.upsert({
      where: { code: row.code },
      update: {},
      create: {
        code: row.code,
        name: row.name,
        group: row.group,
        isSystem: true,
        isActive: true,
      },
    });
  }
}

export async function ensureDefaultLeaveTypes(collegeId: string, tx: TxClient = db) {
  for (const lt of DEFAULT_LEAVE_TYPES) {
    await tx.leaveType.upsert({
      where: { collegeId_name: { collegeId, name: lt.name } },
      update: { code: lt.code },
      create: {
        collegeId,
        code: lt.code,
        name: lt.name,
        annualQuota: lt.annualQuota,
        isPaid: lt.isPaid,
      },
    });
  }
}

export function generateVoucherNo(prefix: string): string {
  const year = new Date().getFullYear();
  const suffix = String(Date.now()).slice(-5) + Math.floor(10 + Math.random() * 89);
  return `${prefix}-${year}-${suffix}`;
}

export async function generateSequentialPettyVoucherNo(tx: TxClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const count = await tx.pettyCashTransaction.count();
  for (let i = 1; i <= 20; i++) {
    const candidate = `PCV-${year}-${String(count + i).padStart(4, "0")}`;
    const exists = await tx.pettyCashTransaction.findUnique({
      where: { voucherNo: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return generateVoucherNo("PCV");
}

export async function resolveOrCreateBook(
  tx: TxClient,
  collegeId: string,
  bookType: AccountBookType
) {
  const existing = await tx.accountBook.findFirst({
    where: { collegeId, bookType, isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  if (existing) return existing;
  return tx.accountBook.create({
    data: {
      collegeId,
      name: bookType === "CASH" ? "Cash Book (Main)" : "Bank Book (Main)",
      bookType,
      openingBalance: 0,
      isDefault: true,
      isActive: true,
    },
  });
}

export async function postBalancedJournal(
  tx: TxClient,
  params: {
    collegeId: string | null;
    voucherType: VoucherType;
    voucherDate: Date;
    narration: string;
    referenceType?: string;
    referenceId?: string;
    createdById?: string;
    verifiedById?: string;
    lines: Array<{ accountCode: string; debit: number; credit: number; note?: string }>;
  }
) {
  await ensureStandardCoa(tx);
  const codes = Array.from(new Set(params.lines.map((l) => l.accountCode)));
  const accounts = await tx.chartOfAccount.findMany({
    where: { code: { in: codes } },
    select: { id: true, code: true },
  });
  const accMap = new Map(accounts.map((a) => [a.code, a.id]));

  const totalDebit =
    Math.round(params.lines.reduce((s, l) => s + (l.debit || 0), 0) * 100) / 100;
  const totalCredit =
    Math.round(params.lines.reduce((s, l) => s + (l.credit || 0), 0) * 100) / 100;

  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(
      `Journal voucher out of balance: Debit ₹${totalDebit} ≠ Credit ₹${totalCredit}`
    );
  }

  const prefix =
    params.voucherType === "CONTRA"
      ? "CNT"
      : params.voucherType === "FLOAT_ISSUE"
        ? "FLT"
        : params.voucherType === "PAYROLL_PAYOUT"
          ? "PAY"
          : params.voucherType === "DAY_BOOK_POST"
            ? "DBK"
            : "VCH";

  const voucherNo = generateVoucherNo(prefix);
  return tx.journalVoucher.create({
    data: {
      voucherNo,
      collegeId: params.collegeId,
      voucherType: params.voucherType,
      voucherDate: params.voucherDate,
      narration: params.narration,
      referenceType: params.referenceType || null,
      referenceId: params.referenceId || null,
      totalDebit,
      totalCredit,
      isVerified: true,
      isLocked: false,
      createdById: params.createdById || null,
      verifiedById: params.verifiedById || null,
      lines: {
        create: params.lines
          .filter((l) => (l.debit || 0) > 0 || (l.credit || 0) > 0)
          .map((l) => ({
            accountId: accMap.get(l.accountCode) ?? accounts[0].id,
            debit: l.debit || 0,
            credit: l.credit || 0,
            lineNote: l.note || null,
          })),
      },
    },
  });
}

export function formatCollegeScopeLabel(college: { name?: string | null; code?: string | null } | null | undefined, isTrustHq?: boolean): string {
  if (isTrustHq || !college) return "AMKA EduLink HQ (Trust)";
  if (college.name && college.code) return `${college.name} (${college.code})`;
  return college.name || college.code || "AMKA EduLink HQ (Trust)";
}

/**
 * 2026 Indian Payroll Calculator:
 * Supports Basic, HRA, DA, Conveyance, Special Allowance, Bonus, Attendance-Linked LOP,
 * Employee EPF (12%) + Employer EPF (12%), Employee ESI (0.75%) + Employer ESI (3.25% if Gross <= 21,000),
 * Karnataka PT (₹200/mo if Gross >= 25,000 when enabled), TDS %, and active Staff Advance EMI.
 */
export function computeEnhancedPayroll(params: {
  basicPay: number;
  hra: number;
  da: number;
  conveyance: number;
  specialAllowance: number;
  bonus?: number;
  pfEnabled: boolean;
  pfPercent: number;
  esiEnabled: boolean;
  esiPercent: number;
  ptEnabled: boolean;
  ptAmount: number;
  tdsPercent: number;
  workingDays: number;
  lopDays: number;
  advanceEmi?: number;
}) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const fixedGross =
    params.basicPay +
    params.hra +
    params.da +
    params.conveyance +
    params.specialAllowance;
  const bonus = Math.max(0, params.bonus ?? 0);
  const grossSalary = r2(fixedGross + bonus);
  const wd = Math.max(1, params.workingDays);
  const clampedLop = Math.min(wd, Math.max(0, params.lopDays));
  const leaveDeduction = r2((fixedGross / wd) * clampedLop);
  const earnedGross = Math.max(0, r2(grossSalary - leaveDeduction));

  const earnedBasic = Math.max(0, params.basicPay - (params.basicPay / wd) * clampedLop);
  const pfDeduction = params.pfEnabled ? r2((earnedBasic * params.pfPercent) / 100) : 0;
  const employerPf = params.pfEnabled ? r2((earnedBasic * 12) / 100) : 0;

  const esiEligible = params.esiEnabled && fixedGross <= 21000;
  const esiDeduction = esiEligible ? r2((earnedGross * params.esiPercent) / 100) : 0;
  const employerEsi = esiEligible ? r2((earnedGross * 3.25) / 100) : 0;

  const ptDeduction =
    params.ptEnabled && earnedGross >= 25000 ? r2(params.ptAmount || 200) : 0;
  const tdsDeduction = r2((earnedGross * params.tdsPercent) / 100);
  const advanceEmi = Math.max(0, r2(params.advanceEmi ?? 0));

  const totalDeductions = r2(
    leaveDeduction + pfDeduction + esiDeduction + ptDeduction + tdsDeduction + advanceEmi
  );
  const netSalary = Math.max(0, r2(grossSalary - totalDeductions));

  return {
    grossSalary,
    leaveDeduction,
    pfDeduction,
    employerPf,
    esiDeduction,
    employerEsi,
    ptDeduction,
    tdsDeduction,
    advanceEmi,
    totalDeductions,
    netSalary,
  };
}
