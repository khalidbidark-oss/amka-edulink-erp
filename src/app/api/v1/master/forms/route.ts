import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";

export const dynamic = "force-dynamic";

const fieldSchema = z.object({
  key: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(120),
  type: z.enum([
    "text",
    "number",
    "date",
    "email",
    "phone",
    "dropdown",
    "radio",
    "checkbox",
    "textarea",
    "file",
    "multiselect",
  ]),
  required: z.boolean().optional().default(false),
  options: z.array(z.string()).optional().default([]),
  order: z.coerce.number().int().optional().default(1),
  validationRegex: z.string().max(120).optional(),
  conditionalRule: z
    .object({
      fieldKey: z.string().trim().min(1),
      operator: z.enum(["equals", "not_equals", "contains"]),
      value: z.string(),
    })
    .optional()
    .nullable(),
});

const upsertFormSchema = z.object({
  code: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(140),
  targetForm: z.enum(["STUDENT_ADMISSION", "AGENT_REGISTRATION", "ENQUIRY"]).default("STUDENT_ADMISSION"),
  organizationId: z.string().trim().optional().nullable(),
  collegeId: z.string().trim().optional().nullable(),
  masterCourseId: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional().default(true),
  fields: z.array(fieldSchema),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensurePhase5Engines2026Schema();

    const forms = await db.dynamicFormDefinition.findMany({
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json(
      { forms },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensurePhase5Engines2026Schema();

    const parsed = upsertFormSchema.parse(await req.json());
    const code = parsed.code.toUpperCase();

    const form = await db.dynamicFormDefinition.upsert({
      where: { code },
      update: {
        name: parsed.name,
        targetForm: parsed.targetForm,
        organizationId: parsed.organizationId || null,
        collegeId: parsed.collegeId || null,
        masterCourseId: parsed.masterCourseId || null,
        isActive: parsed.isActive,
        version: { increment: 1 },
        fieldsSchemaJson: parsed.fields as unknown as object,
      },
      create: {
        code,
        name: parsed.name,
        targetForm: parsed.targetForm,
        organizationId: parsed.organizationId || null,
        collegeId: parsed.collegeId || null,
        masterCourseId: parsed.masterCourseId || null,
        isActive: parsed.isActive,
        fieldsSchemaJson: parsed.fields as unknown as object,
        createdBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      organizationId: parsed.organizationId || null,
      collegeId: parsed.collegeId || null,
      module: "master_control",
      action: "UPSERT_DYNAMIC_FORM",
      entityType: "DynamicFormDefinition",
      entityId: form.id,
      ipAddress: await getRequestIp(),
      newValue: { code: form.code, version: form.version, fieldCount: parsed.fields.length },
    });

    return NextResponse.json({ form }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
