import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchGatePassSchema = z.object({
  parentConsentVerified: z.boolean().optional(),
  status: z.enum(["PENDING", "APPROVED", "OUT", "RETURNED", "REJECTED", "OVERDUE"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.hostelGatePass.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Gate Pass not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchGatePassSchema.parse(await req.json());
    const updated = await db.hostelGatePass.update({
      where: { id },
      data: {
        ...(parsed.parentConsentVerified !== undefined
          ? { parentConsentVerified: parsed.parentConsentVerified }
          : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
        ...(parsed.status === "APPROVED" ? { approvedById: ctx.userId } : {}),
        ...(parsed.status === "RETURNED" ? { actualReturnDatetime: new Date() } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: "UPDATE_GATE_PASS",
      entityType: "HostelGatePass",
      entityId: id,
      oldValue: { status: existing.status, parentConsentVerified: existing.parentConsentVerified },
      newValue: { status: updated.status, parentConsentVerified: updated.parentConsentVerified },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: `Gate pass updated to ${updated.status}.` });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete gate passes." }, { status: 403 });
    }
    const { id } = await context.params;
    const existing = await db.hostelGatePass.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Gate Pass not found." }, { status: 404 });

    await db.hostelGatePass.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: "DELETE_GATE_PASS",
      entityType: "HostelGatePass",
      entityId: id,
      oldValue: { passNo: existing.passNo },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
