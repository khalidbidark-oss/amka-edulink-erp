-- Phase 5: Central Notification Engine, Workflow Engine, Dynamic Form Builder & Sub-Agent Hierarchy
-- Safe, idempotent, zero data loss.

ALTER TABLE "AgentProfile" ADD COLUMN IF NOT EXISTS "parent_agent_id" TEXT;
ALTER TABLE "AgentProfile" ADD COLUMN IF NOT EXISTS "agent_tier" TEXT NOT NULL DEFAULT 'MAIN';
CREATE INDEX IF NOT EXISTS "AgentProfile_parent_agent_id_idx" ON "AgentProfile"("parent_agent_id");

ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "custom_form_data_json" JSONB;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "custom_form_data_json" JSONB;

CREATE TABLE IF NOT EXISTS "in_app_notifications" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organization_id" TEXT,
  "college_id" TEXT,
  "recipient_user_id" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "action_url" TEXT,
  "entity_type" TEXT,
  "entity_id" TEXT,
  "is_read" BOOLEAN NOT NULL DEFAULT false,
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "in_app_notifications_recipient_idx" ON "in_app_notifications"("recipient_user_id", "is_read", "created_at");

CREATE TABLE IF NOT EXISTS "notification_templates" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "subject" TEXT,
  "body_template" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "updated_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "workflow_definitions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "organization_id" TEXT,
  "college_id" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "workflow_definitions_entity_idx" ON "workflow_definitions"("entity_type", "is_active");

CREATE TABLE IF NOT EXISTS "workflow_steps" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workflow_id" TEXT NOT NULL,
  "step_order" INTEGER NOT NULL,
  "step_name" TEXT NOT NULL,
  "assigned_role" TEXT NOT NULL,
  "assigned_user_id" TEXT,
  "sla_hours" INTEGER,
  "allow_return_for_correction" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflow_steps_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow_definitions"("id") ON DELETE CASCADE,
  CONSTRAINT "workflow_steps_workflow_id_step_order_key" UNIQUE ("workflow_id", "step_order")
);

CREATE TABLE IF NOT EXISTS "workflow_instances" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workflow_id" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "organization_id" TEXT,
  "college_id" TEXT,
  "current_step_order" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "due_at" TIMESTAMP(3),
  "started_by" TEXT,
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflow_instances_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflow_definitions"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "workflow_instances_entity_idx" ON "workflow_instances"("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "workflow_instances_status_idx" ON "workflow_instances"("status");

CREATE TABLE IF NOT EXISTS "workflow_action_logs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "instance_id" TEXT NOT NULL,
  "step_order" INTEGER NOT NULL,
  "action" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "remarks" TEXT,
  "correlation_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflow_action_logs_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "workflow_instances"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "workflow_action_logs_instance_idx" ON "workflow_action_logs"("instance_id", "created_at");

CREATE TABLE IF NOT EXISTS "dynamic_form_definitions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "target_form" TEXT NOT NULL,
  "organization_id" TEXT,
  "college_id" TEXT,
  "master_course_id" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "fields_schema_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "dynamic_form_definitions_target_idx" ON "dynamic_form_definitions"("target_form", "is_active");
