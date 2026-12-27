import { db } from "@/lib/db";

const SCHEMA_STATEMENTS: string[] = [
  `ALTER TABLE "AgentProfile"
    ADD COLUMN IF NOT EXISTS "whatsapp_phone" TEXT,
    ADD COLUMN IF NOT EXISTS "address" TEXT,
    ADD COLUMN IF NOT EXISTS "college_scope_mode" TEXT NOT NULL DEFAULT 'ALL_COLLEGES',
    ADD COLUMN IF NOT EXISTS "allowed_college_ids" JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS "pan_number" TEXT,
    ADD COLUMN IF NOT EXISTS "bank_name" TEXT,
    ADD COLUMN IF NOT EXISTS "account_holder_name" TEXT,
    ADD COLUMN IF NOT EXISTS "bank_account_no" TEXT,
    ADD COLUMN IF NOT EXISTS "ifsc_code" TEXT,
    ADD COLUMN IF NOT EXISTS "upi_id" TEXT,
    ADD COLUMN IF NOT EXISTS "tds_applicable" BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS "tds_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "referral_slug" TEXT,
    ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS "notes" TEXT;`,
  `UPDATE "AgentProfile" SET "referral_slug" = "agentCode" WHERE "referral_slug" IS NULL OR btrim("referral_slug") = '';`,
  `UPDATE "AgentProfile" SET "status" = 'INACTIVE' WHERE "isActive" = FALSE AND "status" = 'ACTIVE';`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "AgentProfile_referral_slug_key" ON "AgentProfile" ("referral_slug");`,
  `CREATE INDEX IF NOT EXISTS "AgentProfile_status_idx" ON "AgentProfile" ("status");`,
  `ALTER TABLE "CommissionRule" ALTER COLUMN "collegeId" DROP NOT NULL;`,
  `ALTER TABLE "CommissionRule"
    ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT,
    ADD COLUMN IF NOT EXISTS "unlock_trigger" TEXT NOT NULL DEFAULT 'ON_ADMISSION_CONFIRMED',
    ADD COLUMN IF NOT EXISTS "min_fee_threshold_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "priority_order" INTEGER NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS "created_by" TEXT;`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommissionRule_academic_session_id_fkey') THEN
      ALTER TABLE "CommissionRule"
        ADD CONSTRAINT "CommissionRule_academic_session_id_fkey"
        FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE INDEX IF NOT EXISTS "CommissionRule_academic_session_id_idx" ON "CommissionRule" ("academic_session_id");`,
  `CREATE INDEX IF NOT EXISTS "CommissionRule_priority_order_idx" ON "CommissionRule" ("priority_order");`,
  `CREATE TABLE IF NOT EXISTS "agent_commissions" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "college_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "academic_session_id" TEXT,
    "rule_id" TEXT,
    "gross_commission_inr" DECIMAL(12,2) NOT NULL,
    "tds_deducted_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net_payable_inr" DECIMAL(12,2) NOT NULL,
    "paid_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "balance_payable_inr" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LOCKED_WAITING_FEE',
    "unlock_trigger" TEXT NOT NULL DEFAULT 'ON_ADMISSION_CONFIRMED',
    "min_fee_threshold_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "unlocked_at" TIMESTAMPTZ,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_commissions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agent_commissions_agent_id_student_id_key" UNIQUE ("agent_id", "student_id")
  );`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_commissions_agent_id_fkey') THEN
      ALTER TABLE "agent_commissions" ADD CONSTRAINT "agent_commissions_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_commissions_student_id_fkey') THEN
      ALTER TABLE "agent_commissions" ADD CONSTRAINT "agent_commissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_commissions_college_id_fkey') THEN
      ALTER TABLE "agent_commissions" ADD CONSTRAINT "agent_commissions_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_commissions_course_id_fkey') THEN
      ALTER TABLE "agent_commissions" ADD CONSTRAINT "agent_commissions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_commissions_academic_session_id_fkey') THEN
      ALTER TABLE "agent_commissions" ADD CONSTRAINT "agent_commissions_academic_session_id_fkey" FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_commissions_rule_id_fkey') THEN
      ALTER TABLE "agent_commissions" ADD CONSTRAINT "agent_commissions_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "CommissionRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE INDEX IF NOT EXISTS "agent_commissions_agent_id_idx" ON "agent_commissions" ("agent_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_commissions_student_id_idx" ON "agent_commissions" ("student_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_commissions_college_id_idx" ON "agent_commissions" ("college_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_commissions_course_id_idx" ON "agent_commissions" ("course_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_commissions_academic_session_id_idx" ON "agent_commissions" ("academic_session_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_commissions_status_idx" ON "agent_commissions" ("status");`,
  `CREATE TABLE IF NOT EXISTS "agent_payouts" (
    "id" TEXT NOT NULL,
    "payout_voucher_no" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "college_id" TEXT,
    "payout_date" DATE NOT NULL,
    "source_account_id" TEXT NOT NULL,
    "payment_mode" TEXT NOT NULL,
    "reference_utr" TEXT,
    "gross_amount" DECIMAL(12,2) NOT NULL,
    "tds_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net_paid_amount" DECIMAL(12,2) NOT NULL,
    "commission_ids_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "journal_voucher_id" TEXT,
    "ledger_transaction_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "reversed_at" TIMESTAMPTZ,
    "reversed_by" TEXT,
    "reversal_reason" TEXT,
    "remarks" TEXT,
    "paid_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_payouts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agent_payouts_payout_voucher_no_key" UNIQUE ("payout_voucher_no")
  );`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_payouts_agent_id_fkey') THEN
      ALTER TABLE "agent_payouts" ADD CONSTRAINT "agent_payouts_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_payouts_college_id_fkey') THEN
      ALTER TABLE "agent_payouts" ADD CONSTRAINT "agent_payouts_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_payouts_source_account_id_fkey') THEN
      ALTER TABLE "agent_payouts" ADD CONSTRAINT "agent_payouts_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_payouts_journal_voucher_id_fkey') THEN
      ALTER TABLE "agent_payouts" ADD CONSTRAINT "agent_payouts_journal_voucher_id_fkey" FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE INDEX IF NOT EXISTS "agent_payouts_agent_id_idx" ON "agent_payouts" ("agent_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_payouts_college_id_idx" ON "agent_payouts" ("college_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_payouts_source_account_id_idx" ON "agent_payouts" ("source_account_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_payouts_payout_date_idx" ON "agent_payouts" ("payout_date");`,
  `CREATE INDEX IF NOT EXISTS "agent_payouts_status_idx" ON "agent_payouts" ("status");`,
  `ALTER TABLE "agent_commissions" ENABLE ROW LEVEL SECURITY;`,
  `ALTER TABLE "agent_payouts" ENABLE ROW LEVEL SECURITY;`,
];

const globalKey = "__amkaAgents2026SchemaPromise";
type GlobalWithSchema = typeof globalThis & {
  [globalKey]?: Promise<void> | null;
};

/**
 * Fast read-only probe first so cold serverless instances skip ALL DDL locks
 * once the schema is already in place. Runs idempotent additive migration only
 * if tables/columns are missing.
 */
export async function ensureAgents2026Schema(): Promise<void> {
  const g = globalThis as GlobalWithSchema;
  if (!g[globalKey]) {
    g[globalKey] = (async () => {
      try {
        const probe = await db.$queryRawUnsafe<Array<{ ok: boolean }>>(`
          SELECT (
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'AgentProfile' AND column_name = 'referral_slug')
            AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'CommissionRule' AND column_name = 'unlock_trigger')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'agent_commissions')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'agent_payouts')
          ) AS ok
        `);
        if (probe[0]?.ok === true) {
          return;
        }
      } catch {
        // fall through to DDL migration if probe fails
      }

      for (const stmt of SCHEMA_STATEMENTS) {
        await db.$executeRawUnsafe(stmt);
      }
    })().catch((err) => {
      g[globalKey] = null;
      console.error("[Agents2026SchemaBootstrap] Failed:", err);
      throw err;
    });
  }
  await g[globalKey];
}
