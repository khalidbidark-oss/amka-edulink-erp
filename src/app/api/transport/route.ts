import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, getAccessibleCollegeIds } from "@/lib/tenant";
import { transportRouteSchema, transportStopSchema } from "@/lib/validators/phase6";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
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

    const routes = await db.transportRoute.findMany({
      where: routeWhere,
      orderBy: { routeName: "asc" },
      include: {
        college: { select: { id: true, name: true, code: true } },
        stops: { orderBy: { sequence: "asc" } },
        allocations: {
          where: {
            isActive: true,
            ...allocCollegeFilter,
            ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
          },
          include: {
            student: {
              select: {
                fullName: true,
                enrollmentNo: true,
                college: { select: { code: true } },
              },
            },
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
      const nextSeq =
        route.stops.reduce((max, s) => Math.max(max, s.sequence), 0) + 1;
      const stop = await db.transportStop.create({
        data: {
          collegeId: route.collegeId,
          routeId: route.id,
          stopName: parsed.stopName,
          monthlyFee: parsed.monthlyFee,
          sequence: nextSeq,
        },
      });
      return NextResponse.json({ data: stop }, { status: 201 });
    }

    const parsed = transportRouteSchema.parse(body);
    let collegeId: string | null = null;

    if (ctx.role === "SUPER_ADMIN") {
      const reqId = parsed.collegeId?.trim() || "";
      if (reqId) {
        const col = await db.college.findUnique({ where: { id: reqId }, select: { id: true } });
        if (!col) {
          return NextResponse.json({ error: "Selected college not found." }, { status: 404 });
        }
        collegeId = col.id;
      } else {
        collegeId = null; // Common / Multi-college route (AMKA EduLink)
      }
    } else {
      if (!ctx.collegeId) {
        return NextResponse.json(
          { error: "Your account is not assigned to a college." },
          { status: 403 }
        );
      }
      if (parsed.collegeId && parsed.collegeId !== ctx.collegeId) {
        return NextResponse.json(
          { error: "Forbidden: you cannot create transport routes for another college." },
          { status: 403 }
        );
      }
      collegeId = ctx.collegeId;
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
      include: {
        college: { select: { id: true, name: true, code: true } },
        stops: true,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
