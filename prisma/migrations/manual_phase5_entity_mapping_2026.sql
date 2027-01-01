-- Idempotent Phase 5 Entity Mapping Migration (2026)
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
CREATE INDEX IF NOT EXISTS "accounting_entity_mappings_org_idx" ON "accounting_entity_mappings" ("organization_id");
