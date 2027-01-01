import { AccountGroup } from "@prisma/client";
import { db } from "@/lib/db";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";
import { ensureStandardCoa, STANDARD_COA } from "@/lib/finance-helpers";

let accountingMasterReadyPromise: Promise<void> | null = null;

export const ROOT_ACCOUNT_GROUPS: Array<{
  code: string;
  name: string;
  group: AccountGroup;
}> = [
  { code: "1000", name: "Assets", group: "ASSET" },
  { code: "2000", name: "Liabilities", group: "LIABILITY" },
  { code: "2500", name: "Capital / Trust Fund", group: "TRUST_FUND" },
  { code: "3000", name: "Income & Revenue", group: "INCOME" },
  { code: "4000", name: "Expenses", group: "EXPENSE" },
];

export const EXTENDED_SYSTEM_COA: Array<{
  code: string;
  name: string;
  group: AccountGroup;
  parentCode: string;
}> = [
  { code: "1100", name: "Student Receivable", group: "ASSET", parentCode: "1000" },
  { code: "1150", name: "Inter-Entity Clearing (Due From / To HQ)", group: "ASSET", parentCode: "1000" },
  { code: "2020", name: "Student Advance Fee Liability", group: "LIABILITY", parentCode: "2000" },
  { code: "2030", name: "Agent Settlement Clearing", group: "LIABILITY", parentCode: "2000" },
  { code: "2090", name: "Opening Balance Equity", group: "TRUST_FUND", parentCode: "2500" },
  { code: "3010", name: "College ERP Rent Income", group: "INCOME", parentCode: "3000" },
  { code: "4010", name: "Scholarship / Fee Waiver Expense", group: "EXPENSE", parentCode: "4000" },
  { code: "4020", name: "College Payout Expense", group: "EXPENSE", parentCode: "4000" },
];

export const DEFAULT_VOUCHER_TYPES: Array<{
  code: string;
  name: string;
  prefix: string;
  requiresApproval: boolean;
}> = [
  { code: "RECEIPT", name: "Receipt Voucher", prefix: "RCT", requiresApproval: false },
  { code: "PAYMENT", name: "Payment Voucher", prefix: "PAY", requiresApproval: false },
  { code: "CONTRA", name: "Contra Voucher (Cash <-> Bank)", prefix: "CNT", requiresApproval: false },
  { code: "JOURNAL", name: "Journal Voucher", prefix: "JRN", requiresApproval: true },
  { code: "FEE_BILL", name: "Fee Demand / Bill Voucher", prefix: "FBL", requiresApproval: false },
  { code: "FEE_REFUND", name: "Fee Refund Voucher", prefix: "FRF", requiresApproval: true },
  { code: "OPENING_BALANCE", name: "Opening Balance Voucher", prefix: "OPN", requiresApproval: true },
  { code: "CREDIT_NOTE", name: "Credit Note / Fee Waiver", prefix: "CRN", requiresApproval: true },
  { code: "DEBIT_NOTE", name: "Debit Note / Extra Charge", prefix: "DBN", requiresApproval: true },
  { code: "PAYROLL", name: "Payroll Journal Voucher", prefix: "PRL", requiresApproval: false },
];

export const DEFAULT_PAYMENT_MODES: Array<{
  code: string;
  name: string;
  requiresReference: boolean;
}> = [
  { code: "CASH", name: "Cash", requiresReference: false },
  { code: "UPI", name: "UPI / QR", requiresReference: true },
  { code: "BANK_TRANSFER", name: "NEFT / RTGS / IMPS", requiresReference: true },
  { code: "CHEQUE", name: "Cheque", requiresReference: true },
  { code: "DD", name: "Demand Draft (DD)", requiresReference: true },
  { code: "ONLINE", name: "Online Gateway", requiresReference: true },
];

export function validateNoCoaCodeCollisions(): { ok: boolean; duplicates: string[] } {
  const allCodes = [
    ...ROOT_ACCOUNT_GROUPS.map((g) => g.code),
    ...STANDARD_COA.map((s) => s.code),
    ...EXTENDED_SYSTEM_COA.map((e) => e.code),
  ];
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const c of allCodes) {
    if (seen.has(c)) duplicates.push(c);
    seen.add(c);
  }
  return { ok: duplicates.length === 0, duplicates };
}

/**
 * Idempotent runtime DDL + Master Seeding for Phase 1 Accounting Master.
 * Safe to call repeatedly — creates zero duplicate COA, VoucherType, CostCentre, or FY rows,
 * and never alters existing AccountBook.openingBalance or posts historical vouchers.
 */
