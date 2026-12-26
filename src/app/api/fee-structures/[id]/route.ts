import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { feeStructureSchema } from "@/lib/validators/phase1";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees_structure:write");
    const { id } = await context.params;
    const existing = await db.feeStructure.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Fee structure not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = feeStructureSchema.partial().parse(body);

    const totalAmount = parsed.breakdown
      ? parsed.breakdown.reduce((sum, item) => sum + Number(item.amount), 0)
      : undefined;

    const updated = await db.feeStructure.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.installmentsCount !== undefined
          ? { installmentsCount: parsed.installmentsCount }
          : {}),
        ...(parsed.breakdown !== undefined ? { breakdown: parsed.breakdown } : {}),
        ...(totalAmount !== undefined ? { totalAmount } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes || null } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        session: { select: { id: true, label: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEE_STRUCTURES",
      action: "UPDATE",
      entityType: "FeeStructure",
      entityId: id,
      oldValue: existing,
      newValue: updated,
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
    const ctx = await requirePermission("fees_structure:write");
    const { id } = await context.params;
    const existing = await db.feeStructure.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Fee structure not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    await db.feeStructure.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEE_STRUCTURES",
      action: "DELETE",
      entityType: "FeeStructure",
      entityId: id,
      oldValue: existing,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
