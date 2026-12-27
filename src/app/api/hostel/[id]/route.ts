import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { hostelUpdateSchema } from "@/lib/validators/phase6";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.hostel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Hostel not found." }, { status: 404 });
    }
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can edit common hostels." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const body = await req.json();
    const parsed = hostelUpdateSchema.parse(body);

    let nextCollegeId = existing.collegeId;
    if (ctx.role === "SUPER_ADMIN" && parsed.collegeId !== undefined) {
      const target = parsed.collegeId?.trim() || "";
      if (target) {
        const col = await db.college.findUnique({ where: { id: target }, select: { id: true } });
        if (!col) return NextResponse.json({ error: "Selected college not found." }, { status: 404 });
        nextCollegeId = col.id;
      } else {
        nextCollegeId = null;
      }
    }

    const nextName = parsed.name ?? existing.name;
    if (nextName.toLowerCase() !== existing.name.toLowerCase() || nextCollegeId !== existing.collegeId) {
      const dup = await db.hostel.findFirst({
        where: {
          id: { not: id },
          collegeId: nextCollegeId,
          name: { equals: nextName, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json({ error: `A hostel named "${nextName}" already exists.` }, { status: 409 });
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const h = await tx.hostel.update({
        where: { id },
        data: {
          collegeId: nextCollegeId,
          ...(parsed.hostelCode !== undefined ? { hostelCode: parsed.hostelCode || null } : {}),
          ...(parsed.name !== undefined ? { name: parsed.name } : {}),
          ...(parsed.type !== undefined ? { type: parsed.type } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
          ...(parsed.wardenFacultyId !== undefined ? { wardenFacultyId: parsed.wardenFacultyId || null } : {}),
          ...(parsed.wardenName !== undefined ? { wardenName: parsed.wardenName || null } : {}),
          ...(parsed.wardenPhone !== undefined ? { wardenPhone: parsed.wardenPhone || null } : {}),
          ...(parsed.totalFloors !== undefined ? { totalFloors: parsed.totalFloors } : {}),
          ...(parsed.messFacility !== undefined ? { messFacility: parsed.messFacility } : {}),
          ...(parsed.defaultHostelFee !== undefined ? { defaultHostelFee: parsed.defaultHostelFee } : {}),
          ...(parsed.defaultMessFee !== undefined ? { defaultMessFee: parsed.defaultMessFee } : {}),
          ...(parsed.securityDeposit !== undefined ? { securityDeposit: parsed.securityDeposit } : {}),
          ...(parsed.billingCycle !== undefined ? { billingCycle: parsed.billingCycle } : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
        include: { college: { select: { id: true, name: true, code: true } } },
      });
      if (nextCollegeId !== existing.collegeId) {
        await tx.hostelRoom.updateMany({
          where: { hostelId: id },
          data: { collegeId: nextCollegeId },
        });
      }
      return h;
    });

    await writeAuditLog({
      ctx,
      collegeId: nextCollegeId,
      module: "HOSTEL",
      action: "UPDATE_HOSTEL",
      entityType: "Hostel",
      entityId: id,
      oldValue: { name: existing.name, type: existing.type, isActive: existing.isActive },
      newValue: { name: updated.name, type: updated.type, isActive: updated.isActive, billingCycle: updated.billingCycle },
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
        { error: "Forbidden: Only Super Admin can permanently delete hostels." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.hostel.findUnique({
      where: { id },
      include: {
        rooms: {
          include: { _count: { select: { allocations: { where: { isActive: true } } } } },
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Hostel not found." }, { status: 404 });
    }
    if (existing.collegeId === null) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin can delete common hostels." }, { status: 403 });
      }
    } else {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const activeBeds = existing.rooms.reduce((s, r) => s + r._count.allocations, 0);
    if (activeBeds > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.name}" because ${activeBeds} bed(s) are currently occupied. Please vacate or shift those students first.`,
        },
        { status: 409 }
      );
    }

    await db.hostel.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: "DELETE_HOSTEL",
      entityType: "Hostel",
      entityId: id,
      oldValue: { name: existing.name, type: existing.type },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
