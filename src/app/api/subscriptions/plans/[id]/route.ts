import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureCollegeSubscriptions2026Schema } from "@/lib/college-subscriptions";
import { sanitizeCollegeModuleKeys } from "@/lib/college-modules";

export const dynamic = "force-dynamic";

const patchPlanSchema = z.object({
  planName: z.string().trim().min(2).max(80).optional(),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]).optional(),
  priceInr: z.coerce.number().min(0).optional(),
  maxStudents: z.coerce.number().int().positive().optional().nullable(),
  maxStaff: z.coerce.number().int().positive().optional().nullable(),
  enabledModules: z.array(z.string()).optional(),
  description: z.string().trim().max(400).optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();
    const { id } = await context.params;
    const parsed = patchPlanSchema.parse(await req.json());

    const updated = await db.erpSubscriptionPlan.update({
      where: { id },
      data: {
        ...(parsed.planName !== undefined ? { planName: parsed.planName } : {}),
        ...(parsed.billingCycle !== undefined ? { billingCycle: parsed.billingCycle } : {}),
        ...(parsed.priceInr !== undefined ? { priceInr: parsed.priceInr } : {}),
        ...(parsed.maxStudents !== undefined ? { maxStudents: parsed.maxStudents } : {}),
        ...(parsed.maxStaff !== undefined ? { maxStaff: parsed.maxStaff } : {}),
        ...(parsed.enabledModules !== undefined
          ? { enabledModulesJson: sanitizeCollegeModuleKeys(parsed.enabledModules) as unknown as object }
          : {}),
        ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      module: "subscriptions",
      action: "UPDATE_SUBSCRIPTION_PLAN",
      entityType: "ErpSubscriptionPlan",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { planName: updated.planName },
    });

    return NextResponse.json({ plan: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();
    const { id } = await context.params;
    await db.erpSubscriptionPlan.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      module: "subscriptions",
      action: "DELETE_SUBSCRIPTION_PLAN",
      entityType: "ErpSubscriptionPlan",
      entityId: id,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
