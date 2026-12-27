import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const bedPatchSchema = z.object({
  bedId: z.string().min(1),
  status: z.enum(["VACANT", "RESERVED", "MAINTENANCE"]),
});

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const parsed = bedPatchSchema.parse(await req.json());
    const bed = await db.hostelBed.findUnique({
      where: { id: parsed.bedId },
      include: {
        room: { include: { hostel: true } },
        allocations: { where: { isActive: true }, select: { id: true } },
      },
    });
    if (!bed) return NextResponse.json({ error: "Bed not found." }, { status: 404 });

    if (bed.room.collegeId !== null) {
      assertCollegeAccess(ctx, bed.room.collegeId);
    } else if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Only Super Admin can update shared hostel beds." }, { status: 403 });
    }

    if (bed.allocations.length > 0 && parsed.status !== "VACANT") {
      return NextResponse.json(
        { error: "Cannot mark an occupied bed as Maintenance/Reserved. Vacate or shift the student first." },
        { status: 409 }
      );
    }
    if (bed.allocations.length > 0) {
      return NextResponse.json(
        { error: "Bed is currently occupied by an active student. Use Vacate / Transfer instead." },
        { status: 409 }
      );
    }

    const updated = await db.hostelBed.update({
      where: { id: bed.id },
      data: { status: parsed.status },
    });

    await writeAuditLog({
      ctx,
      collegeId: bed.room.collegeId,
      module: "HOSTEL",
      action: "UPDATE_BED_STATUS",
      entityType: "HostelBed",
      entityId: bed.id,
      oldValue: { status: bed.status },
      newValue: { status: updated.status, roomNo: bed.room.roomNo, bedLabel: bed.bedLabel },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: `${bed.bedLabel} set to ${parsed.status}.` });
  } catch (err) {
    return handleApiError(err);
  }
}
