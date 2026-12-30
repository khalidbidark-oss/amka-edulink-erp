import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureThreeLedgerAgent2026Schema } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  agreedCollegeRateInr: z.coerce.number().min(0).optional(),
  subsequentYearCollegeRateInr: z.coerce.number().min(0).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (!["SUPER_ADMIN", "ACCOUNTANT"].includes(String(ctx.role).toUpperCase())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureThreeLedgerAgent2026Schema();
    const { id } = await context.params;
    const parsed = patchSchema.parse(await req.json());

    const updated = await db.collegeCourseAgreedRate.update({
      where: { id },
      data: {
        ...(parsed.agreedCollegeRateInr !== undefined
          ? { agreedCollegeRateInr: parsed.agreedCollegeRateInr }
          : {}),
        ...(parsed.subsequentYearCollegeRateInr !== undefined
          ? { subsequentYearCollegeRateInr: parsed.subsequentYearCollegeRateInr }
          : {}),
        ...(parsed.remarks !== undefined ? { remarks: parsed.remarks } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "UPDATE_COLLEGE_AGREED_RATE",
      entityType: "CollegeCourseAgreedRate",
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
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Only Super Admin can delete college payout rates." }, { status: 403 });
    }
    await ensureThreeLedgerAgent2026Schema();
    const { id } = await context.params;
    await db.collegeCourseAgreedRate.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "DELETE_COLLEGE_AGREED_RATE",
      entityType: "CollegeCourseAgreedRate",
      entityId: id,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
