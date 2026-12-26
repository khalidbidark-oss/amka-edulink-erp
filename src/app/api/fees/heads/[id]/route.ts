import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete fee heads." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.feeHead.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Fee head not found." }, { status: 404 });

    await db.feeHead.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEES",
      action: "DELETE_FEE_HEAD",
      entityType: "FeeHead",
      entityId: id,
      oldValue: { name: existing.name, code: existing.code },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
