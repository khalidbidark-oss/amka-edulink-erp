-- Safe, idempotent migration: Library Academic Mapping (College + Session + Course + Course Year)
-- Zero data loss: adds columns with safe defaults and backfills current session & unit_price.

DO $$ BEGIN
  ALTER TYPE "LibraryBookCategory" ADD VALUE IF NOT EXISTS 'MAGAZINE';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE "BookCopyStatus" ADD VALUE IF NOT EXISTS 'WEEDED_OUT';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "LibraryBook"
  ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'English',
  ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;

DO $$ BEGIN
  ALTER TABLE "LibraryBook"
    ADD CONSTRAINT "LibraryBook_academic_session_id_fkey"
    FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "LibraryBook_collegeId_course_id_academic_year_idx"
  ON "LibraryBook"("collegeId", "course_id", "academic_year");

-- Backfill academic_session_id on existing books with the current active session if available
UPDATE "LibraryBook" lb
SET "academic_session_id" = (
  SELECT s."id" FROM "AcademicSession" s
  WHERE s."isActive" = true AND (s."collegeId" = lb."collegeId" OR s."collegeId" IS NULL)
  ORDER BY s."isCurrent" DESC, s."label" DESC
  LIMIT 1
)
WHERE lb."academic_session_id" IS NULL;

ALTER TABLE "BookCopy"
  ADD COLUMN IF NOT EXISTS "unit_price" DECIMAL(10, 2) NOT NULL DEFAULT 0;

UPDATE "BookCopy" bc
SET "unit_price" = lb."unit_price"
FROM "LibraryBook" lb
WHERE lb."id" = bc."bookId" AND bc."unit_price" = 0 AND lb."unit_price" > 0;

ALTER TABLE "library_settings"
  ADD COLUMN IF NOT EXISTS "accession_prefix" TEXT,
  ADD COLUMN IF NOT EXISTS "max_renewals" INTEGER NOT NULL DEFAULT 2;
