import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; scheduleId: string }> }
) {
  try {
    const ctx = await requirePermission("exams:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete exam date sheet rows." },
        { status: 403 }
      );
    }
    const { id, scheduleId } = await context.params;
    const existing = await db.examSchedule.findFirst({ where: { id: scheduleId, examId: id } });
    if (!existing) return NextResponse.json({ error: "Schedule not found." }, { status: 404 });

    await db.examSchedule.delete({ where: { id: scheduleId } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "EXAMS",
      action: "DELETE_DATE_SHEET",
      entityType: "ExamSchedule",
      entityId: scheduleId,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
