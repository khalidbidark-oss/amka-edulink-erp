-- Safe, idempotent migration: 2026 Library Management & LMS/Assignments Upgrade
-- Zero data loss: extends existing LibraryBook, BookCopy, BookIssue, StudyMaterial,
-- Assignment, AssignmentSubmission tables and creates library_settings & lms_announcements.

DO $$ BEGIN
  CREATE TYPE "LibraryBookCategory" AS ENUM ('TEXTBOOK', 'REFERENCE', 'JOURNAL', 'E_BOOK', 'PROJECT_THESIS');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LibraryFineStatus" AS ENUM ('NONE', 'PENDING', 'PAID', 'WAIVED_BY_SUPER_ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LmsMaterialType" AS ENUM ('PDF_NOTES', 'PPT_SLIDES', 'VIDEO_LINK', 'QUESTION_BANK', 'CLINICAL_MANUAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LmsSubmissionStatus" AS ENUM ('SUBMITTED', 'GRADED', 'RESUBMIT_REQUESTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NoticePriority" AS ENUM ('NORMAL', 'IMPORTANT', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LibraryBook
ALTER TABLE "LibraryBook"
  ADD COLUMN IF NOT EXISTS "course_id" TEXT,
  ADD COLUMN IF NOT EXISTS "subject_id" TEXT,
  ADD COLUMN IF NOT EXISTS "publication_year" INTEGER,
  ADD COLUMN IF NOT EXISTS "category" "LibraryBookCategory" NOT NULL DEFAULT 'TEXTBOOK',
  ADD COLUMN IF NOT EXISTS "rack_shelf_no" TEXT,
  ADD COLUMN IF NOT EXISTS "unit_price" DECIMAL(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true;

DO $$ BEGIN
  ALTER TABLE "LibraryBook" ADD CONSTRAINT "LibraryBook_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "LibraryBook" ADD CONSTRAINT "LibraryBook_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- BookCopy
ALTER TABLE "BookCopy"
  ADD COLUMN IF NOT EXISTS "accession_no" TEXT,
  ADD COLUMN IF NOT EXISTS "purchase_date" DATE,
  ADD COLUMN IF NOT EXISTS "bill_invoice_no" TEXT,
  ADD COLUMN IF NOT EXISTS "vendor_name" TEXT,
  ADD COLUMN IF NOT EXISTS "remarks" TEXT;

UPDATE "BookCopy" SET "accession_no" = "barcode" WHERE "accession_no" IS NULL;

-- BookIssue
ALTER TABLE "BookIssue"
  ADD COLUMN IF NOT EXISTS "book_id" TEXT,
  ADD COLUMN IF NOT EXISTS "renew_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "fine_per_day" DECIMAL(8, 2) NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "fine_status" "LibraryFineStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "posted_to_fee_ledger" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "issued_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "returned_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "remarks" TEXT;

UPDATE "BookIssue" bi SET "book_id" = bc."bookId" FROM "BookCopy" bc WHERE bc."id" = bi."copyId" AND bi."book_id" IS NULL;
UPDATE "BookIssue" SET "fine_status" = CASE WHEN "fineAmount" > 0 AND "finePaid" = true THEN 'PAID'::"LibraryFineStatus" WHEN "fineAmount" > 0 THEN 'PENDING'::"LibraryFineStatus" ELSE 'NONE'::"LibraryFineStatus" END WHERE "fine_status" = 'NONE';

-- library_settings
CREATE TABLE IF NOT EXISTS "library_settings" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "student_max_books" INTEGER NOT NULL DEFAULT 3,
  "student_loan_days" INTEGER NOT NULL DEFAULT 14,
  "faculty_max_books" INTEGER NOT NULL DEFAULT 6,
  "faculty_loan_days" INTEGER NOT NULL DEFAULT 30,
  "fine_per_day_inr" DECIMAL(8, 2) NOT NULL DEFAULT 5,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "library_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "library_settings_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "library_settings_college_id_key" ON "library_settings"("college_id");

-- StudyMaterial
ALTER TABLE "StudyMaterial"
  ADD COLUMN IF NOT EXISTS "course_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "material_type" "LmsMaterialType" NOT NULL DEFAULT 'PDF_NOTES',
  ADD COLUMN IF NOT EXISTS "faculty_id" TEXT,
  ADD COLUMN IF NOT EXISTS "is_published" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "view_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Assignment
ALTER TABLE "Assignment"
  ADD COLUMN IF NOT EXISTS "course_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "attachment_name" TEXT,
  ADD COLUMN IF NOT EXISTS "attachment_driver" TEXT,
  ADD COLUMN IF NOT EXISTS "attachment_key" TEXT,
  ADD COLUMN IF NOT EXISTS "allow_late_submission" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS "faculty_id" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AssignmentSubmission
ALTER TABLE "AssignmentSubmission"
  ADD COLUMN IF NOT EXISTS "is_late" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "status" "LmsSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED';

UPDATE "AssignmentSubmission" SET "status" = 'GRADED'::"LmsSubmissionStatus" WHERE "marksObtained" IS NOT NULL AND "status" = 'SUBMITTED';

-- lms_announcements
CREATE TABLE IF NOT EXISTS "lms_announcements" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "course_id" TEXT,
  "academic_year" INTEGER,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "priority" "NoticePriority" NOT NULL DEFAULT 'NORMAL',
  "attachment_url" TEXT,
  "created_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lms_announcements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lms_announcements_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "lms_announcements_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "lms_announcements_college_id_created_at_idx" ON "lms_announcements"("college_id", "created_at");
