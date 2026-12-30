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
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can delete agent join requests." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.agentEnquiry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Agent request not found." }, { status: 404 });
    }

    await db.agentEnquiry.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      module: "agents",
      action: "AGENT_REQUEST_DELETED",
      entityType: "AgentEnquiry",
      entityId: id,
      ipAddress: await getRequestIp(),
      oldValue: {
        referenceNo: existing.referenceNo,
        agencyName: existing.agencyName,
        email: existing.email,
      },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
