-- Idempotent migration for College Subscriptions, Plans, White-Label Branding & Rent Invoices (2026)

CREATE TABLE IF NOT EXISTS "erp_subscription_plans" (
  "id" TEXT NOT NULL,
  "plan_name" TEXT NOT NULL,
  "billing_cycle" TEXT NOT NULL DEFAULT 'YEARLY',
  "price_inr" DECIMAL(12,2) NOT NULL,
  "max_students" INTEGER,
  "max_staff" INTEGER,
  "enabled_modules_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "erp_subscription_plans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "erp_subscription_plans_plan_name_key" ON "erp_subscription_plans"("plan_name");
CREATE INDEX IF NOT EXISTS "erp_subscription_plans_is_active_idx" ON "erp_subscription_plans"("is_active");

CREATE TABLE IF NOT EXISTS "college_subscriptions" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "plan_id" TEXT,
  "is_rented_client" BOOLEAN NOT NULL DEFAULT true,
  "subscription_status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "billing_cycle" TEXT NOT NULL DEFAULT 'YEARLY',
  "rent_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "start_date" DATE NOT NULL DEFAULT CURRENT_DATE,
  "expiry_date" DATE,
  "max_students" INTEGER,
  "max_staff" INTEGER,
  "enabled_modules_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "custom_brand_name" TEXT,
  "custom_logo_url" TEXT,
  "custom_header_subtitle" TEXT,
  "custom_address" TEXT,
  "custom_phone" TEXT,
  "custom_email" TEXT,
  "suspension_reason" TEXT,
  "notes" TEXT,
  "updated_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "college_subscriptions_college_id_key" ON "college_subscriptions"("college_id");
CREATE INDEX IF NOT EXISTS "college_subscriptions_subscription_status_idx" ON "college_subscriptions"("subscription_status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscriptions_college_id_fkey') THEN
    ALTER TABLE "college_subscriptions" ADD CONSTRAINT "college_subscriptions_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscriptions_plan_id_fkey') THEN
    ALTER TABLE "college_subscriptions" ADD CONSTRAINT "college_subscriptions_plan_id_fkey"
      FOREIGN KEY ("plan_id") REFERENCES "erp_subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "college_subscription_invoices" (
  "id" TEXT NOT NULL,
  "invoice_no" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "subscription_id" TEXT NOT NULL,
  "billing_period_label" TEXT NOT NULL,
  "invoice_date" DATE NOT NULL,
  "due_date" DATE,
  "base_amount_inr" DECIMAL(12,2) NOT NULL,
  "gst_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "total_amount_inr" DECIMAL(12,2) NOT NULL,
  "paid_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "payment_status" TEXT NOT NULL DEFAULT 'UNPAID',
  "payment_mode" TEXT,
  "reference_utr" TEXT,
  "deposit_account_id" TEXT,
  "journal_voucher_id" TEXT,
  "paid_at" TIMESTAMP(3),
  "remarks" TEXT,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_subscription_invoices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "college_subscription_invoices_invoice_no_key" ON "college_subscription_invoices"("invoice_no");
CREATE INDEX IF NOT EXISTS "college_subscription_invoices_college_id_invoice_date_idx" ON "college_subscription_invoices"("college_id", "invoice_date");
CREATE INDEX IF NOT EXISTS "college_subscription_invoices_payment_status_idx" ON "college_subscription_invoices"("payment_status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_college_id_fkey') THEN
    ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_subscription_id_fkey') THEN
    ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_subscription_id_fkey"
      FOREIGN KEY ("subscription_id") REFERENCES "college_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_deposit_account_id_fkey') THEN
    ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_deposit_account_id_fkey"
      FOREIGN KEY ("deposit_account_id") REFERENCES "AccountBook"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_journal_voucher_id_fkey') THEN
    ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_journal_voucher_id_fkey"
      FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
