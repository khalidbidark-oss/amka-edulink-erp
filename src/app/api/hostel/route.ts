import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, getAccessibleCollegeIds } from "@/lib/tenant";
import { hostelRoomSchema, hostelSchema } from "@/lib/validators/phase6";
import { getFeeSummaryMap } from "@/lib/hostel-transport-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "true";
    const allowed = getAccessibleCollegeIds(ctx);

    let hostelWhere: Record<string, unknown> = {};
    let allocCollegeFilter: Record<string, unknown> = {};

    if (allowed === null) {
      if (requestedCollegeId) {
        hostelWhere = { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] };
      }
    } else {
      const targetCollegeId = requestedCollegeId || allowed[0];
      if (!targetCollegeId || !allowed.includes(targetCollegeId)) {
        return NextResponse.json(
          { error: "Forbidden: cross-college access denied" },
          { status: 403 }
        );
      }
      hostelWhere = { OR: [{ collegeId: targetCollegeId }, { collegeId: null }] };
      allocCollegeFilter = { collegeId: targetCollegeId };
    }

    if (!includeInactive && ctx.role !== "SUPER_ADMIN") {
      hostelWhere = { ...hostelWhere, isActive: true };
    }

    const hostels = await db.hostel.findMany({
      where: hostelWhere,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: {
        college: { select: { id: true, name: true, code: true } },
        rooms: {
          orderBy: { roomNo: "asc" },
          include: {
            allocations: {
              where: {
                ...allocCollegeFilter,
                ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
              },
              orderBy: [{ isActive: "desc" }, { bedNo: "asc" }],
              include: {
                student: {
                  select: {
                    id: true,
                    fullName: true,
                    enrollmentNo: true,
                    phone: true,
                    gender: true,
                    collegeId: true,
                    college: { select: { code: true, name: true } },
                    course: { select: { name: true, code: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    const feeIds: Array<string | null> = [];
    for (const h of hostels) {
      for (const r of h.rooms) {
        for (const a of r.allocations) {
          if (a.feeAssignmentId) feeIds.push(a.feeAssignmentId);
        }
      }
    }
    const feeMap = await getFeeSummaryMap(feeIds);

    const enriched = hostels.map((h) => ({
      ...h,
      rooms: h.rooms.map((r) => ({
        ...r,
        allocations: r.allocations
          .filter((a) => a.isActive)
          .map((a) => ({
            ...a,
            linkedFee: a.feeAssignmentId ? feeMap.get(a.feeAssignmentId) ?? null : null,
          })),
        historyAllocations: r.allocations
          .filter((a) => !a.isActive)
          .map((a) => ({
            ...a,
            linkedFee: a.feeAssignmentId ? feeMap.get(a.feeAssignmentId) ?? null : null,
          })),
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

    if (body.kind === "ROOM") {
      const parsed = hostelRoomSchema.parse(body);
      const hostel = await db.hostel.findUnique({ where: { id: parsed.hostelId } });
      if (!hostel) {
        return NextResponse.json({ error: "Hostel not found." }, { status: 404 });
      }
      if (hostel.collegeId === null) {
        if (ctx.role !== "SUPER_ADMIN") {
          return NextResponse.json(
            { error: "Only Super Admin can add rooms to a common multi-college hostel." },
            { status: 403 }
          );
        }
      } else {
        assertCollegeAccess(ctx, hostel.collegeId);
      }

      const existingRoom = await db.hostelRoom.findFirst({
        where: { hostelId: hostel.id, roomNo: parsed.roomNo },
        select: { id: true },
      });
      if (existingRoom) {
        return NextResponse.json(
          { error: `Room "${parsed.roomNo}" already exists in ${hostel.name}.` },
          { status: 409 }
        );
      }

      const room = await db.hostelRoom.create({
        data: {
          collegeId: hostel.collegeId,
          hostelId: hostel.id,
          roomNo: parsed.roomNo,
          floor: parsed.floor || null,
          roomType: parsed.roomType,
          acType: parsed.acType,
          capacity: parsed.capacity,
          monthlyFee: parsed.monthlyFee,
          billingCycle: parsed.billingCycle,
          isActive: parsed.isActive,
        },
      });

      await writeAuditLog({
        ctx,
        collegeId: hostel.collegeId,
        module: "HOSTEL",
        action: "CREATE_ROOM",
        entityType: "HostelRoom",
        entityId: room.id,
        newValue: { hostel: hostel.name, roomNo: room.roomNo, fee: parsed.monthlyFee, billingCycle: parsed.billingCycle },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({ data: room }, { status: 201 });
    }

    const parsed = hostelSchema.parse(body);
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

    const duplicate = await db.hostel.findFirst({
      where: {
        collegeId,
        name: { equals: parsed.name, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `A hostel named "${parsed.name}" already exists.` },
        { status: 409 }
      );
    }

    const hostel = await db.hostel.create({
      data: {
        collegeId,
        name: parsed.name,
        type: parsed.type,
        address: parsed.address || null,
        wardenName: parsed.wardenName || null,
        wardenPhone: parsed.wardenPhone || null,
        messFacility: parsed.messFacility,
        defaultHostelFee: parsed.defaultHostelFee,
        defaultMessFee: parsed.defaultMessFee,
        securityDeposit: parsed.securityDeposit,
        billingCycle: parsed.billingCycle,
        isActive: parsed.isActive,
      },
      include: { college: { select: { id: true, name: true, code: true } }, rooms: true },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "HOSTEL",
      action: "CREATE_HOSTEL",
      entityType: "Hostel",
      entityId: hostel.id,
      newValue: { name: hostel.name, type: hostel.type, billingCycle: hostel.billingCycle },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: hostel }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
