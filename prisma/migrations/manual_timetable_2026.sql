-- Idempotent Migration: 2026 Standard College-Wise Academic Timetable Management System
-- Safe to run multiple times. Preserves ALL existing subjects & timetable rows intact.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RoomType') THEN
    CREATE TYPE "RoomType" AS ENUM ('CLASSROOM', 'LAB', 'SEMINAR_HALL', 'CLINICAL_WARD', 'LIBRARY');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubjectType') THEN
    CREATE TYPE "SubjectType" AS ENUM ('THEORY', 'PRACTICAL', 'CLINICAL', 'BOTH');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TimetableClassType') THEN
    CREATE TYPE "TimetableClassType" AS ENUM ('THEORY', 'PRACTICAL_LAB', 'CLINICAL_POSTING', 'TUTORIAL_SEMINAR', 'LIBRARY_SELF_STUDY');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TimetableSlotStatus') THEN
    CREATE TYPE "TimetableSlotStatus" AS ENUM ('ACTIVE', 'CANCELLED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "college_rooms" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "room_code" TEXT NOT NULL,
  "room_name" TEXT NOT NULL,
  "room_type" "RoomType" NOT NULL DEFAULT 'CLASSROOM',
  "capacity" INTEGER NOT NULL DEFAULT 60,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_rooms_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "college_rooms_college_id_room_code_key"
  ON "college_rooms"("college_id", "room_code");
CREATE INDEX IF NOT EXISTS "college_rooms_college_id_is_active_idx"
  ON "college_rooms"("college_id", "is_active");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_rooms_college_id_fkey') THEN
    ALTER TABLE "college_rooms"
      ADD CONSTRAINT "college_rooms_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "college_period_templates" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "slot_order" INTEGER NOT NULL,
  "label" TEXT NOT NULL,
  "start_time" TEXT NOT NULL,
  "end_time" TEXT NOT NULL,
  "is_break" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_period_templates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "college_period_templates_college_id_slot_order_key"
  ON "college_period_templates"("college_id", "slot_order");
CREATE INDEX IF NOT EXISTS "college_period_templates_college_id_idx"
  ON "college_period_templates"("college_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_period_templates_college_id_fkey') THEN
    ALTER TABLE "college_period_templates"
      ADD CONSTRAINT "college_period_templates_college_id_fkey"
      FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Extend Subject table safely (additive columns)
ALTER TABLE "Subject"
  ADD COLUMN IF NOT EXISTS "master_course_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "subject_type" "SubjectType" NOT NULL DEFAULT 'THEORY',
  ADD COLUMN IF NOT EXISTS "weekly_hours_target" INTEGER NOT NULL DEFAULT 4;

CREATE INDEX IF NOT EXISTS "Subject_courseId_academic_year_idx"
  ON "Subject"("courseId", "academic_year");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Subject_master_course_id_fkey') THEN
    ALTER TABLE "Subject"
      ADD CONSTRAINT "Subject_master_course_id_fkey"
      FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill academic_year from existing semester column cleanly
UPDATE "Subject"
SET "academic_year" = GREATEST(1, LEAST(5, CEIL("semester"::numeric / 2.0)::int))
WHERE "academic_year" = 1 AND "semester" > 2;

-- Extend TimetableSlot table safely (additive columns)
ALTER TABLE "TimetableSlot"
  ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "batch_section" TEXT NOT NULL DEFAULT 'ALL',
  ADD COLUMN IF NOT EXISTS "room_id" TEXT,
  ADD COLUMN IF NOT EXISTS "custom_location" TEXT,
  ADD COLUMN IF NOT EXISTS "class_type" "TimetableClassType" NOT NULL DEFAULT 'THEORY',
  ADD COLUMN IF NOT EXISTS "effective_from" DATE,
  ADD COLUMN IF NOT EXISTS "status" "TimetableSlotStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "created_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "TimetableSlot_collegeId_academic_session_id_dayOfWeek_idx"
  ON "TimetableSlot"("collegeId", "academic_session_id", "dayOfWeek");
CREATE INDEX IF NOT EXISTS "TimetableSlot_room_id_dayOfWeek_idx"
  ON "TimetableSlot"("room_id", "dayOfWeek");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TimetableSlot_academic_session_id_fkey') THEN
    ALTER TABLE "TimetableSlot"
      ADD CONSTRAINT "TimetableSlot_academic_session_id_fkey"
      FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TimetableSlot_room_id_fkey') THEN
    ALTER TABLE "TimetableSlot"
      ADD CONSTRAINT "TimetableSlot_room_id_fkey"
      FOREIGN KEY ("room_id") REFERENCES "college_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "timetable_substitutions" (
  "id" TEXT NOT NULL,
  "slot_id" TEXT NOT NULL,
  "substitution_date" DATE NOT NULL,
  "original_faculty_id" TEXT,
  "substitute_faculty_id" TEXT NOT NULL,
  "reason" TEXT,
  "assigned_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "timetable_substitutions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "timetable_substitutions_slot_id_substitution_date_key"
  ON "timetable_substitutions"("slot_id", "substitution_date");
CREATE INDEX IF NOT EXISTS "timetable_substitutions_substitution_date_idx"
  ON "timetable_substitutions"("substitution_date");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'timetable_substitutions_slot_id_fkey') THEN
    ALTER TABLE "timetable_substitutions"
      ADD CONSTRAINT "timetable_substitutions_slot_id_fkey"
      FOREIGN KEY ("slot_id") REFERENCES "TimetableSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'timetable_substitutions_original_faculty_id_fkey') THEN
    ALTER TABLE "timetable_substitutions"
      ADD CONSTRAINT "timetable_substitutions_original_faculty_id_fkey"
      FOREIGN KEY ("original_faculty_id") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'timetable_substitutions_substitute_faculty_id_fkey') THEN
    ALTER TABLE "timetable_substitutions"
      ADD CONSTRAINT "timetable_substitutions_substitute_faculty_id_fkey"
      FOREIGN KEY ("substitute_faculty_id") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
