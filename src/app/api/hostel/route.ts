import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, getAccessibleCollegeIds } from "@/lib/tenant";
import { hostelRoomSchema, hostelSchema } from "@/lib/validators/phase6";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const allowed = getAccessibleCollegeIds(ctx);

    // Common hostels (collegeId = null) appear in BOTH All Colleges view
    // and individual college views!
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

    const hostels = await db.hostel.findMany({
      where: hostelWhere,
      orderBy: { name: "asc" },
      include: {
        college: { select: { id: true, name: true, code: true } },
        rooms: {
          orderBy: { roomNo: "asc" },
          include: {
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
              },
            },
          },
        },
      },
    });
    return NextResponse.json({ data: hostels });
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
      // Common hostels (collegeId === null) may only be modified by SUPER_ADMIN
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
          capacity: parsed.capacity,
          monthlyFee: parsed.monthlyFee,
        },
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
        collegeId = null; // Common / Multi-college hostel (AMKA EduLink)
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
          { error: "Forbidden: you cannot create hostels for another college." },
          { status: 403 }
        );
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
      },
      include: { college: { select: { id: true, name: true, code: true } }, rooms: true },
    });
    return NextResponse.json({ data: hostel }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
