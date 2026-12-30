import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureCollegeSubscriptions2026Schema } from "@/lib/college-subscriptions";
import { sanitizeCollegeModuleKeys } from "@/lib/college-modules";
import { toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const planSchema = z.object({
  planName: z.string().trim().min(2, "Plan name is required").max(80),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]).default("YEARLY"),
  priceInr: z.coerce.number().min(0),
  maxStudents: z.coerce.number().int().positive().optional().nullable(),
  maxStaff: z.coerce.number().int().positive().optional().nullable(),
  enabledModules: z.array(z.string()).default([]),
  description: z.string().trim().max(400).optional().nullable(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const plans = await db.erpSubscriptionPlan.findMany({
      orderBy: { priceInr: "asc" },
    });

    return NextResponse.json(
      {
        plans: plans.map((p) => ({
          id: p.id,
          planName: p.planName,
          billingCycle: p.billingCycle,
          priceInr: toNum(p.priceInr),
          maxStudents: p.maxStudents,
          maxStaff: p.maxStaff,
          enabledModules: sanitizeCollegeModuleKeys(p.enabledModulesJson),
          description: p.description,
          isActive: p.isActive,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const parsed = planSchema.parse(await req.json());
    const cleanModules = sanitizeCollegeModuleKeys(parsed.enabledModules);

    const created = await db.erpSubscriptionPlan.create({
      data: {
        planName: parsed.planName,
        billingCycle: parsed.billingCycle,
        priceInr: parsed.priceInr,
        maxStudents: parsed.maxStudents ?? null,
        maxStaff: parsed.maxStaff ?? null,
        enabledModulesJson: cleanModules as unknown as object,
        description: parsed.description || null,
        isActive: true,
        createdBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      module: "subscriptions",
      action: "CREATE_SUBSCRIPTION_PLAN",
      entityType: "ErpSubscriptionPlan",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: { planName: created.planName, modulesCount: cleanModules.length },
    });

    return NextResponse.json({ plan: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
