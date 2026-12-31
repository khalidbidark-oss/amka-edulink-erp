-- Phase 3: Master Module Registry, Versioning, Assignment Engine & Assignment History
-- Safe, idempotent, zero data loss.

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
CREATE INDEX IF NOT EXISTS "module_registry_status_idx" ON "module_registry"("status");
CREATE INDEX IF NOT EXISTS "module_registry_category_idx" ON "module_registry"("category");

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
  CONSTRAINT "module_versions_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "module_registry"("id") ON DELETE CASCADE,
  CONSTRAINT "module_versions_module_id_version_key" UNIQUE ("module_id", "version")
);
CREATE INDEX IF NOT EXISTS "module_versions_module_created_idx" ON "module_versions"("module_id", "created_at");

CREATE TABLE IF NOT EXISTS "module_features" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "module_id" TEXT NOT NULL,
  "feature_code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "module_features_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "module_registry"("id") ON DELETE CASCADE,
  CONSTRAINT "module_features_module_id_feature_code_key" UNIQUE ("module_id", "feature_code")
);

CREATE TABLE IF NOT EXISTS "module_dependencies" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "module_id" TEXT NOT NULL,
  "depends_on_module_id" TEXT NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "module_dependencies_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "module_registry"("id") ON DELETE CASCADE,
  CONSTRAINT "module_dependencies_depends_on_fkey" FOREIGN KEY ("depends_on_module_id") REFERENCES "module_registry"("id") ON DELETE CASCADE,
  CONSTRAINT "module_dependencies_unique_pair" UNIQUE ("module_id", "depends_on_module_id")
);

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
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "module_assignments_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "module_registry"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "module_assignments_lookup_idx" ON "module_assignments"("module_id", "scope_level", "status");
CREATE INDEX IF NOT EXISTS "module_assignments_org_idx" ON "module_assignments"("organization_id");
CREATE INDEX IF NOT EXISTS "module_assignments_college_idx" ON "module_assignments"("college_id");
CREATE INDEX IF NOT EXISTS "module_assignments_user_idx" ON "module_assignments"("target_user_id");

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
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assignment_history_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "module_assignments"("id") ON DELETE SET NULL,
  CONSTRAINT "assignment_history_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "module_registry"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "assignment_history_module_created_idx" ON "assignment_history"("module_id", "created_at");
CREATE INDEX IF NOT EXISTS "assignment_history_assignment_idx" ON "assignment_history"("assignment_id");
