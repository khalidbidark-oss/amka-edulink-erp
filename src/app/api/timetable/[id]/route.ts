import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("timetable:write");
    const { id } = await context.params;
    const existing = await db.timetableSlot.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Slot not found" }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);
    await db.timetableSlot.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
