import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { transportVehicleUpdateSchema } from "@/lib/validators/phase6";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.transportVehicle.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Vehicle not found." }, { status: 404 });
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can edit common vehicles." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const body = await req.json();
    const parsed = transportVehicleUpdateSchema.parse(body);

    const updated = await db.$transaction(async (tx) => {
      const v = await tx.transportVehicle.update({
        where: { id },
        data: {
          ...(ctx.role === "SUPER_ADMIN" && parsed.collegeId !== undefined
            ? { collegeId: parsed.collegeId?.trim() || null }
            : {}),
          ...(parsed.vehicleNo !== undefined ? { vehicleNo: parsed.vehicleNo.toUpperCase() } : {}),
          ...(parsed.vehicleType !== undefined ? { vehicleType: parsed.vehicleType } : {}),
          ...(parsed.seatingCapacity !== undefined ? { seatingCapacity: parsed.seatingCapacity } : {}),
          ...(parsed.driverName !== undefined ? { driverName: parsed.driverName } : {}),
          ...(parsed.driverPhone !== undefined ? { driverPhone: parsed.driverPhone } : {}),
          ...(parsed.driverLicenseNo !== undefined ? { driverLicenseNo: parsed.driverLicenseNo || null } : {}),
          ...(parsed.conductorName !== undefined ? { conductorName: parsed.conductorName || null } : {}),
          ...(parsed.conductorPhone !== undefined ? { conductorPhone: parsed.conductorPhone || null } : {}),
          ...(parsed.insuranceExpiry !== undefined
            ? { insuranceExpiry: parsed.insuranceExpiry ? new Date(parsed.insuranceExpiry) : null }
            : {}),
          ...(parsed.fitnessExpiry !== undefined
            ? { fitnessExpiry: parsed.fitnessExpiry ? new Date(parsed.fitnessExpiry) : null }
            : {}),
          ...(parsed.permitExpiry !== undefined
            ? { permitExpiry: parsed.permitExpiry ? new Date(parsed.permitExpiry) : null }
            : {}),
          ...(parsed.pucExpiry !== undefined
            ? { pucExpiry: parsed.pucExpiry ? new Date(parsed.pucExpiry) : null }
            : {}),
          ...(parsed.gpsTrackerUrl !== undefined ? { gpsTrackerUrl: parsed.gpsTrackerUrl || null } : {}),
          ...(parsed.status !== undefined ? { status: parsed.status } : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
      });
      // Sync vehicle number/driver onto linked routes
      await tx.transportRoute.updateMany({
        where: { vehicleId: id },
        data: {
          vehicleNo: v.vehicleNo,
          driverName: v.driverName,
          driverPhone: v.driverPhone,
        },
      });
      return v;
    });

    await writeAuditLog({
      ctx,
      collegeId: updated.collegeId,
      module: "TRANSPORT",
      action: "UPDATE_VEHICLE",
      entityType: "TransportVehicle",
      entityId: id,
      newValue: { vehicleNo: updated.vehicleNo, driverName: updated.driverName, isActive: updated.isActive },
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
        { error: "Forbidden: Only Super Admin can permanently delete vehicles." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.transportVehicle.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Vehicle not found." }, { status: 404 });
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can delete common vehicles." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    await db.$transaction(async (tx) => {
      await tx.transportRoute.updateMany({ where: { vehicleId: id }, data: { vehicleId: null } });
      await tx.transportVehicle.delete({ where: { id } });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: "DELETE_VEHICLE",
      entityType: "TransportVehicle",
      entityId: id,
      oldValue: { vehicleNo: existing.vehicleNo },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
