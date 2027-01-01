-- Phase 3: Fee Channel Waterfall, PaymentStatus REVERSED & Receipt Status (Additive, Idempotent)

DO $$ BEGIN ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REVERSED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Receipt" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';

ALTER TABLE "course_year_fee_structures" ADD COLUMN IF NOT EXISTS "channel" TEXT NOT NULL DEFAULT 'COLLEGE_DIRECT';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE tablename = 'course_year_fee_structures'
      AND indexname = 'course_year_fee_structures_collegeId_courseId_sessionId_yearNu_key'
  ) THEN
    DROP INDEX "course_year_fee_structures_collegeId_courseId_sessionId_yearNu_key";
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "course_year_fee_structures_college_course_session_year_ch_key"
  ON "course_year_fee_structures" ("collegeId", "courseId", "sessionId", "yearNumber", "channel");
