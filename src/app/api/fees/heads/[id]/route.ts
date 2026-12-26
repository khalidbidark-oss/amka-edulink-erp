import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { feeHeadUpdateSchema } from "@/lib/validators/phase3";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can edit fee heads." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.feeHead.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Fee head not found." }, { status: 404 });
    }

    const parsed = feeHeadUpdateSchema.parse(await req.json());
    const updated = await db.feeHead.update({
      where: { id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.frequency !== undefined ? { frequency: parsed.frequency } : {}),
        ...(parsed.eligibilityScope !== undefined ? { eligibilityScope: parsed.eligibilityScope } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description || null } : {}),
        ...(parsed.sortOrder !== undefined ? { sortOrder: parsed.sortOrder } : {}),
        ...(parsed.isRecurring !== undefined
          ? { isRecurring: parsed.isRecurring }
          : parsed.frequency !== undefined
            ? { isRecurring: parsed.frequency === "ANNUAL" }
            : {}),
        ...(parsed.isLateFineEligible !== undefined
          ? { isLateFineEligible: parsed.isLateFineEligible }
          : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
      include: { college: { select: { id: true, code: true, name: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEES",
      action: "UPDATE_FEE_HEAD",
      entityType: "FeeHead",
      entityId: id,
      oldValue: {
        name: existing.name,
        code: existing.code,
        frequency: existing.frequency,
        isActive: existing.isActive,
      },
      newValue: {
        name: updated.name,
        code: updated.code,
        frequency: updated.frequency,
        isActive: updated.isActive,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: `Fee head "${updated.name}" updated.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete fee heads." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.feeHead.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            yearFeeItems: true,
            studentFeeAssignments: true,
          },
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Fee head not found." }, { status: 404 });
    }

    if (existing._count.yearFeeItems > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.name}" because it is used in ${existing._count.yearFeeItems} year-wise fee template(s). Disable it instead or remove it from templates first.`,
        },
        { status: 409 }
      );
    }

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
    return NextResponse.json({ success: true, message: `Deleted "${existing.name}".` });
  } catch (err) {
    return handleApiError(err);
  }
}
