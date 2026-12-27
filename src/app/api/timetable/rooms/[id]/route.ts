import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchRoomSchema = z.object({
  roomCode: z.string().trim().toUpperCase().min(1).max(24).optional(),
  roomName: z.string().trim().min(2).max(120).optional(),
  roomType: z.enum(["CLASSROOM", "LAB", "SEMINAR_HALL", "CLINICAL_WARD", "LIBRARY"]).optional(),
  capacity: z.coerce.number().int().min(1).max(2000).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("timetable:write");
    const { id } = await context.params;
    const existing = await db.collegeRoom.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Room not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchRoomSchema.parse(await req.json());
    const updated = await db.collegeRoom.update({
      where: { id },
      data: parsed,
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TIMETABLE",
      action: "UPDATE_ROOM",
      entityType: "CollegeRoom",
      entityId: id,
      oldValue: existing,
      newValue: updated,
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
    const ctx = await requirePermission("timetable:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete rooms/labs." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.collegeRoom.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Room not found." }, { status: 404 });

    await db.collegeRoom.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TIMETABLE",
      action: "DELETE_ROOM",
      entityType: "CollegeRoom",
      entityId: id,
      oldValue: existing,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