export async function ensureAccountingMaster2026Schema(): Promise<void> {
  if (!accountingMasterReadyPromise) {
    accountingMasterReadyPromise = (async () => {
      try {
        await ensureMultiOrgPhase2Schema();

        for (const v of ["FEE_BILL", "FEE_REFUND", "OPENING_BALANCE", "CREDIT_NOTE", "DEBIT_NOTE", "PAYROLL"]) {
          await db.$executeRawUnsafe(
            `DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS '${v}'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
          );
        }
        await db.$executeRawUnsafe(
          `DO $$ BEGIN ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REVERSED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
        );
        await db.$executeRawUnsafe(`ALTER TABLE "Receipt" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';`);
        await db.$executeRawUnsafe(`ALTER TABLE "course_year_fee_structures" ADD COLUMN IF NOT EXISTS "channel" TEXT NOT NULL DEFAULT 'COLLEGE_DIRECT';`);
        await db.$executeRawUnsafe(`
          DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_indexes WHERE tablename = 'course_year_fee_structures' AND indexname = 'course_year_fee_structures_collegeId_courseId_sessionId_yearNu_key') THEN
              DROP INDEX "course_year_fee_structures_collegeId_courseId_sessionId_yearNu_key";
            END IF;
          END $$;
        `);
        await db.$executeRawUnsafe(
          `CREATE UNIQUE INDEX IF NOT EXISTS "course_year_fee_structures_college_course_session_year_ch_key" ON "course_year_fee_structures" ("collegeId", "courseId", "sessionId", "yearNumber", "channel");`
        );

        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "parent_account_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "account_type" TEXT NOT NULL DEFAULT 'LEDGER';`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "opening_balance" NUMERIC(14,2) NOT NULL DEFAULT 0;`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "opening_dr_cr" TEXT NOT NULL DEFAULT 'DR';`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "opening_balance_as_of" DATE;`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "account_book_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "allow_manual_posting" BOOLEAN NOT NULL DEFAULT true;`);

        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "campus_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "financial_year_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "reversal_of_voucher_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "reversed_by_voucher_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "is_inter_entity" BOOLEAN NOT NULL DEFAULT false;`);

        await db.$executeRawUnsafe(`ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "cost_centre_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "student_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "staff_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "is_reconciled" BOOLEAN NOT NULL DEFAULT false;`);
        await db.$executeRawUnsafe(`ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "bank_cleared_date" DATE;`);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "accounting_financial_years" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "code" TEXT NOT NULL UNIQUE,
            "name" TEXT NOT NULL,
            "start_date" DATE NOT NULL,
            "end_date" DATE NOT NULL,
            "is_current" BOOLEAN NOT NULL DEFAULT false,
            "is_locked" BOOLEAN NOT NULL DEFAULT false,
            "locked_at" TIMESTAMP(3),
            "locked_by" TEXT,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "accounting_period_locks" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "college_id" TEXT,
            "financial_year_id" TEXT NOT NULL,
            "period_month" TEXT NOT NULL,
            "is_locked" BOOLEAN NOT NULL DEFAULT false,
            "locked_by" TEXT,
            "locked_at" TIMESTAMP(3),
            "remarks" TEXT,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "accounting_period_locks_org_col_month_key" UNIQUE ("organization_id", "college_id", "period_month")
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "voucher_type_masters" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "code" TEXT NOT NULL UNIQUE,
            "name" TEXT NOT NULL,
            "prefix" TEXT NOT NULL,
            "requires_approval" BOOLEAN NOT NULL DEFAULT false,
            "is_system" BOOLEAN NOT NULL DEFAULT true,
            "is_active" BOOLEAN NOT NULL DEFAULT true,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "voucher_sequences" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "college_id" TEXT,
            "financial_year_id" TEXT NOT NULL,
            "voucher_type_code" TEXT NOT NULL,
            "next_number" INTEGER NOT NULL DEFAULT 1,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "voucher_sequences_unique_key" UNIQUE ("organization_id", "college_id", "financial_year_id", "voucher_type_code")
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "cost_centres" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "college_id" TEXT,
            "campus_id" TEXT,
            "code" TEXT NOT NULL UNIQUE,
            "name" TEXT NOT NULL,
            "centre_type" TEXT NOT NULL DEFAULT 'COLLEGE',
            "is_active" BOOLEAN NOT NULL DEFAULT true,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "payment_mode_masters" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "code" TEXT NOT NULL UNIQUE,
            "name" TEXT NOT NULL,
            "default_account_book_id" TEXT,
            "requires_reference" BOOLEAN NOT NULL DEFAULT false,
            "is_active" BOOLEAN NOT NULL DEFAULT true,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "accounting_settings" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL UNIQUE,
            "opening_balance_as_of" DATE,
            "enforce_maker_checker" BOOLEAN NOT NULL DEFAULT false,
            "require_cost_centre" BOOLEAN NOT NULL DEFAULT false,
            "default_receivable_code" TEXT NOT NULL DEFAULT '1100',
            "default_advance_code" TEXT NOT NULL DEFAULT '2020',
            "default_fee_income_code" TEXT NOT NULL DEFAULT '3001',
            "default_discount_code" TEXT NOT NULL DEFAULT '4010',
            "default_inter_entity_code" TEXT NOT NULL DEFAULT '1150',
            "default_opening_equity" TEXT NOT NULL DEFAULT '2090',
            "updated_by" TEXT,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "fee_adjustment_entries" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "college_id" TEXT NOT NULL,
            "student_id" TEXT NOT NULL,
            "assignment_id" TEXT,
            "adjustment_type" TEXT NOT NULL,
            "amount" NUMERIC(14,2) NOT NULL,
            "reason" TEXT NOT NULL,
            "journal_voucher_id" TEXT,
            "created_by_id" TEXT,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "accounting_entity_mappings" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT,
            "entity_type" TEXT NOT NULL,
            "entity_id" TEXT NOT NULL,
            "cost_centre_id" TEXT,
            "cash_bank_account_book_id" TEXT,
            "settlement_ledger_id" TEXT,
            "payout_ledger_id" TEXT,
            "rent_income_ledger_id" TEXT,
            "is_internal_entity" BOOLEAN NOT NULL DEFAULT false,
            "is_active" BOOLEAN NOT NULL DEFAULT true,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "accounting_entity_mappings_type_entity_key" UNIQUE ("entity_type", "entity_id")
          );
        `);

        const primaryOrg = await db.organization.findFirst({
          where: { OR: [{ code: "ORG-AMKA" }, { isPrimary: true }] },
          select: { id: true, code: true, name: true },
        });
        const orgId = primaryOrg?.id ?? null;

        // 1. Financial Years (1 April – 31 March)
        await db.accountingFinancialYear.upsert({
          where: { code: "2025-26" },
          update: {},
          create: {
            organizationId: orgId,
            code: "2025-26",
            name: "FY 2025-26 (Apr 2025 – Mar 2026)",
            startDate: new Date("2025-04-01T00:00:00.000Z"),
            endDate: new Date("2026-03-31T00:00:00.000Z"),
            isCurrent: false,
            isLocked: false,
          },
        });
        await db.accountingFinancialYear.upsert({
          where: { code: "2026-27" },
          update: {},
          create: {
            organizationId: orgId,
            code: "2026-27",
            name: "FY 2026-27 (Apr 2026 – Mar 2027)",
            startDate: new Date("2026-04-01T00:00:00.000Z"),
            endDate: new Date("2027-03-31T00:00:00.000Z"),
            isCurrent: true,
            isLocked: false,
          },
        });

        // 2. Voucher Types (10 standard types)
        for (const vt of DEFAULT_VOUCHER_TYPES) {
          await db.voucherTypeMaster.upsert({
            where: { code: vt.code },
            update: {},
            create: {
              organizationId: orgId,
              code: vt.code,
              name: vt.name,
              prefix: vt.prefix,
              requiresApproval: vt.requiresApproval,
              isSystem: true,
              isActive: true,
            },
          });
        }

        // 3. Payment Modes
        for (const pm of DEFAULT_PAYMENT_MODES) {
          await db.paymentModeMaster.upsert({
            where: { code: pm.code },
            update: {},
            create: {
              organizationId: orgId,
              code: pm.code,
              name: pm.name,
              requiresReference: pm.requiresReference,
              isActive: true,
            },
          });
        }

        // 4. Accounting Settings for primary org
        if (orgId) {
          await db.accountingSetting.upsert({
            where: { organizationId: orgId },
            update: {},
            create: {
              organizationId: orgId,
              enforceMakerChecker: false,
              requireCostCentre: false,
            },
          });
        }

        // 5. Hierarchical COA: Root Groups -> Standard COA -> Extended System Ledgers
        const groupIdByGroup = new Map<AccountGroup, string>();
        for (const g of ROOT_ACCOUNT_GROUPS) {
          const row = await db.chartOfAccount.upsert({
            where: { code: g.code },
            update: { accountType: "GROUP", allowManualPosting: false, ...(orgId ? { organizationId: orgId } : {}) },
            create: {
              organizationId: orgId,
              code: g.code,
              name: g.name,
              group: g.group,
              accountType: "GROUP",
              allowManualPosting: false,
              isSystem: true,
              isActive: true,
            },
            select: { id: true, group: true },
          });
          groupIdByGroup.set(row.group, row.id);
        }

        await ensureStandardCoa(db);
        for (const std of STANDARD_COA) {
          const parentId = groupIdByGroup.get(std.group) ?? null;
          await db.chartOfAccount.updateMany({
            where: { code: std.code, parentAccountId: null },
            data: {
              parentAccountId: parentId,
              accountType: "LEDGER",
              ...(orgId ? { organizationId: orgId } : {}),
            },
          });
        }

        for (const ext of EXTENDED_SYSTEM_COA) {
          const parentId = groupIdByGroup.get(ext.group) ?? null;
          await db.chartOfAccount.upsert({
            where: { code: ext.code },
            update: {
              parentAccountId: parentId,
              ...(orgId ? { organizationId: orgId } : {}),
            },
            create: {
              organizationId: orgId,
              parentAccountId: parentId,
              code: ext.code,
              name: ext.name,
              group: ext.group,
              accountType: "LEDGER",
              allowManualPosting: true,
              isSystem: true,
              isActive: true,
            },
          });
        }

        // 6. Link existing AccountBooks to COA Cash/Bank ledgers (without modifying openingBalance)
        const books = await db.accountBook.findMany({
          where: { isActive: true },
          select: { id: true, collegeId: true, name: true, bookType: true, openingBalance: true, isTrustHq: true },
        });
        const assetGroupId = groupIdByGroup.get("ASSET") ?? null;
        for (const b of books) {
          const existingLink = await db.chartOfAccount.findFirst({
            where: { accountBookId: b.id },
            select: { id: true },
          });
          if (existingLink) continue;
          const code = `BK-${b.id.slice(-8).toUpperCase()}`;
          await db.chartOfAccount.upsert({
            where: { code },
            update: { accountBookId: b.id },
            create: {
              organizationId: orgId,
              parentAccountId: assetGroupId,
              collegeId: b.isTrustHq ? null : b.collegeId,
              code,
              name: `${b.name} (${b.bookType})`,
              group: "ASSET",
              accountType: "LEDGER",
              openingBalance: b.openingBalance,
              openingDrCr: "DR",
              accountBookId: b.id,
              allowManualPosting: true,
              isSystem: true,
              isActive: true,
            },
          });
        }

        // 7. Cost Centres mapped to Organization, Colleges, and Campuses
        if (primaryOrg) {
          await db.costCentre.upsert({
            where: { code: `ORG-${primaryOrg.code}` },
            update: {},
            create: {
              organizationId: primaryOrg.id,
              code: `ORG-${primaryOrg.code}`,
              name: `${primaryOrg.name} (Organization HQ)`,
              centreType: "ORGANIZATION",
              isActive: true,
            },
          });
        }
        const [colleges, campuses] = await Promise.all([
          db.college.findMany({
            where: { isActive: true },
            select: { id: true, organizationId: true, code: true, name: true },
          }),
          db.campus.findMany({
            where: { isActive: true },
            select: { id: true, organizationId: true, collegeId: true, code: true, name: true },
          }),
        ]);
        for (const c of colleges) {
          await db.costCentre.upsert({
            where: { code: `COL-${c.code}` },
            update: {},
            create: {
              organizationId: c.organizationId ?? orgId,
              collegeId: c.id,
              code: `COL-${c.code}`,
              name: `${c.name} (${c.code})`,
              centreType: "COLLEGE",
              isActive: true,
            },
          });
        }
        for (const cmp of campuses) {
          await db.costCentre.upsert({
            where: { code: `CMP-${cmp.collegeId.slice(-6)}-${cmp.code}` },
            update: {},
            create: {
              organizationId: cmp.organizationId ?? orgId,
              collegeId: cmp.collegeId,
              campusId: cmp.id,
              code: `CMP-${cmp.collegeId.slice(-6)}-${cmp.code}`,
              name: cmp.name,
              centreType: "CAMPUS",
              isActive: true,
            },
          });
        }
      } catch (err) {
        accountingMasterReadyPromise = null;
        console.error("[ensureAccountingMaster2026Schema] Bootstrap failed:", err);
        throw err;
      }
    })();
  }
  return accountingMasterReadyPromise;
}
