-- Idempotent migration for Agent Fixed-Rate Accounts, MoU Agreements,
-- Agent-to-AMKA Payments, and Student Admission Deal Pricing (2026)

ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "agent_quoted_student_fee" DECIMAL(12,2);
ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "amka_fixed_net_rate" DECIMAL(12,2);
ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "agent_fee_package_notes" TEXT;

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "agent_quoted_student_fee" DECIMAL(12,2);
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "amka_fixed_net_rate" DECIMAL(12,2);
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "agent_fee_package_notes" TEXT;

CREATE TABLE IF NOT EXISTS "agent_course_fixed_rates" (
  "id" TEXT NOT NULL,
  "agent_id" TEXT,
  "academic_session_id" TEXT,
  "department" TEXT,
  "master_course_id" TEXT NOT NULL,
  "year1_fixed_rate_inr" DECIMAL(12,2) NOT NULL,
  "subsequent_year_rate_inr" DECIMAL(12,2),
  "total_package_rate_inr" DECIMAL(12,2),
  "remarks" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_course_fixed_rates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "agent_course_fixed_rates_agent_id_master_course_id_academic_session_id_idx"
  ON "agent_course_fixed_rates"("agent_id", "master_course_id", "academic_session_id");
CREATE INDEX IF NOT EXISTS "agent_course_fixed_rates_master_course_id_is_active_idx"
  ON "agent_course_fixed_rates"("master_course_id", "is_active");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_agent_id_fkey') THEN
    ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_agent_id_fkey"
      FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_academic_session_id_fkey') THEN
    ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_academic_session_id_fkey"
      FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_master_course_id_fkey') THEN
    ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_master_course_id_fkey"
      FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "agent_mou_agreements" (
  "id" TEXT NOT NULL,
  "mou_number" TEXT NOT NULL,
  "agent_id" TEXT NOT NULL,
  "academic_session_id" TEXT,
  "effective_from" DATE,
  "valid_until" DATE,
  "fee_inclusions_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "terms_and_conditions" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "signed_copy_url" TEXT,
  "signed_at" TIMESTAMP(3),
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_mou_agreements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_mou_agreements_mou_number_key" ON "agent_mou_agreements"("mou_number");
CREATE INDEX IF NOT EXISTS "agent_mou_agreements_agent_id_academic_session_id_idx" ON "agent_mou_agreements"("agent_id", "academic_session_id");
CREATE INDEX IF NOT EXISTS "agent_mou_agreements_status_idx" ON "agent_mou_agreements"("status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_mou_agreements_agent_id_fkey') THEN
    ALTER TABLE "agent_mou_agreements" ADD CONSTRAINT "agent_mou_agreements_agent_id_fkey"
      FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_mou_agreements_academic_session_id_fkey') THEN
    ALTER TABLE "agent_mou_agreements" ADD CONSTRAINT "agent_mou_agreements_academic_session_id_fkey"
      FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "agent_amka_payments" (
  "id" TEXT NOT NULL,
  "voucher_no" TEXT NOT NULL,
  "agent_id" TEXT NOT NULL,
  "student_id" TEXT,
  "college_id" TEXT,
  "master_course_id" TEXT,
  "payment_date" DATE NOT NULL,
  "amount_inr" DECIMAL(12,2) NOT NULL,
  "payment_mode" TEXT NOT NULL,
  "reference_utr" TEXT,
  "deposit_account_id" TEXT NOT NULL,
  "journal_voucher_id" TEXT,
  "remarks" TEXT,
  "status" TEXT NOT NULL DEFAULT 'POSTED',
  "recorded_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_amka_payments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_amka_payments_voucher_no_key" ON "agent_amka_payments"("voucher_no");
CREATE INDEX IF NOT EXISTS "agent_amka_payments_agent_id_payment_date_idx" ON "agent_amka_payments"("agent_id", "payment_date");
CREATE INDEX IF NOT EXISTS "agent_amka_payments_student_id_idx" ON "agent_amka_payments"("student_id");
CREATE INDEX IF NOT EXISTS "agent_amka_payments_status_idx" ON "agent_amka_payments"("status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_agent_id_fkey') THEN
    ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_agent_id_fkey"
      FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_student_id_fkey') THEN
    ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_college_id_fkey') THEN
    ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_master_course_id_fkey') THEN
    ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_master_course_id_fkey"
      FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_deposit_account_id_fkey') THEN
    ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_deposit_account_id_fkey"
      FOREIGN KEY ("deposit_account_id") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_journal_voucher_id_fkey') THEN
    ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_journal_voucher_id_fkey"
      FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
