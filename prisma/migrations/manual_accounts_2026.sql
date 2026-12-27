-- Safe, idempotent migration: Multi-College Accounts 2026 & College-Wise Cash Issues
-- Zero data loss: preserves all existing AccountBook, LedgerTransaction, PettyCashWallet, and Journal records.

DO $$ BEGIN
  ALTER TYPE "AccountBookType" ADD VALUE IF NOT EXISTS 'UPI_MERCHANT';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CashIssueType" AS ENUM (
    'PETTY_CASH_FLOAT',
    'COLLEGE_CASH_ADVANCE',
    'EVENT_INSPECTION_CASH',
    'STAFF_IMPREST'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CashIssueStatus" AS ENUM (
    'ISSUED',
    'ACKNOWLEDGED',
    'SETTLED',
    'CANCELLED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "AccountBook"
  ADD COLUMN IF NOT EXISTS "account_number" TEXT,
  ADD COLUMN IF NOT EXISTS "upi_id" TEXT,
  ADD COLUMN IF NOT EXISTS "is_default_fee_account" BOOLEAN NOT NULL DEFAULT false;

-- Sync existing default bank/cash books
UPDATE "AccountBook"
SET "is_default_fee_account" = true
WHERE "isDefault" = true AND "is_default_fee_account" = false;

CREATE TABLE IF NOT EXISTS "college_cash_issues" (
  "id" TEXT NOT NULL,
  "issue_voucher_no" TEXT NOT NULL,
  "issue_date" DATE NOT NULL,
  "source_college_id" TEXT,
  "source_account_id" TEXT NOT NULL,
  "target_college_id" TEXT NOT NULL,
  "issue_type" "CashIssueType" NOT NULL DEFAULT 'PETTY_CASH_FLOAT',
  "issued_to_user_id" TEXT,
  "issued_to_name" TEXT NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "payment_mode" TEXT NOT NULL DEFAULT 'CASH',
  "reference_no" TEXT,
  "purpose" TEXT NOT NULL,
  "status" "CashIssueStatus" NOT NULL DEFAULT 'ISSUED',
  "settled_amount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "returned_cash_amount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "remarks" TEXT,
  "ledger_txn_id" TEXT,
  "petty_cash_txn_id" TEXT,
  "journal_voucher_id" TEXT,
  "issued_by_id" TEXT NOT NULL,
  "issued_by_name" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_cash_issues_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "college_cash_issues_issue_voucher_no_key"
  ON "college_cash_issues"("issue_voucher_no");

CREATE INDEX IF NOT EXISTS "college_cash_issues_target_college_id_issue_date_idx"
  ON "college_cash_issues"("target_college_id", "issue_date");

CREATE INDEX IF NOT EXISTS "college_cash_issues_source_account_id_idx"
  ON "college_cash_issues"("source_account_id");

DO $$ BEGIN
  ALTER TABLE "college_cash_issues"
    ADD CONSTRAINT "college_cash_issues_source_account_id_fkey"
    FOREIGN KEY ("source_account_id") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "college_cash_issues"
    ADD CONSTRAINT "college_cash_issues_target_college_id_fkey"
    FOREIGN KEY ("target_college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Auto-provision a Main Cash Book for every active college missing a non-HQ Cash Book
INSERT INTO "AccountBook" (
  "id", "collegeId", "name", "bookType", "isTrustHq", "openingBalance", "isDefault", "isActive", "is_default_fee_account", "createdAt", "updatedAt"
)
SELECT
  'ab_cash_' || substr(md5(c."id" || '_main_cash'), 1, 16),
  c."id",
  'Main Cash Book',
  'CASH'::"AccountBookType",
  false,
  0,
  true,
  true,
  true,
  NOW(),
  NOW()
FROM "College" c
WHERE c."isActive" = true
  AND NOT EXISTS (
    SELECT 1 FROM "AccountBook" ab
    WHERE ab."collegeId" = c."id" AND ab."bookType" = 'CASH' AND ab."isTrustHq" = false AND ab."isActive" = true
  )
ON CONFLICT ("collegeId", "name") DO NOTHING;

-- Auto-provision AMKA EduLink HQ / Central Trust Main Cash Book anchored to first active college
INSERT INTO "AccountBook" (
  "id", "collegeId", "name", "bookType", "isTrustHq", "openingBalance", "isDefault", "isActive", "is_default_fee_account", "createdAt", "updatedAt"
)
SELECT
  'ab_hq_main_cash',
  c."id",
  'HQ Main Cash Book (Trust)',
  'CASH'::"AccountBookType",
  true,
  0,
  false,
  true,
  false,
  NOW(),
  NOW()
FROM (SELECT "id" FROM "College" WHERE "isActive" = true ORDER BY "createdAt" ASC LIMIT 1) c
WHERE NOT EXISTS (
  SELECT 1 FROM "AccountBook" ab WHERE ab."isTrustHq" = true AND ab."bookType" = 'CASH' AND ab."isActive" = true
)
ON CONFLICT ("collegeId", "name") DO NOTHING;

-- Auto-provision a Petty Cash Wallet for every active college missing one
INSERT INTO "petty_cash_wallets" (
  "id", "collegeId", "name", "openingFloat", "currentBalance", "billMandatoryAbove", "isActive", "createdAt", "updatedAt"
)
SELECT
  'pcw_' || substr(md5(c."id" || '_petty'), 1, 16),
  c."id",
  c."name" || ' — Petty Cash',
  0,
  0,
  500,
  true,
  NOW(),
  NOW()
FROM "College" c
WHERE c."isActive" = true
  AND NOT EXISTS (
    SELECT 1 FROM "petty_cash_wallets" w
    WHERE w."collegeId" = c."id" AND w."isActive" = true
  );

-- Auto-provision AMKA EduLink HQ Office Petty Cash Wallet if missing
INSERT INTO "petty_cash_wallets" (
  "id", "collegeId", "name", "openingFloat", "currentBalance", "billMandatoryAbove", "isActive", "createdAt", "updatedAt"
)
SELECT
  'pcw_hq_office',
  NULL,
  'AMKA EduLink HQ — Office Petty Cash',
  0,
  0,
  500,
  true,
  NOW(),
  NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "petty_cash_wallets" w WHERE w."collegeId" IS NULL AND w."isActive" = true
);
