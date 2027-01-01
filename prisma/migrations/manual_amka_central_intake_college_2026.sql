-- Idempotent migration: Add is_central_intake to College for AMKA EduLink Central Intake HQ
ALTER TABLE "College" ADD COLUMN IF NOT EXISTS "is_central_intake" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "College_is_central_intake_idx" ON "College" ("is_central_intake");
