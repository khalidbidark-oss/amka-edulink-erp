import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAgentFixedRates2026Schema } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  year1FixedRateInr: z.coerce.number().min(0).optional(),
  subsequentYearRateInr: z.coerce.number().min(0).optional().nullable(),
  totalPackageRateInr: z.coerce.number().min(0).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    await ensureAgentFixedRates2026Schema();
    const { id } = await context.params;
    const parsed = updateSchema.parse(await req.json());

    const existing = await db.agentCourseFixedRate.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Fixed rate record not found." }, { status: 404 });
    }

    const updated = await db.agentCourseFixedRate.update({
      where: { id },
      data: {
        ...(parsed.year1FixedRateInr !== undefined
          ? { year1FixedRateInr: parsed.year1FixedRateInr }
          : {}),
        ...(parsed.subsequentYearRateInr !== undefined
          ? { subsequentYearRateInr: parsed.subsequentYearRateInr }
          : {}),
        ...(parsed.totalPackageRateInr !== undefined
          ? { totalPackageRateInr: parsed.totalPackageRateInr }
          : {}),
        ...(parsed.remarks !== undefined ? { remarks: parsed.remarks } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "UPDATE_AGENT_FIXED_RATE",
      entityType: "AgentCourseFixedRate",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: parsed,
    });

    return NextResponse.json({ rate: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can delete fixed rate agreements." },
        { status: 403 }
      );
    }
    await ensureAgentFixedRates2026Schema();
    const { id } = await context.params;

    await db.agentCourseFixedRate.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      module: "agents",
      action: "DELETE_AGENT_FIXED_RATE",
      entityType: "AgentCourseFixedRate",
      entityId: id,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
