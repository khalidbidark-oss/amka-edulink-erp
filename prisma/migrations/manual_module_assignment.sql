-- Idempotent Migration: Per-User Assigned Modules, Work Title, Multi-College & Login Dropdown Visibility
-- Safe to run multiple times. Preserves all existing users & passwords intact.

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "work_title" TEXT,
  ADD COLUMN IF NOT EXISTS "assigned_modules" JSONB,
  ADD COLUMN IF NOT EXISTS "module_actions" JSONB,
  ADD COLUMN IF NOT EXISTS "show_in_login_dropdown" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "assigned_college_ids" JSONB;

-- Safe backfill for existing non-Super Admin users based on their current role
UPDATE "User"
SET "assigned_modules" = CASE "role"::text
  WHEN 'COLLEGE_ADMIN' THEN '["dashboard","universities","colleges","sessions","courses","approvals","leads","admissions","students","student_promote","faculty","agents","fee_structure","fee_collection","day_book","accounts","payroll","attendance","id_cards","timetable","lms","exams","library","hostel_transport","whatsapp","reports","gallery"]'::jsonb
  WHEN 'ADMISSION_STAFF' THEN '["dashboard","colleges","sessions","courses","approvals","leads","admissions","students","faculty","agents","fee_structure","day_book","id_cards","whatsapp","reports","gallery"]'::jsonb
  WHEN 'ACCOUNTANT' THEN '["dashboard","colleges","sessions","courses","admissions","students","faculty","agents","fee_structure","fee_collection","day_book","accounts","payroll","hostel_transport","whatsapp","reports"]'::jsonb
  WHEN 'AGENT' THEN '["dashboard","courses","leads","admissions","students","agents"]'::jsonb
  WHEN 'TEACHER_STAFF' THEN '["dashboard","courses","students","faculty","payroll","attendance","id_cards","timetable","lms","exams","library","gallery"]'::jsonb
  WHEN 'LIBRARIAN' THEN '["dashboard","faculty","payroll","library","reports","gallery"]'::jsonb
  WHEN 'HOSTEL_TRANSPORT_MANAGER' THEN '["dashboard","students","faculty","payroll","hostel_transport","gallery"]'::jsonb
  WHEN 'STUDENT' THEN '["dashboard","courses","admissions","students","fee_collection","attendance","id_cards","timetable","lms","exams","library","hostel_transport"]'::jsonb
  ELSE '["dashboard"]'::jsonb
END
WHERE "role"::text <> 'SUPER_ADMIN' AND "assigned_modules" IS NULL;

-- Backfill assigned_college_ids from existing collegeId FK where not yet set
UPDATE "User"
SET "assigned_college_ids" = jsonb_build_array("collegeId")
WHERE "collegeId" IS NOT NULL AND "assigned_college_ids" IS NULL;

-- Backfill global marker for SUPER_ADMIN and AGENT accounts without collegeId
UPDATE "User"
SET "assigned_college_ids" = '["ALL"]'::jsonb
WHERE "collegeId" IS NULL AND "assigned_college_ids" IS NULL AND "role"::text IN ('SUPER_ADMIN','AGENT');
