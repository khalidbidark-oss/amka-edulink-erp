import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { transportRouteSchema } from "@/lib/validators/phase6";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const routes = await db.transportRoute.findMany({
      where,
      orderBy: { routeName: "asc" },
      include: {
        college: { select: { code: true } },
        stops: { orderBy: { sequence: "asc" } },
        allocations: {
          where: {
            isActive: true,
            ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
          },
          include: {
            student: { select: { fullName: true, enrollmentNo: true } },
            stop: { select: { stopName: true, monthlyFee: true } },
          },
        },
      },
    });
    return NextResponse.json({ data: routes });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();
    const parsed = transportRouteSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const created = await db.transportRoute.create({
      data: {
        collegeId,
        routeName: parsed.routeName,
        vehicleNo: parsed.vehicleNo,
        driverName: parsed.driverName,
        driverPhone: parsed.driverPhone,
        stops: {
          create: {
            collegeId,
            stopName: parsed.stopName,
            monthlyFee: parsed.monthlyFee,
            sequence: 1,
          },
        },
      },
      include: { stops: true },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
