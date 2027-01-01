import { db } from "@/lib/db";

let phase2ReadyPromise: Promise<void> | null = null;
let centralIntakePromise: Promise<string | null> | null = null;

/**
 * Idempotent runtime DDL + safe backfill for Phase 2 Multi-Organization & Multi-Campus schema.
 * Ensures primary organization ORG-AMKA exists and backfills NULL organization_id columns
 * without touching any existing production data.
 */
export async function ensureMultiOrgPhase2Schema(): Promise<void> {
  if (!phase2ReadyPromise) {
    phase2ReadyPromise = (async () => {
      try {
        await db.$executeRawUnsafe(`
          DO $$ BEGIN
            ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ORG_ADMIN';
          EXCEPTION WHEN duplicate_object THEN NULL;
          END $$;
        `);

        await db.$executeRawUnsafe(`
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
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "organization_settings" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL UNIQUE,
            "branding_json" JSONB,
            "default_timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
            "currency" TEXT NOT NULL DEFAULT 'INR',
            "features_json" JSONB,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "organization_domains" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "domain" TEXT NOT NULL UNIQUE,
            "is_primary" BOOLEAN NOT NULL DEFAULT false,
            "is_verified" BOOLEAN NOT NULL DEFAULT false,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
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
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await db.$executeRawUnsafe(`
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
        `);

        await db.$executeRawUnsafe(`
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
        `);

        await db.$executeRawUnsafe(`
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
        `);

        // Additive nullable tenant columns
        await db.$executeRawUnsafe(`ALTER TABLE "College" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "AcademicSession" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "AgentProfile" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "campus_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "section_id" TEXT;`);

        // Ensure default primary Organization exists
        const primaryOrg = await db.organization.upsert({
          where: { code: "ORG-AMKA" },
          update: {},
          create: {
            code: "ORG-AMKA",
            slug: "amka-edulink",
            name: "AMKA EduLink",
            legalName: "AMKA EduLink Education Consultancy",
            isPrimary: true,
            status: "ACTIVE",
          },
          select: { id: true },
        });

        await db.organizationSetting.upsert({
          where: { organizationId: primaryOrg.id },
          update: {},
          create: {
            organizationId: primaryOrg.id,
            defaultTimezone: "Asia/Kolkata",
            currency: "INR",
          },
        });

        // Safe idempotent backfill of NULL organization_id only
        await db.$executeRawUnsafe(
          `UPDATE "College" SET "organization_id" = $1 WHERE "organization_id" IS NULL;`,
          primaryOrg.id
        );
        await db.$executeRawUnsafe(
          `UPDATE "AcademicSession" SET "organization_id" = $1 WHERE "organization_id" IS NULL;`,
          primaryOrg.id
        );
        await db.$executeRawUnsafe(
          `UPDATE "User" SET "organization_id" = $1 WHERE "organization_id" IS NULL;`,
          primaryOrg.id
        );
        await db.$executeRawUnsafe(
          `UPDATE "AgentProfile" SET "organization_id" = $1 WHERE "organization_id" IS NULL;`,
          primaryOrg.id
        );
        await db.$executeRawUnsafe(
          `UPDATE "Student" SET "organization_id" = $1 WHERE "organization_id" IS NULL;`,
          primaryOrg.id
        );
        await ensureCentralIntakeCollege2026(primaryOrg.id);
      } catch (err) {
        phase2ReadyPromise = null;
        throw err;
      }
    })();
  }
  return phase2ReadyPromise;
}

/**
 * Ensures the official "AMKA EduLink" Central Intake College (isCentralIntake=true)
 * exists and has all active MasterCourse entries mapped without duplicates.
 * Returns the AMKA EduLink College ID.
 */
export async function ensureCentralIntakeCollege2026(
  primaryOrgId?: string
): Promise<string | null> {
  if (!centralIntakePromise) {
    centralIntakePromise = (async () => {
      try {
        await db.$executeRawUnsafe(
          `ALTER TABLE "College" ADD COLUMN IF NOT EXISTS "is_central_intake" BOOLEAN NOT NULL DEFAULT false;`
        );

        const orgId =
          primaryOrgId ??
          (
            await db.organization.findFirst({
              where: { OR: [{ code: "ORG-AMKA" }, { isPrimary: true }] },
              select: { id: true },
            })
          )?.id ??
          null;

        let central = await db.college.findFirst({
          where: { OR: [{ isCentralIntake: true }, { code: "AMKA-EDULINK" }] },
          select: { id: true, universityId: true, isCentralIntake: true },
        });

        if (!central) {
          let univ = await db.university.findFirst({
            where: { isActive: true },
            orderBy: { createdAt: "asc" },
            select: { id: true },
          });
          if (!univ) {
            univ = await db.university.upsert({
              where: { code: "AMKA-UNIV" },
              update: {},
              create: {
                name: "AMKA EduLink Central University",
                code: "AMKA-UNIV",
                city: "Bidar",
                state: "Karnataka",
                isActive: true,
              },
              select: { id: true },
            });
          }

          central = await db.college.create({
            data: {
              organizationId: orgId,
              universityId: univ.id,
              name: "AMKA EduLink",
              code: "AMKA-EDULINK",
              slug: "amka-edulink",
              address: "AMKA EduLink Central Admissions HQ",
              city: "Bidar",
              state: "Karnataka",
              contactEmail: "admissions@amkaedulink.in",
              contactPhone: "+91 9800000001",
              isCentralIntake: true,
              isActive: true,
            },
            select: { id: true, universityId: true, isCentralIntake: true },
          });
        } else if (!central.isCentralIntake) {
          await db.college.update({
            where: { id: central.id },
            data: {
              isCentralIntake: true,
              isActive: true,
              ...(orgId ? { organizationId: orgId } : {}),
            },
          });
        }

        // Idempotently map all active MasterCourses to AMKA EduLink (zero duplicates)
        const [masterCourses, existingCourses] = await Promise.all([
          db.masterCourse.findMany({
            where: { isActive: true },
            select: {
              id: true,
              code: true,
              name: true,
              department: true,
              level: true,
              durationYears: true,
              durationMonthsExtra: true,
              durationLabel: true,
              eligibility: true,
              description: true,
            },
          }),
          db.course.findMany({
            where: { collegeId: central.id },
            select: { id: true, masterCourseId: true, code: true },
          }),
        ]);

        const mappedMcIds = new Set(
          existingCourses.map((c) => c.masterCourseId).filter(Boolean) as string[]
        );
        const mappedCodes = new Set(
          existingCourses.map((c) => c.code.trim().toUpperCase())
        );

        for (const mc of masterCourses) {
          const normCode = mc.code.trim().toUpperCase();
          if (mappedMcIds.has(mc.id) || mappedCodes.has(normCode)) continue;
          const durationMonths =
            Math.max(1, mc.durationYears || 1) * 12 + (mc.durationMonthsExtra || 0);
          await db.course.create({
            data: {
              collegeId: central.id,
              universityId: central.universityId,
              masterCourseId: mc.id,
              department: mc.department,
              code: mc.code,
              name: mc.name,
              level: mc.level,
              durationMonths,
              customDurationYears: mc.durationYears,
              customDurationMonthsExtra: mc.durationMonthsExtra,
              customDurationLabel: mc.durationLabel,
              totalSeats: 120,
              eligibility: mc.eligibility || "As per norms",
              description: mc.description,
              admissionsOpen: true,
              isActive: true,
            },
          });
          mappedMcIds.add(mc.id);
          mappedCodes.add(normCode);
        }

        return central.id;
      } catch (err) {
        centralIntakePromise = null;
        throw err;
      }
    })();
  }
  return centralIntakePromise;
}
