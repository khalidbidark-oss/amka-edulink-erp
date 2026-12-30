-- Safe, Idempotent Migration: Central AMKA EduLink HQ Agent Submission & Two-Step College Assignment
-- Zero data loss: preserves all existing Lead, AgentProfile, Application, and Student rows.

ALTER TABLE "Lead" ALTER COLUMN "collegeId" DROP NOT NULL;

ALTER TABLE "Lead"
  ADD COLUMN IF NOT EXISTS "master_course_id" TEXT,
  ADD COLUMN IF NOT EXISTS "department" TEXT,
  ADD COLUMN IF NOT EXISTS "admission_year" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "session_id" TEXT,
  ADD COLUMN IF NOT EXISTS "college_assigned" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Lead"
SET "college_assigned" = true
WHERE "collegeId" IS NOT NULL
  AND ("approvalStatus" = 'APPROVED' OR "assignedCollegeId" IS NOT NULL);
