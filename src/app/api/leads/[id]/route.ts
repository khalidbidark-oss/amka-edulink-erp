import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertRecordOwnership } from "@/lib/tenant";
import { leadSchema } from "@/lib/validators/phase2";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:write");
    const { id } = await context.params;
    const existing = await db.lead.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }
    assertRecordOwnership(ctx, {
      collegeId: existing.collegeId ?? "",
      agentId: existing.agentId,
    });

    const body = await req.json();
    const parsed = leadSchema.partial().parse(body);

    const updated = await db.lead.update({
      where: { id },
      data: {
        ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
        ...(parsed.email !== undefined ? { email: parsed.email || null } : {}),
        ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
        ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
        ...(parsed.courseId !== undefined ? { courseId: parsed.courseId || null } : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes || null } : {}),
        ...(parsed.nextFollowUpAt !== undefined
          ? {
              nextFollowUpAt: parsed.nextFollowUpAt
                ? new Date(parsed.nextFollowUpAt)
                : null,
            }
          : {}),
        ...(ctx.role !== "AGENT" && parsed.assignedUserId !== undefined
          ? { assignedUserId: parsed.assignedUserId || null }
          : {}),
        ...(ctx.role !== "AGENT" && parsed.agentId !== undefined
          ? { agentId: parsed.agentId || null }
          : {}),
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "CRM",
      action: "UPDATE_LEAD",
      entityType: "Lead",
      entityId: id,
      oldValue: { status: existing.status },
      newValue: { status: updated.status },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:write");
    const { id } = await context.params;
    const existing = await db.lead.findUnique({
      where: { id },
      include: { application: { select: { id: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }
    assertRecordOwnership(ctx, {
      collegeId: existing.collegeId ?? "",
      agentId: existing.agentId,
    });
    if (existing.application) {
      return NextResponse.json(
        { error: "Cannot delete a lead already converted to an application." },
        { status: 409 }
      );
    }

    await db.lead.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "CRM",
      action: "DELETE_LEAD",
      entityType: "Lead",
      entityId: id,
      oldValue: { fullName: existing.fullName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
