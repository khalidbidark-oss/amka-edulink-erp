import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { leaveDecisionSchema } from "@/lib/validators/phase6";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leaves:approve");
    const { id } = await context.params;
    const existing = await db.leaveRequest.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Leave request not found" }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = leaveDecisionSchema.parse(body);

    const updated = await db.leaveRequest.update({
      where: { id },
      data: { status: parsed.status, approvedById: ctx.userId },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "PAYROLL",
      action: `LEAVE_${parsed.status}`,
      entityType: "LeaveRequest",
      entityId: id,
      newValue: { status: parsed.status, totalDays: existing.totalDays },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
