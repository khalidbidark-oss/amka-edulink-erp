import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { getAccessibleCollegeIds } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const fuelLogSchema = z.object({
  vehicleId: z.string().min(1, "Vehicle is required"),
  logDate: z.string().min(1, "Date is required"),
  logType: z.enum(["DIESEL_FUEL", "SERVICE_REPAIR", "TYRE_PARTS", "INSURANCE_TAX", "OTHER"]).default("DIESEL_FUEL"),
  odometerKm: z.coerce.number().int().min(0).optional().nullable(),
  fuelLiters: z.coerce.number().min(0).optional().nullable(),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  vendorName: z.string().trim().max(120).optional().or(z.literal("")),
  billNo: z.string().trim().max(60).optional().or(z.literal("")),
  remarks: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const allowed = getAccessibleCollegeIds(ctx);
    const vehicleId = req.nextUrl.searchParams.get("vehicleId")?.trim() || null;

    const where: Record<string, unknown> = {};
    if (vehicleId) where.vehicleId = vehicleId;
    if (allowed !== null) {
      where.OR = [{ collegeId: { in: allowed } }, { collegeId: null }];
    }

    const logs = await db.vehicleFuelMaintenanceLog.findMany({
      where,
      orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
      take: 250,
      include: {
        vehicle: { select: { id: true, vehicleNo: true, vehicleType: true, driverName: true } },
      },
    });

    const currentMonth = new Date().toISOString().slice(0, 7);
    const monthlyByVehicle: Record<string, { vehicleNo: string; fuelTotal: number; maintenanceTotal: number; total: number }> = {};
    for (const l of logs) {
      const m = l.logDate.toISOString().slice(0, 7);
      if (m !== currentMonth) continue;
      const cur = monthlyByVehicle[l.vehicleId] ?? {
        vehicleNo: l.vehicle.vehicleNo,
        fuelTotal: 0,
        maintenanceTotal: 0,
        total: 0,
      };
      const amt = Number(l.amount);
      if (l.logType === "DIESEL_FUEL") cur.fuelTotal += amt;
      else cur.maintenanceTotal += amt;
      cur.total += amt;
      monthlyByVehicle[l.vehicleId] = cur;
    }

    return NextResponse.json(
      { data: logs, currentMonth, monthlySummary: Object.values(monthlyByVehicle) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const parsed = fuelLogSchema.parse(await req.json());
    const vehicle = await db.transportVehicle.findUnique({ where: { id: parsed.vehicleId } });
    if (!vehicle) return NextResponse.json({ error: "Vehicle not found." }, { status: 404 });

    const created = await db.vehicleFuelMaintenanceLog.create({
      data: {
        collegeId: vehicle.collegeId,
        vehicleId: vehicle.id,
        logDate: new Date(`${parsed.logDate}T00:00:00.000Z`),
        logType: parsed.logType,
        odometerKm: parsed.odometerKm ?? null,
        fuelLiters: parsed.fuelLiters ?? null,
        amount: parsed.amount,
        vendorName: parsed.vendorName || null,
        billNo: parsed.billNo || null,
        remarks: parsed.remarks || null,
        recordedById: ctx.userId,
      },
      include: { vehicle: { select: { vehicleNo: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId: vehicle.collegeId,
      module: "TRANSPORT",
      action: "CREATE_FUEL_MAINTENANCE_LOG",
      entityType: "VehicleFuelMaintenanceLog",
      entityId: created.id,
      newValue: { vehicle: vehicle.vehicleNo, type: parsed.logType, amount: parsed.amount },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: "Expense logged for vehicle!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
