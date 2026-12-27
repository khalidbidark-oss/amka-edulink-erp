import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { transportRouteUpdateSchema } from "@/lib/validators/phase6";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.transportRoute.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Route not found." }, { status: 404 });
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can edit common routes." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const body = await req.json();
    const parsed = transportRouteUpdateSchema.parse(body);

    let nextCollegeId = existing.collegeId;
    if (ctx.role === "SUPER_ADMIN" && parsed.collegeId !== undefined) {
      const target = parsed.collegeId?.trim() || "";
      nextCollegeId = target ? target : null;
    }

    let vehicleFields: { vehicleId?: string | null; vehicleNo?: string; driverName?: string; driverPhone?: string } = {};
    if (parsed.vehicleId !== undefined) {
      if (parsed.vehicleId) {
        const v = await db.transportVehicle.findUnique({ where: { id: parsed.vehicleId } });
        if (!v) return NextResponse.json({ error: "Selected vehicle not found." }, { status: 404 });
        vehicleFields = {
          vehicleId: v.id,
          vehicleNo: parsed.vehicleNo?.trim() || v.vehicleNo,
          driverName: parsed.driverName?.trim() || v.driverName,
          driverPhone: parsed.driverPhone?.trim() || v.driverPhone,
        };
      } else {
        vehicleFields = {
          vehicleId: null,
          ...(parsed.vehicleNo ? { vehicleNo: parsed.vehicleNo } : {}),
          ...(parsed.driverName ? { driverName: parsed.driverName } : {}),
          ...(parsed.driverPhone ? { driverPhone: parsed.driverPhone } : {}),
        };
      }
    } else {
      if (parsed.vehicleNo) vehicleFields.vehicleNo = parsed.vehicleNo;
      if (parsed.driverName) vehicleFields.driverName = parsed.driverName;
      if (parsed.driverPhone) vehicleFields.driverPhone = parsed.driverPhone;
    }

    const updated = await db.$transaction(async (tx) => {
      const rt = await tx.transportRoute.update({
        where: { id },
        data: {
          collegeId: nextCollegeId,
          ...vehicleFields,
          ...(parsed.routeCode !== undefined ? { routeCode: parsed.routeCode || null } : {}),
          ...(parsed.routeName !== undefined ? { routeName: parsed.routeName } : {}),
          ...(parsed.startPoint !== undefined ? { startPoint: parsed.startPoint || null } : {}),
          ...(parsed.endPoint !== undefined ? { endPoint: parsed.endPoint || null } : {}),
          ...(parsed.morningPickupTime !== undefined ? { morningPickupTime: parsed.morningPickupTime || null } : {}),
          ...(parsed.eveningDropTime !== undefined ? { eveningDropTime: parsed.eveningDropTime || null } : {}),
          ...(parsed.billingCycle !== undefined ? { billingCycle: parsed.billingCycle } : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
        include: { college: { select: { id: true, name: true, code: true } }, vehicle: true, stops: true },
      });
      if (nextCollegeId !== existing.collegeId) {
        await tx.transportStop.updateMany({ where: { routeId: id }, data: { collegeId: nextCollegeId } });
      }
      return rt;
    });

    await writeAuditLog({
      ctx,
      collegeId: nextCollegeId,
      module: "TRANSPORT",
      action: "UPDATE_ROUTE",
      entityType: "TransportRoute",
      entityId: id,
      oldValue: { routeName: existing.routeName, vehicleNo: existing.vehicleNo },
      newValue: { routeName: updated.routeName, vehicleNo: updated.vehicleNo, billingCycle: updated.billingCycle },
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
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can permanently delete routes." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.transportRoute.findUnique({
      where: { id },
      include: { _count: { select: { allocations: { where: { isActive: true } } } } },
    });
    if (!existing) return NextResponse.json({ error: "Route not found." }, { status: 404 });
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can delete common routes." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    if (existing._count.allocations > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete route "${existing.routeName}" while ${existing._count.allocations} student(s) are assigned. Switch or cancel them first.`,
        },
        { status: 409 }
      );
    }

    await db.transportRoute.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: "DELETE_ROUTE",
      entityType: "TransportRoute",
      entityId: id,
      oldValue: { routeName: existing.routeName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
