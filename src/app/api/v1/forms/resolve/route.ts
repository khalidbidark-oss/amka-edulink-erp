import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";
import type { DynamicFormField } from "@/lib/dynamic-form-validator";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensurePhase5Engines2026Schema();
    const targetForm = req.nextUrl.searchParams.get("targetForm")?.trim() || "STUDENT_ADMISSION";
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const masterCourseId = req.nextUrl.searchParams.get("masterCourseId")?.trim() || null;

    const forms = await db.dynamicFormDefinition.findMany({
      where: {
        targetForm,
        isActive: true,
        OR: [
          { collegeId: null, masterCourseId: null },
          ...(collegeId ? [{ collegeId }] : []),
          ...(masterCourseId ? [{ masterCourseId }] : []),
        ],
      },
      orderBy: { version: "desc" },
    });

    const mergedFields: DynamicFormField[] = [];
    const seenKeys = new Set<string>();
    for (const f of forms) {
      const list = Array.isArray(f.fieldsSchemaJson) ? (f.fieldsSchemaJson as unknown as DynamicFormField[]) : [];
      for (const field of list) {
        if (field?.key && !seenKeys.has(field.key)) {
          seenKeys.add(field.key);
          mergedFields.push(field);
        }
      }
    }

    mergedFields.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

    return NextResponse.json(
      { fields: mergedFields },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
