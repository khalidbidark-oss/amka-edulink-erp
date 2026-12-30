-- Idempotent migration for 3-Ledger Financial Architecture,
-- Agent x College x Course Rate Locking, Ledger 1 & Ledger 3 (2026)

ALTER TABLE "agent_course_fixed_rates" ADD COLUMN IF NOT EXISTS "college_id" TEXT;
CREATE INDEX IF NOT EXISTS "agent_course_fixed_rates_agent_college_course_session_idx"
  ON "agent_course_fixed_rates"("agent_id", "college_id", "master_course_id", "academic_session_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_college_id_fkey') THEN
    ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "locked_amka_rate_inr" DECIMAL(12,2);
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "locked_college_rate_inr" DECIMAL(12,2);
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "rate_locked_at" TIMESTAMP(3);
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "rate_locked_by" TEXT;

-- Safe backfill of locked_amka_rate_inr from existing amka_fixed_net_rate
UPDATE "Student"
SET "locked_amka_rate_inr" = "amka_fixed_net_rate",
    "rate_locked_at" = COALESCE("rate_locked_at", "admittedAt")
WHERE "locked_amka_rate_inr" IS NULL AND "amka_fixed_net_rate" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "college_course_agreed_rates" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "master_course_id" TEXT NOT NULL,
  "academic_session_id" TEXT,
  "agreed_college_rate_inr" DECIMAL(12,2) NOT NULL,
  "subsequent_year_college_rate_inr" DECIMAL(12,2),
  "remarks" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_course_agreed_rates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "college_course_agreed_rates_college_course_session_idx"
  ON "college_course_agreed_rates"("college_id", "master_course_id", "academic_session_id");
CREATE INDEX IF NOT EXISTS "college_course_agreed_rates_is_active_idx"
  ON "college_course_agreed_rates"("is_active");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_course_agreed_rates_college_id_fkey') THEN
    ALTER TABLE "college_course_agreed_rates" ADD CONSTRAINT "college_course_agreed_rates_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_course_agreed_rates_master_course_id_fkey') THEN
    ALTER TABLE "college_course_agreed_rates" ADD CONSTRAINT "college_course_agreed_rates_master_course_id_fkey"
      FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_course_agreed_rates_academic_session_id_fkey') THEN
    ALTER TABLE "college_course_agreed_rates" ADD CONSTRAINT "college_course_agreed_rates_academic_session_id_fkey"
      FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "agent_student_collections" (
  "id" TEXT NOT NULL,
  "receipt_no" TEXT NOT NULL,
  "agent_id" TEXT NOT NULL,
  "student_id" TEXT,
  "lead_id" TEXT,
  "college_id" TEXT,
  "master_course_id" TEXT,
  "payment_date" DATE NOT NULL,
  "amount_inr" DECIMAL(12,2) NOT NULL,
  "payment_mode" TEXT NOT NULL,
  "reference_utr" TEXT,
  "remarks" TEXT,
  "status" TEXT NOT NULL DEFAULT 'POSTED',
  "recorded_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_student_collections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_student_collections_receipt_no_key" ON "agent_student_collections"("receipt_no");
CREATE INDEX IF NOT EXISTS "agent_student_collections_agent_id_payment_date_idx" ON "agent_student_collections"("agent_id", "payment_date");
CREATE INDEX IF NOT EXISTS "agent_student_collections_student_id_idx" ON "agent_student_collections"("student_id");
CREATE INDEX IF NOT EXISTS "agent_student_collections_lead_id_idx" ON "agent_student_collections"("lead_id");
CREATE INDEX IF NOT EXISTS "agent_student_collections_status_idx" ON "agent_student_collections"("status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_agent_id_fkey') THEN
    ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_agent_id_fkey"
      FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_student_id_fkey') THEN
    ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_lead_id_fkey') THEN
    ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_lead_id_fkey"
      FOREIGN KEY ("lead_id") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_college_id_fkey') THEN
    ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_master_course_id_fkey') THEN
    ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_master_course_id_fkey"
      FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "amka_college_payments" (
  "id" TEXT NOT NULL,
  "voucher_no" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "student_id" TEXT,
  "agent_id" TEXT,
  "master_course_id" TEXT,
  "payment_date" DATE NOT NULL,
  "amount_inr" DECIMAL(12,2) NOT NULL,
  "payment_mode" TEXT NOT NULL,
  "reference_utr" TEXT,
  "source_account_id" TEXT NOT NULL,
  "journal_voucher_id" TEXT,
  "remarks" TEXT,
  "status" TEXT NOT NULL DEFAULT 'POSTED',
  "recorded_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "amka_college_payments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "amka_college_payments_voucher_no_key" ON "amka_college_payments"("voucher_no");
CREATE INDEX IF NOT EXISTS "amka_college_payments_college_id_payment_date_idx" ON "amka_college_payments"("college_id", "payment_date");
CREATE INDEX IF NOT EXISTS "amka_college_payments_student_id_idx" ON "amka_college_payments"("student_id");
CREATE INDEX IF NOT EXISTS "amka_college_payments_agent_id_idx" ON "amka_college_payments"("agent_id");
CREATE INDEX IF NOT EXISTS "amka_college_payments_status_idx" ON "amka_college_payments"("status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_college_id_fkey') THEN
    ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_student_id_fkey') THEN
    ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_agent_id_fkey') THEN
    ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_agent_id_fkey"
      FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_master_course_id_fkey') THEN
    ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_master_course_id_fkey"
      FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_source_account_id_fkey') THEN
    ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_source_account_id_fkey"
      FOREIGN KEY ("source_account_id") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_journal_voucher_id_fkey') THEN
    ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_journal_voucher_id_fkey"
      FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
