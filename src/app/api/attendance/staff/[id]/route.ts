import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AttendanceStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { isSuperAdminRole } from "@/lib/attendance-policy";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  status: z.nativeEnum(AttendanceStatus),
  checkInTime: z.string().trim().max(16).optional().nullable().or(z.literal("")),
  checkOutTime: z.string().trim().max(16).optional().nullable().or(z.literal("")),
  remarks: z.string().trim().max(240).optional().nullable().or(z.literal("")),
  reason: z.string().trim().max(240).optional().or(z.literal("")),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("attendance:read");
    if (!isSuperAdminRole(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can update or override staff attendance." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.staffAttendance.findUnique({
      where: { id },
      include: { staff: { select: { id: true, fullName: true, employeeCode: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Staff attendance record not found." }, { status: 404 });
    }

    const parsed = updateSchema.parse(await req.json());
    const nextSource =
      existing.source === "BIOMETRIC" || existing.source === "BIOMETRIC_EDITED"
        ? "BIOMETRIC_EDITED"
        : "MANUAL";

    const updated = await db.staffAttendance.update({
      where: { id },
      data: {
        status: parsed.status,
        checkInTime: parsed.checkInTime || null,
        checkOutTime: parsed.checkOutTime || null,
        remarks: parsed.remarks || null,
        source: nextSource,
        isManualOverride: true,
        isLocked: true,
        updatedById: ctx.userId,
        updateReason: parsed.reason || "Updated by Super Admin",
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ATTENDANCE",
      action: "UPDATE_STAFF_ATTENDANCE",
      entityType: "StaffAttendance",
      entityId: id,
      oldValue: {
        staffId: existing.staffId,
        staffName: existing.staff.fullName,
        targetDate: existing.date.toISOString().slice(0, 10),
        old_status: existing.status,
        old_in_out: `${existing.checkInTime || "—"} / ${existing.checkOutTime || "—"}`,
        source: existing.source,
      },
      newValue: {
        new_status: updated.status,
        new_in_out: `${updated.checkInTime || "—"} / ${updated.checkOutTime || "—"}`,
        reason: parsed.reason || null,
        source: updated.source,
        isManualOverride: true,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: `Updated ${existing.staff.fullName} attendance (protected from biometric overwrite).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("attendance:read");
    if (!isSuperAdminRole(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete staff attendance." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    let reason = "";
    try {
      const body = await req.json();
      if (typeof body?.reason === "string") reason = body.reason.trim();
    } catch {
      // Allow empty body
    }

    const existing = await db.staffAttendance.findUnique({
      where: { id },
      include: { staff: { select: { fullName: true, employeeCode: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Staff attendance record not found." }, { status: 404 });
    }

    await db.staffAttendance.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ATTENDANCE",
      action: "DELETE_STAFF_ATTENDANCE",
      entityType: "StaffAttendance",
      entityId: id,
      oldValue: {
        staffId: existing.staffId,
        staffName: existing.staff.fullName,
        targetDate: existing.date.toISOString().slice(0, 10),
        status: existing.status,
        inOut: `${existing.checkInTime || "—"} / ${existing.checkOutTime || "—"}`,
      },
      newValue: { deleted: true, reason: reason || null },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Deleted staff attendance for ${existing.staff.fullName}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
