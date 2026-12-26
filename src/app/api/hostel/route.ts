import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { hostelRoomSchema, hostelSchema } from "@/lib/validators/phase6";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const hostels = await db.hostel.findMany({
      where,
      orderBy: { name: "asc" },
      include: {
        college: { select: { code: true } },
        rooms: {
          orderBy: { roomNo: "asc" },
          include: {
            allocations: {
              where: {
                isActive: true,
                ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
              },
              include: { student: { select: { fullName: true, enrollmentNo: true } } },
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
      if (!hostel) return NextResponse.json({ error: "Hostel not found" }, { status: 404 });
      assertCollegeAccess(ctx, hostel.collegeId);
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
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const hostel = await db.hostel.create({
      data: { collegeId, name: parsed.name, type: parsed.type, address: parsed.address || null },
    });
    return NextResponse.json({ data: hostel }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
