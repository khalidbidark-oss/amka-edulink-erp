import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureIdCardFieldConfigSchema } from "@/lib/id-card-fields";

export const dynamic = "force-dynamic";

const templateSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  cardFor: z.enum(["STUDENT", "STAFF"]),
  orientation: z.enum(["PORTRAIT", "LANDSCAPE"]).default("LANDSCAPE"),
  accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#1e3a8a"),
  showBloodGroup: z.boolean().default(true),
  showEmergencyPhone: z.boolean().default(true),
  showHostelBusBadge: z.boolean().default(true),
  backSideInstructions: z.string().trim().max(1200).optional().nullable(),
  principalSignatureData: z.string().trim().max(1_400_000).optional().nullable(),
  validityLabel: z.string().trim().max(80).optional().nullable(),
  fieldConfigJson: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        enabled: z.boolean(),
        side: z.enum(["FRONT", "BACK"]),
        order: z.number(),
      })
    )
    .optional()
    .nullable(),
  designConfigJson: z.record(z.unknown()).optional().nullable(),
});

export async function GET() {
  try {
    await requirePermission("idcards:read");
    await ensureIdCardFieldConfigSchema();
    const templates = await db.idCardTemplate.findMany({
      orderBy: [{ collegeId: "asc" }, { cardFor: "asc" }],
    });
    return NextResponse.json({ data: templates }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can customize ID card templates." },
        { status: 403 }
      );
    }
    await ensureIdCardFieldConfigSchema();

    const parsed = templateSchema.parse(await req.json());
    const colId = parsed.collegeId?.trim() || null;

    if (
      parsed.principalSignatureData &&
      !/^data:image\/(png|jpeg|jpg);base64,/.test(parsed.principalSignatureData)
    ) {
      return NextResponse.json(
        { error: "Principal signature must be a PNG or JPG image." },
        { status: 400 }
      );
    }

    const existing = await db.idCardTemplate.findFirst({
      where: { collegeId: colId, cardFor: parsed.cardFor },
    });

    const saved = existing
      ? await db.idCardTemplate.update({
          where: { id: existing.id },
          data: {
            orientation: parsed.orientation,
            accentColor: parsed.accentColor,
            showBloodGroup: parsed.showBloodGroup,
            showEmergencyPhone: parsed.showEmergencyPhone,
            showHostelBusBadge: parsed.showHostelBusBadge,
            backSideInstructions: parsed.backSideInstructions || null,
            principalSignatureData:
              parsed.principalSignatureData !== undefined
                ? parsed.principalSignatureData || null
                : existing.principalSignatureData,
            validityLabel: parsed.validityLabel || null,
            ...(parsed.fieldConfigJson !== undefined
              ? { fieldConfigJson: parsed.fieldConfigJson as object }
              : {}),
            ...(parsed.designConfigJson !== undefined
              ? { designConfigJson: parsed.designConfigJson as object }
              : {}),
          },
        })
      : await db.idCardTemplate.create({
          data: {
            collegeId: colId,
            cardFor: parsed.cardFor,
            orientation: parsed.orientation,
            accentColor: parsed.accentColor,
            showBloodGroup: parsed.showBloodGroup,
            showEmergencyPhone: parsed.showEmergencyPhone,
            showHostelBusBadge: parsed.showHostelBusBadge,
            backSideInstructions: parsed.backSideInstructions || null,
            principalSignatureData: parsed.principalSignatureData || null,
            validityLabel: parsed.validityLabel || null,
            ...(parsed.fieldConfigJson !== undefined
              ? { fieldConfigJson: parsed.fieldConfigJson as object }
              : {}),
            ...(parsed.designConfigJson !== undefined
              ? { designConfigJson: parsed.designConfigJson as object }
              : {}),
          },
        });

    await writeAuditLog({
      ctx,
      collegeId: colId,
      module: "ID_CARDS",
      action: "SAVE_ID_TEMPLATE",
      entityType: "IdCardTemplate",
      entityId: saved.id,
      newValue: { cardFor: saved.cardFor, orientation: saved.orientation, accentColor: saved.accentColor },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: saved, message: "ID Card template saved!" });
  } catch (err) {
    return handleApiError(err);
  }
}
