import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { transportStopUpdateSchema } from "@/lib/validators/phase6";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.transportStop.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Stop not found." }, { status: 404 });
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can edit common route stops." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const body = await req.json();
    const parsed = transportStopUpdateSchema.parse(body);

    // Reorder UP / DOWN
    if (parsed.direction) {
      const siblings = await db.transportStop.findMany({
        where: { routeId: existing.routeId },
        orderBy: { sequence: "asc" },
      });
      const idx = siblings.findIndex((s) => s.id === id);
      const swapIdx = parsed.direction === "UP" ? idx - 1 : idx + 1;
      if (idx >= 0 && swapIdx >= 0 && swapIdx < siblings.length) {
        const current = siblings[idx];
        const target = siblings[swapIdx];
        await db.$transaction([
          db.transportStop.update({ where: { id: current.id }, data: { sequence: target.sequence } }),
          db.transportStop.update({ where: { id: target.id }, data: { sequence: current.sequence } }),
        ]);
      }
      return NextResponse.json({ success: true });
    }

    const updated = await db.transportStop.update({
      where: { id },
      data: {
        ...(parsed.stopName !== undefined ? { stopName: parsed.stopName } : {}),
        ...(parsed.pickupTime !== undefined ? { pickupTime: parsed.pickupTime || null } : {}),
        ...(parsed.dropTime !== undefined ? { dropTime: parsed.dropTime || null } : {}),
        ...(parsed.distanceKm !== undefined ? { distanceKm: parsed.distanceKm ?? null } : {}),
        ...(parsed.monthlyFee !== undefined ? { monthlyFee: parsed.monthlyFee } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: "UPDATE_STOP",
      entityType: "TransportStop",
      entityId: id,
      newValue: { stopName: updated.stopName, fee: Number(updated.monthlyFee) },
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
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.transportStop.findUnique({
      where: { id },
      include: { _count: { select: { allocations: { where: { isActive: true } } } } },
    });
    if (!existing) return NextResponse.json({ error: "Stop not found." }, { status: 404 });
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can delete common route stops." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    if (existing._count.allocations > 0) {
      return NextResponse.json(
        { error: `Cannot delete stop "${existing.stopName}" while ${existing._count.allocations} student(s) board here.` },
        { status: 409 }
      );
    }

    await db.transportStop.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: "DELETE_STOP",
      entityType: "TransportStop",
      entityId: id,
      oldValue: { stopName: existing.stopName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
