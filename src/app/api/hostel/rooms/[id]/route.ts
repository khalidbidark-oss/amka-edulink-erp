import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { hostelRoomUpdateSchema } from "@/lib/validators/phase6";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.hostelRoom.findUnique({
      where: { id },
      include: { hostel: true, _count: { select: { allocations: { where: { isActive: true } } } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Room not found." }, { status: 404 });
    }
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can edit common hostel rooms." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const body = await req.json();
    const parsed = hostelRoomUpdateSchema.parse(body);

    if (parsed.capacity !== undefined && parsed.capacity < existing._count.allocations) {
      return NextResponse.json(
        {
          error: `Capacity cannot be less than currently occupied beds (${existing._count.allocations}).`,
        },
        { status: 400 }
      );
    }

    if (parsed.roomNo && parsed.roomNo !== existing.roomNo) {
      const dup = await db.hostelRoom.findFirst({
        where: { id: { not: id }, hostelId: existing.hostelId, roomNo: parsed.roomNo },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Room "${parsed.roomNo}" already exists in ${existing.hostel.name}.` },
          { status: 409 }
        );
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const rm = await tx.hostelRoom.update({
        where: { id },
        data: {
          ...(parsed.roomNo !== undefined ? { roomNo: parsed.roomNo } : {}),
          ...(parsed.floor !== undefined ? { floor: parsed.floor || null } : {}),
          ...(parsed.roomType !== undefined ? { roomType: parsed.roomType } : {}),
          ...(parsed.acType !== undefined ? { acType: parsed.acType } : {}),
          ...(parsed.capacity !== undefined ? { capacity: parsed.capacity } : {}),
          ...(parsed.monthlyFee !== undefined ? { monthlyFee: parsed.monthlyFee } : {}),
          ...(parsed.monthlyMessFee !== undefined ? { monthlyMessFee: parsed.monthlyMessFee } : {}),
          ...(parsed.billingCycle !== undefined ? { billingCycle: parsed.billingCycle } : {}),
          ...(parsed.status !== undefined ? { status: parsed.status } : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
      });
      if (parsed.capacity !== undefined) {
        await tx.hostelBed.createMany({
          data: Array.from({ length: parsed.capacity }, (_, i) => ({
            roomId: id,
            bedNumber: i + 1,
            bedLabel: `Bed ${i + 1}`,
            status: "VACANT",
          })),
          skipDuplicates: true,
        });
      }
      return rm;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: "UPDATE_ROOM",
      entityType: "HostelRoom",
      entityId: id,
      oldValue: { roomNo: existing.roomNo, fee: Number(existing.monthlyFee), billingCycle: existing.billingCycle },
      newValue: { roomNo: updated.roomNo, fee: Number(updated.monthlyFee), billingCycle: updated.billingCycle },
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
        { error: "Forbidden: Only Super Admin can permanently delete rooms." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.hostelRoom.findUnique({
      where: { id },
      include: { hostel: true, _count: { select: { allocations: { where: { isActive: true } } } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Room not found." }, { status: 404 });
    }
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can delete common hostel rooms." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    if (existing._count.allocations > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete Room ${existing.roomNo} while ${existing._count.allocations} bed(s) are occupied. Vacate or shift students first.`,
        },
        { status: 409 }
      );
    }

    await db.hostelRoom.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: "DELETE_ROOM",
      entityType: "HostelRoom",
      entityId: id,
      oldValue: { hostel: existing.hostel.name, roomNo: existing.roomNo },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
