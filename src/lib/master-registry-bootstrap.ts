import { db } from "@/lib/db";
import { ALL_MODULE_DEFINITIONS } from "@/lib/module-access";
import { COLLEGE_MODULES } from "@/lib/college-modules";

export const NON_RENTABLE_MODULE_CODES = new Set([
  "agents",
  "subscriptions",
  "organizations",
  "master_control",
  "settings",
  "users",
]);

export const CORE_MODULE_CODES = new Set([
  "dashboard",
  "students",
  "courses",
  "fee_collection",
]);

let phase3ReadyPromise: Promise<void> | null = null;

/**
 * Idempotent runtime DDL + auto-seed for Phase 3 Master Module Registry,
 * Versioning, Features, Dependencies, Assignments, and Assignment History.
 */
export async function ensureMasterRegistryPhase3Schema(): Promise<void> {
  if (!phase3ReadyPromise) {
    phase3ReadyPromise = (async () => {
      try {
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "module_registry" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "code" TEXT NOT NULL UNIQUE,
            "name" TEXT NOT NULL,
            "category" TEXT NOT NULL,
            "description" TEXT,
            "icon" TEXT,
            "route" TEXT NOT NULL,
            "current_version" TEXT NOT NULL DEFAULT '1.0.0',
            "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
            "supported_roles_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "supported_scopes_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "nav_config_json" JSONB,
            "is_core" BOOLEAN NOT NULL DEFAULT false,
            "is_rentable_to_colleges" BOOLEAN NOT NULL DEFAULT true,
            "created_by" TEXT,
            "updated_by" TEXT,
            "published_at" TIMESTAMP(3),
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "module_versions" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "module_id" TEXT NOT NULL,
            "version" TEXT NOT NULL,
            "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
            "changelog" TEXT,
            "config_snapshot_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
            "published_by" TEXT,
            "published_at" TIMESTAMP(3),
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "module_versions_module_id_version_key" UNIQUE ("module_id", "version")
          );
        `);
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "module_features" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "module_id" TEXT NOT NULL,
            "feature_code" TEXT NOT NULL,
            "name" TEXT NOT NULL,
            "description" TEXT,
            "is_enabled" BOOLEAN NOT NULL DEFAULT true,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "module_features_module_id_feature_code_key" UNIQUE ("module_id", "feature_code")
          );
        `);
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "module_dependencies" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "module_id" TEXT NOT NULL,
            "depends_on_module_id" TEXT NOT NULL,
            "is_required" BOOLEAN NOT NULL DEFAULT true,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "module_dependencies_unique_pair" UNIQUE ("module_id", "depends_on_module_id")
          );
        `);
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "module_assignments" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "module_id" TEXT NOT NULL,
            "module_version" TEXT,
            "scope_level" TEXT NOT NULL,
            "organization_id" TEXT,
            "college_id" TEXT,
            "course_id" TEXT,
            "target_role" TEXT,
            "target_user_id" TEXT,
            "allowed_actions_json" JSONB NOT NULL DEFAULT '["view"]'::jsonb,
            "denied_actions_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "status" TEXT NOT NULL DEFAULT 'ACTIVE',
            "starts_at" TIMESTAMP(3),
            "expires_at" TIMESTAMP(3),
            "assigned_by" TEXT,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "assignment_history" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "assignment_id" TEXT,
            "module_id" TEXT NOT NULL,
            "action" TEXT NOT NULL,
            "actor_user_id" TEXT,
            "organization_id" TEXT,
            "college_id" TEXT,
            "previous_state_json" JSONB,
            "new_state_json" JSONB,
            "reason" TEXT,
            "correlation_id" TEXT,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        // Seed only missing modules (idempotent; preserves any SUPER_ADMIN edits/versions)
        const existingCount = await db.moduleRegistry.count();
        if (existingCount === 0) {
          const collegeMetaByErpKey = new Map<string, { description: string; category: string }>();
          for (const cm of COLLEGE_MODULES) {
            for (const ek of cm.erpModuleKeys) {
              if (!collegeMetaByErpKey.has(ek)) {
                collegeMetaByErpKey.set(ek, {
                  description: cm.description,
                  category: cm.category,
                });
              }
            }
          }

          const seedDefs = [
            ...ALL_MODULE_DEFINITIONS.map((m) => ({
              code: m.key,
              name: m.label,
              category: collegeMetaByErpKey.get(m.key)?.category ?? m.group.toUpperCase(),
              description: collegeMetaByErpKey.get(m.key)?.description ?? `${m.label} ERP Module`,
              route: m.href,
              isCore: CORE_MODULE_CODES.has(m.key),
              isRentableToColleges: !NON_RENTABLE_MODULE_CODES.has(m.key) && !m.superAdminOnly,
            })),
            {
              code: "master_control",
              name: "Master Control Center",
              category: "PLATFORM_MASTER",
              description: "Unified Platform Master Hub (SUPER_ADMIN only)",
              route: "/master-control",
              isCore: true,
              isRentableToColleges: false,
            },
          ];

          const now = new Date();
          for (const def of seedDefs) {
            const mod = await db.moduleRegistry.upsert({
              where: { code: def.code },
              update: {},
              create: {
                code: def.code,
                name: def.name,
                category: def.category,
                description: def.description,
                route: def.route,
                currentVersion: "1.0.0",
                status: "PUBLISHED",
                supportedRolesJson: ["SUPER_ADMIN", "ORG_ADMIN", "COLLEGE_ADMIN"],
                supportedScopesJson: ["PLATFORM", "ORGANIZATION", "COLLEGE", "ROLE", "USER"],
                isCore: def.isCore,
                isRentableToColleges: def.isRentableToColleges,
                publishedAt: now,
              },
            });

            await db.moduleVersion.upsert({
              where: {
                moduleId_version: {
                  moduleId: mod.id,
                  version: "1.0.0",
                },
              },
              update: {},
              create: {
                moduleId: mod.id,
                version: "1.0.0",
                status: "PUBLISHED",
                changelog: "Initial baseline v1.0.0 seeded from platform registry",
                configSnapshotJson: {
                  route: def.route,
                  category: def.category,
                  isRentableToColleges: def.isRentableToColleges,
                },
                publishedAt: now,
              },
            });
          }
        }
      } catch (err) {
        phase3ReadyPromise = null;
        throw err;
      }
    })();
  }
  return phase3ReadyPromise;
}
