-- Safe, idempotent migration: 2026 Payroll & Leave Management Upgrade
-- Adds college_holidays table and seeds default leave types & 2026 national holidays.

CREATE TABLE IF NOT EXISTS "college_holidays" (
  "id" TEXT NOT NULL,
  "college_id" TEXT,
  "holiday_date" DATE NOT NULL,
  "title" TEXT NOT NULL,
  "holiday_type" TEXT NOT NULL DEFAULT 'FESTIVAL',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "college_holidays_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "college_holidays_holiday_date_idx"
  ON "college_holidays"("holiday_date");

CREATE INDEX IF NOT EXISTS "college_holidays_college_id_idx"
  ON "college_holidays"("college_id");

DO $$ BEGIN
  ALTER TABLE "college_holidays"
    ADD CONSTRAINT "college_holidays_college_id_fkey"
    FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Ensure standard 2026 Indian college leave types exist for every active college
INSERT INTO "LeaveType" ("id", "collegeId", "code", "name", "annualQuota", "isPaid", "createdAt")
SELECT 'lt_' || substr(md5(c."id" || '_CL'), 1, 14), c."id", 'CL', 'Casual Leave (CL)', 12, true, NOW()
FROM "College" c WHERE c."isActive" = true
ON CONFLICT ("collegeId", "name") DO NOTHING;

INSERT INTO "LeaveType" ("id", "collegeId", "code", "name", "annualQuota", "isPaid", "createdAt")
SELECT 'lt_' || substr(md5(c."id" || '_SL'), 1, 14), c."id", 'SL', 'Sick / Medical Leave (SL)', 10, true, NOW()
FROM "College" c WHERE c."isActive" = true
ON CONFLICT ("collegeId", "name") DO NOTHING;

INSERT INTO "LeaveType" ("id", "collegeId", "code", "name", "annualQuota", "isPaid", "createdAt")
SELECT 'lt_' || substr(md5(c."id" || '_EL'), 1, 14), c."id", 'EL', 'Earned / Privilege Leave (EL)', 15, true, NOW()
FROM "College" c WHERE c."isActive" = true
ON CONFLICT ("collegeId", "name") DO NOTHING;

INSERT INTO "LeaveType" ("id", "collegeId", "code", "name", "annualQuota", "isPaid", "createdAt")
SELECT 'lt_' || substr(md5(c."id" || '_OD'), 1, 14), c."id", 'OD', 'Official / Inspection Duty (OD)', 10, true, NOW()
FROM "College" c WHERE c."isActive" = true
ON CONFLICT ("collegeId", "name") DO NOTHING;

INSERT INTO "LeaveType" ("id", "collegeId", "code", "name", "annualQuota", "isPaid", "createdAt")
SELECT 'lt_' || substr(md5(c."id" || '_LOP'), 1, 14), c."id", 'LOP', 'Loss of Pay / Unpaid (LOP)', 365, false, NOW()
FROM "College" c WHERE c."isActive" = true
ON CONFLICT ("collegeId", "name") DO NOTHING;

-- Seed common 2026 Indian National Holidays (global)
INSERT INTO "college_holidays" ("id", "college_id", "holiday_date", "title", "holiday_type")
VALUES
  ('hol_2026_rep', NULL, '2026-01-26', 'Republic Day', 'NATIONAL'),
  ('hol_2026_ind', NULL, '2026-08-15', 'Independence Day', 'NATIONAL'),
  ('hol_2026_gnd', NULL, '2026-10-02', 'Gandhi Jayanti', 'NATIONAL'),
  ('hol_2026_xms', NULL, '2026-12-25', 'Christmas Day', 'FESTIVAL')
ON CONFLICT ("id") DO NOTHING;
