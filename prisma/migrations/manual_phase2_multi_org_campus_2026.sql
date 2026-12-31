-- Phase 2: Multi-Organization & Multi-Campus Schema (Additive, Zero Data Loss)

DO $$ BEGIN
  ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ORG_ADMIN';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "organizations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "slug" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "legal_name" TEXT,
  "logo_url" TEXT,
  "contact_email" TEXT,
  "contact_phone" TEXT,
  "address" TEXT,
  "city" TEXT,
  "state" TEXT,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "organizations_status_idx" ON "organizations"("status");

CREATE TABLE IF NOT EXISTS "organization_settings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT NOT NULL UNIQUE,
  "branding_json" JSONB,
  "default_timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "features_json" JSONB,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "organization_domains" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT NOT NULL,
  "domain" TEXT NOT NULL UNIQUE,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "is_verified" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_domains_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "organization_domains_organization_id_idx" ON "organization_domains"("organization_id");

CREATE TABLE IF NOT EXISTS "organization_subscriptions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT NOT NULL,
  "plan_name" TEXT NOT NULL,
  "billing_cycle" TEXT NOT NULL DEFAULT 'YEARLY',
  "price_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "max_colleges" INTEGER,
  "max_students" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "start_date" DATE,
  "expiry_date" DATE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_subscriptions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "organization_subscriptions_org_status_idx" ON "organization_subscriptions"("organization_id", "status");

CREATE TABLE IF NOT EXISTS "campuses" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT,
  "college_id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "address" TEXT,
  "city" TEXT,
  "phone" TEXT,
  "is_main_campus" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campuses_college_id_code_key" UNIQUE ("college_id", "code")
);
CREATE INDEX IF NOT EXISTS "campuses_organization_id_idx" ON "campuses"("organization_id");
CREATE INDEX IF NOT EXISTS "campuses_college_id_idx" ON "campuses"("college_id");

CREATE TABLE IF NOT EXISTS "semesters" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT,
  "college_id" TEXT,
  "master_course_id" TEXT,
  "course_id" TEXT,
  "semester_number" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "semesters_organization_id_idx" ON "semesters"("organization_id");
CREATE INDEX IF NOT EXISTS "semesters_college_id_idx" ON "semesters"("college_id");
CREATE INDEX IF NOT EXISTS "semesters_course_id_idx" ON "semesters"("course_id");

CREATE TABLE IF NOT EXISTS "sections" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT,
  "college_id" TEXT NOT NULL,
  "campus_id" TEXT,
  "course_id" TEXT,
  "semester_id" TEXT,
  "name" TEXT NOT NULL,
  "capacity" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "sections_organization_id_idx" ON "sections"("organization_id");
CREATE INDEX IF NOT EXISTS "sections_college_id_idx" ON "sections"("college_id");
CREATE INDEX IF NOT EXISTS "sections_campus_id_idx" ON "sections"("campus_id");
CREATE INDEX IF NOT EXISTS "sections_course_id_idx" ON "sections"("course_id");

-- Additive nullable tenant columns on existing tables
ALTER TABLE "College" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "AcademicSession" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "AgentProfile" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "campus_id" TEXT;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "section_id" TEXT;

CREATE INDEX IF NOT EXISTS "College_organization_id_idx" ON "College"("organization_id");
CREATE INDEX IF NOT EXISTS "User_organization_id_idx" ON "User"("organization_id");
CREATE INDEX IF NOT EXISTS "Student_organization_id_idx" ON "Student"("organization_id");
CREATE INDEX IF NOT EXISTS "Student_campus_id_idx" ON "Student"("campus_id");
CREATE INDEX IF NOT EXISTS "Student_section_id_idx" ON "Student"("section_id");
