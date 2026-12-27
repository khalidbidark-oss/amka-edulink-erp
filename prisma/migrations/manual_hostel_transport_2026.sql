-- Safe, idempotent migration: 2026 Multi-College Campus Hostel & Transport Management System
-- Zero data loss: extends existing Hostel, HostelRoom, HostelAllocation, TransportVehicle,
-- TransportStop, TransportAllocation tables and adds hostel_beds, hostel_gate_passes,
-- and vehicle_fuel_maintenance_logs.

DO $$ BEGIN
  CREATE TYPE "HostelBedStatus" AS ENUM ('VACANT', 'OCCUPIED', 'RESERVED', 'MAINTENANCE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "HostelDepositStatus" AS ENUM ('PENDING', 'COLLECTED', 'REFUNDED', 'ADJUSTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "GatePassType" AS ENUM ('LOCAL_OUTING', 'HOME_LEAVE', 'CLINICAL_DUTY', 'MEDICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "GatePassStatus" AS ENUM ('PENDING', 'APPROVED', 'OUT', 'RETURNED', 'REJECTED', 'OVERDUE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "VehicleLogType" AS ENUM ('DIESEL_FUEL', 'SERVICE_REPAIR', 'TYRE_PARTS', 'INSURANCE_TAX', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Extend Hostel
ALTER TABLE "Hostel"
  ADD COLUMN IF NOT EXISTS "hostel_code" TEXT,
  ADD COLUMN IF NOT EXISTS "warden_faculty_id" TEXT,
  ADD COLUMN IF NOT EXISTS "total_floors" INTEGER NOT NULL DEFAULT 1;

DO $$ BEGIN
  ALTER TABLE "Hostel"
    ADD CONSTRAINT "Hostel_warden_faculty_id_fkey"
    FOREIGN KEY ("warden_faculty_id") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Hostel_hostel_code_key" ON "Hostel"("hostel_code") WHERE "hostel_code" IS NOT NULL;

-- Backfill unique hostel_code for any existing rows
WITH numbered AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt" ASC) AS rn
  FROM "Hostel"
  WHERE "hostel_code" IS NULL
)
UPDATE "Hostel" h
SET "hostel_code" = 'HST-' || LPAD(n.rn::text, 3, '0')
FROM numbered n
WHERE h."id" = n."id";

-- Extend HostelRoom
ALTER TABLE "HostelRoom"
  ADD COLUMN IF NOT EXISTS "monthly_mess_fee" DECIMAL(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';

-- Create hostel_beds
CREATE TABLE IF NOT EXISTS "hostel_beds" (
  "id" TEXT NOT NULL,
  "room_id" TEXT NOT NULL,
  "bed_number" INTEGER NOT NULL,
  "bed_label" TEXT NOT NULL,
  "status" "HostelBedStatus" NOT NULL DEFAULT 'VACANT',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hostel_beds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hostel_beds_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "HostelRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "hostel_beds_room_id_bed_number_key" ON "hostel_beds"("room_id", "bed_number");
CREATE UNIQUE INDEX IF NOT EXISTS "hostel_beds_room_id_bed_label_key" ON "hostel_beds"("room_id", "bed_label");
CREATE INDEX IF NOT EXISTS "hostel_beds_room_id_status_idx" ON "hostel_beds"("room_id", "status");

-- Extend HostelAllocation
ALTER TABLE "HostelAllocation"
  ADD COLUMN IF NOT EXISTS "bed_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT,
  ADD COLUMN IF NOT EXISTS "caution_deposit_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "deposit_status" "HostelDepositStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "emergency_guardian_name" TEXT;

DO $$ BEGIN
  ALTER TABLE "HostelAllocation"
    ADD CONSTRAINT "HostelAllocation_bed_id_fkey"
    FOREIGN KEY ("bed_id") REFERENCES "hostel_beds"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "HostelAllocation"
    ADD CONSTRAINT "HostelAllocation_academic_session_id_fkey"
    FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill hostel_beds for every existing HostelRoom
INSERT INTO "hostel_beds" ("id", "room_id", "bed_number", "bed_label", "status")
SELECT
  'bed_' || md5(r."id" || '_' || g.num::text),
  r."id",
  g.num,
  'Bed ' || g.num::text,
  'VACANT'::"HostelBedStatus"
FROM "HostelRoom" r
CROSS JOIN LATERAL generate_series(1, GREATEST(r."capacity", 1)) AS g(num)
ON CONFLICT ("room_id", "bed_number") DO NOTHING;

-- Link active allocations to their corresponding bed and mark those beds OCCUPIED
UPDATE "HostelAllocation" a
SET "bed_id" = b."id"
FROM "hostel_beds" b
WHERE b."room_id" = a."roomId"
  AND b."bed_number" = a."bedNo"
  AND a."bed_id" IS NULL;

UPDATE "hostel_beds" b
SET "status" = 'OCCUPIED'::"HostelBedStatus"
FROM "HostelAllocation" a
WHERE a."bed_id" = b."id"
  AND a."isActive" = true;

-- Create hostel_gate_passes
CREATE TABLE IF NOT EXISTS "hostel_gate_passes" (
  "id" TEXT NOT NULL,
  "college_id" TEXT NOT NULL,
  "allocation_id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "pass_no" TEXT NOT NULL,
  "pass_type" "GatePassType" NOT NULL DEFAULT 'LOCAL_OUTING',
  "out_datetime" TIMESTAMP(3) NOT NULL,
  "expected_return_datetime" TIMESTAMP(3) NOT NULL,
  "actual_return_datetime" TIMESTAMP(3),
  "destination" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "parent_consent_verified" BOOLEAN NOT NULL DEFAULT false,
  "status" "GatePassStatus" NOT NULL DEFAULT 'PENDING',
  "approved_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hostel_gate_passes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hostel_gate_passes_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "hostel_gate_passes_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "HostelAllocation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "hostel_gate_passes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "hostel_gate_passes_pass_no_key" ON "hostel_gate_passes"("pass_no");
CREATE INDEX IF NOT EXISTS "hostel_gate_passes_college_id_status_idx" ON "hostel_gate_passes"("college_id", "status");
CREATE INDEX IF NOT EXISTS "hostel_gate_passes_student_id_idx" ON "hostel_gate_passes"("student_id");

-- Extend TransportVehicle
ALTER TABLE "TransportVehicle"
  ADD COLUMN IF NOT EXISTS "permit_expiry" DATE,
  ADD COLUMN IF NOT EXISTS "puc_expiry" DATE,
  ADD COLUMN IF NOT EXISTS "gps_tracker_url" TEXT,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';

-- Extend TransportStop
ALTER TABLE "TransportStop"
  ADD COLUMN IF NOT EXISTS "annual_fee" DECIMAL(10, 2);

-- Extend TransportAllocation
ALTER TABLE "TransportAllocation"
  ADD COLUMN IF NOT EXISTS "vehicle_id" TEXT,
  ADD COLUMN IF NOT EXISTS "academic_session_id" TEXT;

DO $$ BEGIN
  ALTER TABLE "TransportAllocation"
    ADD CONSTRAINT "TransportAllocation_vehicle_id_fkey"
    FOREIGN KEY ("vehicle_id") REFERENCES "TransportVehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "TransportAllocation"
    ADD CONSTRAINT "TransportAllocation_academic_session_id_fkey"
    FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill vehicle_id on active TransportAllocations from their route
UPDATE "TransportAllocation" ta
SET "vehicle_id" = tr."vehicleId"
FROM "TransportRoute" tr
WHERE tr."id" = ta."routeId"
  AND ta."vehicle_id" IS NULL
  AND tr."vehicleId" IS NOT NULL;

-- Create vehicle_fuel_maintenance_logs
CREATE TABLE IF NOT EXISTS "vehicle_fuel_maintenance_logs" (
  "id" TEXT NOT NULL,
  "college_id" TEXT,
  "vehicle_id" TEXT NOT NULL,
  "log_date" DATE NOT NULL,
  "log_type" "VehicleLogType" NOT NULL DEFAULT 'DIESEL_FUEL',
  "odometer_km" INTEGER,
  "fuel_liters" DECIMAL(8, 2),
  "amount" DECIMAL(12, 2) NOT NULL,
  "vendor_name" TEXT,
  "bill_no" TEXT,
  "remarks" TEXT,
  "recorded_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vehicle_fuel_maintenance_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vehicle_fuel_maintenance_logs_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "vehicle_fuel_maintenance_logs_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "TransportVehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "vehicle_fuel_maintenance_logs_vehicle_id_log_date_idx" ON "vehicle_fuel_maintenance_logs"("vehicle_id", "log_date");
CREATE INDEX IF NOT EXISTS "vehicle_fuel_maintenance_logs_college_id_idx" ON "vehicle_fuel_maintenance_logs"("college_id");
