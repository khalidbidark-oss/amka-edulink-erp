-- Safe, idempotent migration: 2026 Smart QR ID Card Generation & Verification System
-- Extends existing IdCard table additively (zero data loss) and adds id_card_templates.

DO $$ BEGIN
  CREATE TYPE "IdCardStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED', 'LOST');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "IdCardIssueType" AS ENUM ('NEW', 'REISSUE_LOST', 'REISSUE_DAMAGED', 'RENEWAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "IdCardOrientation" AS ENUM ('PORTRAIT', 'LANDSCAPE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "IdCard"
  ADD COLUMN IF NOT EXISTS "issue_type" "IdCardIssueType" NOT NULL DEFAULT 'NEW',
  ADD COLUMN IF NOT EXISTS "valid_from" DATE,
  ADD COLUMN IF NOT EXISTS "status" "IdCardStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "printed_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "last_printed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "issued_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "revoked_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "IdCard_status_idx" ON "IdCard"("status");

CREATE TABLE IF NOT EXISTS "id_card_templates" (
  "id" TEXT NOT NULL,
  "college_id" TEXT,
  "card_for" "IdCardHolderType" NOT NULL,
  "orientation" "IdCardOrientation" NOT NULL DEFAULT 'LANDSCAPE',
  "accent_color" TEXT NOT NULL DEFAULT '#1e3a8a',
  "show_blood_group" BOOLEAN NOT NULL DEFAULT true,
  "show_emergency_phone" BOOLEAN NOT NULL DEFAULT true,
  "show_hostel_bus_badge" BOOLEAN NOT NULL DEFAULT true,
  "back_side_instructions" TEXT,
  "principal_signature_data" TEXT,
  "validity_label" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "id_card_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_card_templates_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "id_card_templates_college_id_card_for_key"
  ON "id_card_templates"("college_id", "card_for")
  WHERE "college_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "id_card_templates_global_card_for_key"
  ON "id_card_templates"("card_for")
  WHERE "college_id" IS NULL;
