-- Idempotent migration for Simplified 8-Clause Official MoU + Annexure C Payment Schedule (2026)

ALTER TABLE "agent_mou_agreements"
  ADD COLUMN IF NOT EXISTS "payment_schedule_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "final_settlement_deadline" DATE,
  ADD COLUMN IF NOT EXISTS "authorized_rep_name" TEXT,
  ADD COLUMN IF NOT EXISTS "authorized_rep_designation" TEXT;
