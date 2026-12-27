-- Idempotent Migration: 2026 Standard Multi-College Examination & Result Management System
-- Safe to run multiple times. Preserves ALL existing Exam, ExamSchedule, AdmitCard, ExamMark & ResultPublication rows.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamType') THEN
    CREATE TYPE "ExamType" AS ENUM ('INTERNAL_ASSESSMENT', 'MODEL_PRE_UNIVERSITY', 'PRACTICAL_CLINICAL', 'UNIVERSITY_ANNUAL', 'SUPPLEMENTARY');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamCycleStatus') THEN
    CREATE TYPE "ExamCycleStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'MARKS_ENTRY', 'PUBLISHED', 'LOCKED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HallTicketEligibility') THEN
    CREATE TYPE "HallTicketEligibility" AS ENUM ('ELIGIBLE', 'ATTENDANCE_SHORTAGE', 'FEE_HOLD', 'CONDONED_BY_SUPER_ADMIN');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubjectResultStatus') THEN
    CREATE TYPE "SubjectResultStatus" AS ENUM ('PASS', 'FAIL', 'ABSENT');
  END IF;
END $$;

ALTER TYPE "ExamResultStatus" ADD VALUE IF NOT EXISTS 'PASS_WITH_BACKLOGS';

ALTER TABLE "Exam"
  ADD COLUMN IF NOT EXISTS "exam_type" "ExamType" NOT NULL DEFAULT 'INTERNAL_ASSESSMENT',
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "start_date" DATE,
  ADD COLUMN IF NOT EXISTS "end_date" DATE,
  ADD COLUMN IF NOT EXISTS "min_attendance_theory_pct" DECIMAL(5,2) NOT NULL DEFAULT 75,
  ADD COLUMN IF NOT EXISTS "min_attendance_practical_pct" DECIMAL(5,2) NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS "require_fee_clearance" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "status" "ExamCycleStatus" NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS "published_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;

UPDATE "Exam"
SET "status" = CASE
  WHEN "isLocked" = true THEN 'LOCKED'::"ExamCycleStatus"
  WHEN "isPublished" = true THEN 'PUBLISHED'::"ExamCycleStatus"
  ELSE 'DRAFT'::"ExamCycleStatus"
END
WHERE "status" = 'DRAFT' AND ("isLocked" = true OR "isPublished" = true);

CREATE INDEX IF NOT EXISTS "Exam_collegeId_status_idx" ON "Exam"("collegeId", "status");

ALTER TABLE "ExamSchedule"
  ADD COLUMN IF NOT EXISTS "room_id" TEXT,
  ADD COLUMN IF NOT EXISTS "invigilator_faculty_id" TEXT,
  ADD COLUMN IF NOT EXISTS "theory_max_marks" DECIMAL(6,2) NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS "theory_pass_marks" DECIMAL(6,2) NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS "internal_max_marks" DECIMAL(6,2) NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS "internal_pass_marks" DECIMAL(6,2) NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "practical_max_marks" DECIMAL(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "practical_pass_marks" DECIMAL(6,2) NOT NULL DEFAULT 0;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExamSchedule_room_id_fkey') THEN
    ALTER TABLE "ExamSchedule"
      ADD CONSTRAINT "ExamSchedule_room_id_fkey"
      FOREIGN KEY ("room_id") REFERENCES "college_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExamSchedule_invigilator_faculty_id_fkey') THEN
    ALTER TABLE "ExamSchedule"
      ADD CONSTRAINT "ExamSchedule_invigilator_faculty_id_fkey"
      FOREIGN KEY ("invigilator_faculty_id") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "AdmitCard"
  ADD COLUMN IF NOT EXISTS "hall_ticket_no" TEXT,
  ADD COLUMN IF NOT EXISTS "theory_attendance_pct" DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS "practical_attendance_pct" DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS "fee_pending_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "eligibility_status" "HallTicketEligibility" NOT NULL DEFAULT 'ELIGIBLE',
  ADD COLUMN IF NOT EXISTS "condonation_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "approved_by_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "AdmitCard_hall_ticket_no_key" ON "AdmitCard"("hall_ticket_no");

ALTER TABLE "ExamMark"
  ADD COLUMN IF NOT EXISTS "theory_marks" DECIMAL(6,2),
  ADD COLUMN IF NOT EXISTS "internal_marks" DECIMAL(6,2),
  ADD COLUMN IF NOT EXISTS "practical_marks" DECIMAL(6,2),
  ADD COLUMN IF NOT EXISTS "percentage" DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS "result_status" "SubjectResultStatus" NOT NULL DEFAULT 'PASS',
  ADD COLUMN IF NOT EXISTS "remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_by_id" TEXT;

ALTER TABLE "ResultPublication"
  ADD COLUMN IF NOT EXISTS "overall_division" TEXT,
  ADD COLUMN IF NOT EXISTS "backlog_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "backlog_subjects_json" JSONB,
  ADD COLUMN IF NOT EXISTS "class_rank" INTEGER;
