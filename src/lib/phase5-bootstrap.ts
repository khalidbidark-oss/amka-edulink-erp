import { db } from "@/lib/db";

let phase5ReadyPromise: Promise<void> | null = null;

/**
 * Idempotent runtime DDL + seed bootstrap for Phase 5 Master Engines:
 * Notifications, Workflows, Dynamic Form Builder, and Sub-Agent Hierarchy.
 */
export async function ensurePhase5Engines2026Schema(): Promise<void> {
  if (!phase5ReadyPromise) {
    phase5ReadyPromise = (async () => {
      try {
        await db.$executeRawUnsafe(`ALTER TABLE "AgentProfile" ADD COLUMN IF NOT EXISTS "parent_agent_id" TEXT;`);
        await db.$executeRawUnsafe(`ALTER TABLE "AgentProfile" ADD COLUMN IF NOT EXISTS "agent_tier" TEXT NOT NULL DEFAULT 'MAIN';`);
        await db.$executeRawUnsafe(`ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "custom_form_data_json" JSONB;`);
        await db.$executeRawUnsafe(`ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "custom_form_data_json" JSONB;`);

        await db.$executeRawUnsafe(`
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
        `);
        await db.$executeRawUnsafe(`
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
        `);
        await db.$executeRawUnsafe(`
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
        `);
        await db.$executeRawUnsafe(`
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
            CONSTRAINT "workflow_steps_workflow_id_step_order_key" UNIQUE ("workflow_id", "step_order")
          );
        `);
        await db.$executeRawUnsafe(`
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
            "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await db.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "workflow_action_logs" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "instance_id" TEXT NOT NULL,
            "step_order" INTEGER NOT NULL,
            "action" TEXT NOT NULL,
            "actor_user_id" TEXT NOT NULL,
            "remarks" TEXT,
            "correlation_id" TEXT,
            "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await db.$executeRawUnsafe(`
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
        `);

        // Seed default Notification Templates (idempotent)
        const defaultTemplates = [
          {
            code: "ADMISSION_APPROVED",
            name: "Admission Approved",
            channel: "IN_APP",
            subject: "Admission Approved & College Assigned",
            bodyTemplate: "Student {{studentName}} ({{enrollmentNo}}) has been approved and assigned to {{collegeName}}.",
          },
          {
            code: "WORKFLOW_RETURNED",
            name: "Returned For Correction",
            channel: "IN_APP",
            subject: "Application Returned for Correction",
            bodyTemplate: "{{entityType}} {{entityRef}} was returned for correction: {{remarks}}",
          },
          {
            code: "AGENT_PAYMENT_RECORDED",
            name: "Agent Paid to AMKA Receipt",
            channel: "IN_APP",
            subject: "Payment Recorded — {{voucherNo}}",
            bodyTemplate: "Payment of ₹{{amount}} recorded for {{agencyName}} ({{voucherNo}}).",
          },
          {
            code: "RENT_INVOICE_DUE",
            name: "College ERP Rent Invoice Generated",
            channel: "IN_APP",
            subject: "ERP Rent Invoice {{invoiceNo}}",
            bodyTemplate: "Rent invoice {{invoiceNo}} for {{collegeName}} (₹{{amount}}) has been generated.",
          },
        ];

        for (const tpl of defaultTemplates) {
          await db.notificationTemplate.upsert({
            where: { code: tpl.code },
            update: {},
            create: tpl,
          });
        }

        // Seed default ADMISSION_APPROVAL_V1 workflow (idempotent)
        const existingWf = await db.workflowDefinition.findUnique({
          where: { code: "ADMISSION_APPROVAL_V1" },
          select: { id: true },
        });
        if (!existingWf) {
          const wf = await db.workflowDefinition.create({
            data: {
              code: "ADMISSION_APPROVAL_V1",
              name: "Standard Student Admission Approval",
              entityType: "APPLICATION",
              isActive: true,
              version: 1,
            },
          });
          await db.workflowStep.createMany({
            data: [
              {
                workflowId: wf.id,
                stepOrder: 1,
                stepName: "Document Verification",
                assignedRole: "ADMISSION_STAFF",
                slaHours: 24,
                allowReturnForCorrection: true,
              },
              {
                workflowId: wf.id,
                stepOrder: 2,
                stepName: "Eligibility Check",
                assignedRole: "COLLEGE_ADMIN",
                slaHours: 24,
                allowReturnForCorrection: true,
              },
              {
                workflowId: wf.id,
                stepOrder: 3,
                stepName: "College Allocation & Approval",
                assignedRole: "SUPER_ADMIN",
                slaHours: 48,
                allowReturnForCorrection: true,
              },
            ],
          });
        }
      } catch (err) {
        phase5ReadyPromise = null;
        throw err;
      }
    })();
  }
  return phase5ReadyPromise;
}
