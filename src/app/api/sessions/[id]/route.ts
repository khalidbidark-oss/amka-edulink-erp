import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { sessionSchema } from "@/lib/validators/phase1";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("sessions:write");
    const { id } = await context.params;
    const existing = await db.academicSession.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Academic session not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = sessionSchema.partial().parse(body);

    const updated = await db.$transaction(async (tx) => {
      if (parsed.isCurrent) {
        await tx.academicSession.updateMany({
          where: { collegeId: existing.collegeId, isCurrent: true, id: { not: id } },
          data: { isCurrent: false },
        });
      }
      return tx.academicSession.update({
        where: { id },
        data: {
          ...(parsed.label !== undefined ? { label: parsed.label } : {}),
          ...(parsed.startDate !== undefined ? { startDate: new Date(parsed.startDate) } : {}),
          ...(parsed.endDate !== undefined ? { endDate: new Date(parsed.endDate) } : {}),
          ...(parsed.isCurrent !== undefined ? { isCurrent: parsed.isCurrent } : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
        include: { college: { select: { id: true, name: true, code: true } } },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "SESSIONS",
      action: "UPDATE",
      entityType: "AcademicSession",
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
    const ctx = await requirePermission("sessions:write");
    const { id } = await context.params;
    const existing = await db.academicSession.findUnique({
      where: { id },
      include: { _count: { select: { feeStructures: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Academic session not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    if (existing._count.feeStructures > 0) {
      return NextResponse.json(
        { error: "Cannot delete a session linked to fee structures." },
        { status: 409 }
      );
    }

    await db.academicSession.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "SESSIONS",
      action: "DELETE",
      entityType: "AcademicSession",
      entityId: id,
      oldValue: existing,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
