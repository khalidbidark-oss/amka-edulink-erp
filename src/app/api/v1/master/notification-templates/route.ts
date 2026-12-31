import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";

export const dynamic = "force-dynamic";

const updateTplSchema = z.object({
  id: z.string().trim().min(1),
  subject: z.string().trim().max(200).optional().nullable(),
  bodyTemplate: z.string().trim().min(2).max(2000).optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensurePhase5Engines2026Schema();

    const templates = await db.notificationTemplate.findMany({
      orderBy: { code: "asc" },
    });

    return NextResponse.json(
      { templates },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensurePhase5Engines2026Schema();

    const parsed = updateTplSchema.parse(await req.json());
    const updated = await db.notificationTemplate.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.subject !== undefined ? { subject: parsed.subject } : {}),
        ...(parsed.bodyTemplate !== undefined ? { bodyTemplate: parsed.bodyTemplate } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        updatedBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      module: "master_control",
      action: "UPDATE_NOTIFICATION_TEMPLATE",
      entityType: "NotificationTemplate",
      entityId: updated.id,
      ipAddress: await getRequestIp(),
      newValue: { code: updated.code, isActive: updated.isActive },
    });

    return NextResponse.json({ template: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
