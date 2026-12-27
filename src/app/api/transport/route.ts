import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, getAccessibleCollegeIds } from "@/lib/tenant";
import { transportRouteSchema, transportStopSchema } from "@/lib/validators/phase6";
import { getFeeSummaryMap } from "@/lib/hostel-transport-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "true";
    const allowed = getAccessibleCollegeIds(ctx);

    let routeWhere: Record<string, unknown> = {};
    let allocCollegeFilter: Record<string, unknown> = {};

    if (allowed === null) {
      if (requestedCollegeId) {
        routeWhere = { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] };
      }
    } else {
      const targetCollegeId = requestedCollegeId || allowed[0];
      if (!targetCollegeId || !allowed.includes(targetCollegeId)) {
        return NextResponse.json(
          { error: "Forbidden: cross-college access denied" },
          { status: 403 }
        );
      }
      routeWhere = { OR: [{ collegeId: targetCollegeId }, { collegeId: null }] };
      allocCollegeFilter = { collegeId: targetCollegeId };
    }

    if (!includeInactive && ctx.role !== "SUPER_ADMIN") {
      routeWhere = { ...routeWhere, isActive: true };
    }

    const routes = await db.transportRoute.findMany({
      where: routeWhere,
      orderBy: [{ isActive: "desc" }, { routeName: "asc" }],
      include: {
        college: { select: { id: true, name: true, code: true } },
        vehicle: true,
        stops: { orderBy: { sequence: "asc" } },
        allocations: {
          where: {
            ...allocCollegeFilter,
            ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
          },
          orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
          include: {
            student: {
              select: {
                id: true,
                fullName: true,
                enrollmentNo: true,
                phone: true,
                collegeId: true,
                college: { select: { code: true, name: true } },
                course: { select: { name: true, code: true } },
              },
            },
            stop: { select: { id: true, stopName: true, monthlyFee: true, pickupTime: true, dropTime: true } },
          },
        },
      },
    });

    const feeIds: Array<string | null> = [];
    for (const rt of routes) {
      for (const a of rt.allocations) {
        if (a.feeAssignmentId) feeIds.push(a.feeAssignmentId);
      }
    }
    const feeMap = await getFeeSummaryMap(feeIds);

    const enriched = routes.map((rt) => ({
      ...rt,
      allocations: rt.allocations
        .filter((a) => a.isActive)
        .map((a) => ({
          ...a,
          linkedFee: a.feeAssignmentId ? feeMap.get(a.feeAssignmentId) ?? null : null,
        })),
      historyAllocations: rt.allocations
        .filter((a) => !a.isActive)
        .map((a) => ({
          ...a,
          linkedFee: a.feeAssignmentId ? feeMap.get(a.feeAssignmentId) ?? null : null,
        })),
    }));

    return NextResponse.json(
      { data: enriched },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();

    if (body.kind === "STOP") {
      const parsed = transportStopSchema.parse(body);
      const route = await db.transportRoute.findUnique({
        where: { id: parsed.routeId },
        include: { stops: { select: { sequence: true } } },
      });
      if (!route) {
        return NextResponse.json({ error: "Transport route not found." }, { status: 404 });
      }
      if (route.collegeId === null) {
        if (ctx.role !== "SUPER_ADMIN") {
          return NextResponse.json(
            { error: "Only Super Admin can add stops to a common multi-college route." },
            { status: 403 }
          );
        }
      } else {
        assertCollegeAccess(ctx, route.collegeId);
      }
      const nextSeq = route.stops.reduce((max, s) => Math.max(max, s.sequence), 0) + 1;
      const stop = await db.transportStop.create({
        data: {
          collegeId: route.collegeId,
          routeId: route.id,
          stopName: parsed.stopName,
          pickupTime: parsed.pickupTime || null,
          dropTime: parsed.dropTime || null,
          distanceKm: parsed.distanceKm ?? null,
          monthlyFee: parsed.monthlyFee,
          annualFee: parsed.annualFee ?? null,
          sequence: nextSeq,
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: route.collegeId,
        module: "TRANSPORT",
        action: "CREATE_STOP",
        entityType: "TransportStop",
        entityId: stop.id,
        newValue: { route: route.routeName, stopName: stop.stopName, fee: parsed.monthlyFee },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ data: stop }, { status: 201 });
    }

    const parsed = transportRouteSchema.parse(body);
    let collegeId: string | null = null;

    if (ctx.role === "SUPER_ADMIN") {
      const reqId = parsed.collegeId?.trim() || "";
      if (reqId) {
        const col = await db.college.findUnique({ where: { id: reqId }, select: { id: true } });
        if (!col) return NextResponse.json({ error: "Selected college not found." }, { status: 404 });
        collegeId = col.id;
      } else {
        collegeId = null;
      }
    } else {
      if (!ctx.collegeId) {
        return NextResponse.json({ error: "Account is not assigned to a college." }, { status: 403 });
      }
      if (parsed.collegeId && parsed.collegeId !== ctx.collegeId) {
        return NextResponse.json({ error: "Forbidden: cross-college access denied." }, { status: 403 });
      }
      collegeId = ctx.collegeId;
    }

    // Inherit vehicleNo / driverName / driverPhone if a vehicle master record is selected
    let vehicleNo = parsed.vehicleNo?.trim() || "";
    let driverName = parsed.driverName?.trim() || "";
    let driverPhone = parsed.driverPhone?.trim() || "";
    let vehicleId: string | null = null;

    if (parsed.vehicleId) {
      const vehicle = await db.transportVehicle.findUnique({ where: { id: parsed.vehicleId } });
      if (!vehicle) return NextResponse.json({ error: "Selected vehicle not found." }, { status: 404 });
      vehicleId = vehicle.id;
      if (!vehicleNo) vehicleNo = vehicle.vehicleNo;
      if (!driverName) driverName = vehicle.driverName;
      if (!driverPhone) driverPhone = vehicle.driverPhone;
    }

    if (!vehicleNo || !driverName || !driverPhone) {
      return NextResponse.json(
        { error: "Select a Vehicle or provide Vehicle No, Driver Name, and Driver Phone." },
        { status: 400 }
      );
    }

    const duplicate = await db.transportRoute.findFirst({
      where: {
        collegeId,
        routeName: { equals: parsed.routeName, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `A transport route named "${parsed.routeName}" already exists.` },
        { status: 409 }
      );
    }

    const created = await db.transportRoute.create({
      data: {
        collegeId,
        vehicleId,
        routeCode: parsed.routeCode || null,
        routeName: parsed.routeName,
        vehicleNo,
        driverName,
        driverPhone,
        startPoint: parsed.startPoint || null,
        endPoint: parsed.endPoint || null,
        morningPickupTime: parsed.morningPickupTime || null,
        eveningDropTime: parsed.eveningDropTime || null,
        billingCycle: parsed.billingCycle,
        isActive: parsed.isActive,
        ...(parsed.stopName && parsed.stopName.trim().length >= 2
          ? {
              stops: {
                create: {
                  collegeId,
                  stopName: parsed.stopName.trim(),
                  pickupTime: parsed.pickupTime || null,
                  dropTime: parsed.dropTime || null,
                  distanceKm: parsed.distanceKm ?? null,
                  monthlyFee: parsed.monthlyFee ?? 0,
                  sequence: 1,
                },
              },
            }
          : {}),
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        vehicle: true,
        stops: true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TRANSPORT",
      action: "CREATE_ROUTE",
      entityType: "TransportRoute",
      entityId: created.id,
      newValue: { routeName: created.routeName, vehicleNo, billingCycle: created.billingCycle },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
