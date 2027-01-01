-- Phase 1 Accounting Master Schema (Additive, Idempotent, Zero Data Loss)

DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS 'FEE_BILL'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS 'FEE_REFUND'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS 'OPENING_BALANCE'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS 'CREDIT_NOTE'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS 'DEBIT_NOTE'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "VoucherType" ADD VALUE IF NOT EXISTS 'PAYROLL'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "course_year_fee_structures" ADD COLUMN IF NOT EXISTS "channel" TEXT NOT NULL DEFAULT 'COLLEGE_DIRECT';
ALTER TABLE "course_year_fee_structures" ALTER COLUMN "totalAmount" TYPE NUMERIC(14,2);

ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "parent_account_id" TEXT;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "account_type" TEXT NOT NULL DEFAULT 'LEDGER';
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "opening_balance" NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "opening_dr_cr" TEXT NOT NULL DEFAULT 'DR';
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "opening_balance_as_of" DATE;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "account_book_id" TEXT;
ALTER TABLE "chart_of_accounts" ADD COLUMN IF NOT EXISTS "allow_manual_posting" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX IF NOT EXISTS "chart_of_accounts_account_book_id_key" ON "chart_of_accounts" ("account_book_id") WHERE "account_book_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "chart_of_accounts_organization_id_idx" ON "chart_of_accounts" ("organization_id");

ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "campus_id" TEXT;
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "financial_year_id" TEXT;
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "reversal_of_voucher_id" TEXT;
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "reversed_by_voucher_id" TEXT;
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;
ALTER TABLE "journal_vouchers" ADD COLUMN IF NOT EXISTS "is_inter_entity" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "journal_vouchers" ALTER COLUMN "totalDebit" TYPE NUMERIC(14,2);
ALTER TABLE "journal_vouchers" ALTER COLUMN "totalCredit" TYPE NUMERIC(14,2);
CREATE UNIQUE INDEX IF NOT EXISTS "journal_vouchers_idempotency_key_key" ON "journal_vouchers" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "journal_vouchers_org_ref_key" ON "journal_vouchers" ("organization_id", "referenceType", "referenceId") WHERE "organization_id" IS NOT NULL AND "referenceType" IS NOT NULL AND "referenceId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "journal_vouchers_org_date_idx" ON "journal_vouchers" ("organization_id", "voucherDate");
CREATE INDEX IF NOT EXISTS "journal_vouchers_status_idx" ON "journal_vouchers" ("status");

ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "cost_centre_id" TEXT;
ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "student_id" TEXT;
ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "staff_id" TEXT;
ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "is_reconciled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "journal_lines" ADD COLUMN IF NOT EXISTS "bank_cleared_date" DATE;
ALTER TABLE "journal_lines" ALTER COLUMN "debit" TYPE NUMERIC(14,2);
ALTER TABLE "journal_lines" ALTER COLUMN "credit" TYPE NUMERIC(14,2);
CREATE INDEX IF NOT EXISTS "journal_lines_cost_centre_id_idx" ON "journal_lines" ("cost_centre_id");
CREATE INDEX IF NOT EXISTS "journal_lines_student_id_idx" ON "journal_lines" ("student_id");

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
