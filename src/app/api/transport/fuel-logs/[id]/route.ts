import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete vehicle logs." }, { status: 403 });
    }
    const { id } = await context.params;
    const existing = await db.vehicleFuelMaintenanceLog.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Log not found." }, { status: 404 });

    await db.vehicleFuelMaintenanceLog.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: "DELETE_FUEL_MAINTENANCE_LOG",
      entityType: "VehicleFuelMaintenanceLog",
      entityId: id,
      oldValue: { amount: Number(existing.amount), logType: existing.logType },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
