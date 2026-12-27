import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { getAccessibleCollegeIds } from "@/lib/tenant";
import { transportVehicleSchema } from "@/lib/validators/phase6";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const allowed = getAccessibleCollegeIds(ctx);

    let where: Record<string, unknown> = {};
    if (allowed === null) {
      if (requestedCollegeId) {
        where = { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] };
      }
    } else {
      where = { OR: [{ collegeId: allowed[0] }, { collegeId: null }] };
    }

    const vehicles = await db.transportVehicle.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { vehicleNo: "asc" }],
      include: {
        college: { select: { id: true, name: true, code: true } },
        _count: { select: { routes: true } },
      },
    });
    return NextResponse.json({ data: vehicles }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();
    const parsed = transportVehicleSchema.parse(body);

    let collegeId: string | null = null;
    if (ctx.role === "SUPER_ADMIN") {
      collegeId = parsed.collegeId?.trim() || null;
    } else {
      if (!ctx.collegeId) {
        return NextResponse.json({ error: "Account not assigned to a college." }, { status: 403 });
      }
      collegeId = ctx.collegeId;
    }

    const created = await db.transportVehicle.create({
      data: {
        collegeId,
        vehicleNo: parsed.vehicleNo.toUpperCase(),
        vehicleType: parsed.vehicleType,
        seatingCapacity: parsed.seatingCapacity,
        driverName: parsed.driverName,
        driverPhone: parsed.driverPhone,
        driverLicenseNo: parsed.driverLicenseNo || null,
        conductorName: parsed.conductorName || null,
        conductorPhone: parsed.conductorPhone || null,
        insuranceExpiry: parsed.insuranceExpiry ? new Date(parsed.insuranceExpiry) : null,
        fitnessExpiry: parsed.fitnessExpiry ? new Date(parsed.fitnessExpiry) : null,
        permitExpiry: parsed.permitExpiry ? new Date(parsed.permitExpiry) : null,
        pucExpiry: parsed.pucExpiry ? new Date(parsed.pucExpiry) : null,
        gpsTrackerUrl: parsed.gpsTrackerUrl || null,
        status: parsed.status ?? "ACTIVE",
        isActive: parsed.isActive,
      },
      include: { college: { select: { id: true, name: true, code: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TRANSPORT",
      action: "CREATE_VEHICLE",
      entityType: "TransportVehicle",
      entityId: created.id,
      newValue: { vehicleNo: created.vehicleNo, driverName: created.driverName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
