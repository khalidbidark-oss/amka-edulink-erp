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
        { error: "Forbidden: Only Super Admin can edit or change student attendance records." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.attendanceRecord.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, fullName: true, enrollmentNo: true } },
        session: { select: { date: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Student attendance record not found." }, { status: 404 });
    }

    const parsed = updateSchema.parse(await req.json());
    const nextSource =
      existing.source === "BIOMETRIC" || existing.source === "BIOMETRIC_EDITED"
        ? "BIOMETRIC_EDITED"
        : "MANUAL";
    const updated = await db.attendanceRecord.update({
      where: { id },
      data: {
        status: parsed.status,
        remarks: parsed.remarks || null,
        isManualOverride: true,
        source: nextSource,
        updatedById: ctx.userId,
        updateReason: parsed.reason || "Updated by Super Admin",
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ATTENDANCE",
      action: "UPDATE_STUDENT_ATTENDANCE",
      entityType: "AttendanceRecord",
      entityId: id,
      oldValue: {
        studentId: existing.studentId,
        studentName: existing.student.fullName,
        targetDate: existing.session.date.toISOString().slice(0, 10),
        old_status: existing.status,
      },
      newValue: {
        new_status: updated.status,
        reason: parsed.reason || null,
        isManualOverride: true,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: `Updated ${existing.student.fullName}'s attendance to ${updated.status}.`,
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
        { error: "Forbidden: Only Super Admin can delete student attendance records." },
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

    const existing = await db.attendanceRecord.findUnique({
      where: { id },
      include: {
        student: { select: { fullName: true, enrollmentNo: true } },
        session: { select: { date: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Student attendance record not found." }, { status: 404 });
    }

    await db.attendanceRecord.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ATTENDANCE",
      action: "DELETE_STUDENT_ATTENDANCE",
      entityType: "AttendanceRecord",
      entityId: id,
      oldValue: {
        studentId: existing.studentId,
        studentName: existing.student.fullName,
        targetDate: existing.session.date.toISOString().slice(0, 10),
        status: existing.status,
      },
      newValue: { deleted: true, reason: reason || null },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Deleted attendance record for ${existing.student.fullName}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
