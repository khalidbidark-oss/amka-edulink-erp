import { NextRequest, NextResponse } from "next/server";
import { AttendanceStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { leaveDecisionSchema } from "@/lib/validators/phase6";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leaves:approve");
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const existing = await db.leaveRequest.findUnique({
      where: { id },
      include: { leaveType: true, staff: { select: { fullName: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Leave request not found" }, { status: 404 });
    if (!isSuper) assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = leaveDecisionSchema.parse(body);

    const updated = await db.$transaction(async (tx) => {
      const lr = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: parsed.status,
          approvedById: ctx.userId,
          decisionRemarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
          decidedAt: new Date(),
        },
      });

      // Auto-sync approved leave dates into StaffAttendance as LEAVE (locked)
      if (parsed.status === "APPROVED") {
        const cur = new Date(existing.startDate);
        const end = new Date(existing.endDate);
        let guard = 0;
        while (cur <= end && guard < 60) {
          const dayDate = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), cur.getUTCDate()));
          await tx.staffAttendance.upsert({
            where: { staffId_date: { staffId: existing.staffId, date: dayDate } },
            update: {
              status: existing.isHalfDay ? AttendanceStatus.HALF_DAY : AttendanceStatus.LEAVE,
              remarks: `Approved Leave: ${existing.leaveType.name}`,
              source: "MANUAL",
              isManualOverride: true,
              isLocked: true,
              updatedById: ctx.userId,
              updateReason: `Auto-synced from Leave Approval (${existing.leaveType.name})`,
            },
            create: {
              collegeId: existing.collegeId,
              staffId: existing.staffId,
              date: dayDate,
              status: existing.isHalfDay ? AttendanceStatus.HALF_DAY : AttendanceStatus.LEAVE,
              remarks: `Approved Leave: ${existing.leaveType.name}`,
              source: "MANUAL",
              isManualOverride: true,
              isLocked: true,
              markedById: ctx.userId,
              updatedById: ctx.userId,
              updateReason: `Auto-synced from Leave Approval (${existing.leaveType.name})`,
            },
          });
          cur.setUTCDate(cur.getUTCDate() + 1);
          guard += 1;
        }
      }
      return lr;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "PAYROLL",
      action: `LEAVE_${parsed.status}`,
      entityType: "LeaveRequest",
      entityId: id,
      newValue: {
        staffName: existing.staff.fullName,
        leaveType: existing.leaveType.name,
        status: parsed.status,
        totalDays: existing.totalDays,
        syncedToAttendance: parsed.status === "APPROVED",
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: updated,
      message:
        parsed.status === "APPROVED"
          ? `Leave approved for ${existing.staff.fullName} & auto-synced to Attendance!`
          : `Leave rejected for ${existing.staff.fullName}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("payroll:read");
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const existing = await db.leaveRequest.findUnique({
      where: { id },
      include: { staff: { select: { userId: true, fullName: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Leave request not found." }, { status: 404 });

    const isOwnerPending = existing.staff.userId === ctx.userId && existing.status === "PENDING";
    if (!isSuper && !isOwnerPending) {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete processed leave requests." }, { status: 403 });
    }
    await db.leaveRequest.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "PAYROLL",
      action: "DELETE_LEAVE_REQUEST",
      entityType: "LeaveRequest",
      entityId: id,
      oldValue: { staff: existing.staff.fullName, status: existing.status },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true, message: "Leave request deleted." });
  } catch (err) {
    return handleApiError(err);
  }
}
