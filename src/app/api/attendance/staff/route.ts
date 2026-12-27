import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { staffAttendanceSchema } from "@/lib/validators/phase4";
import { isSuperAdminRole } from "@/lib/attendance-policy";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const dateParam = req.nextUrl.searchParams.get("date")?.trim();

    const data = await db.staffAttendance.findMany({
      where: {
        ...where,
        ...(dateParam ? { date: new Date(`${dateParam}T00:00:00.000Z`) } : {}),
      },
      orderBy: [{ date: "desc" }, { staff: { fullName: "asc" } }],
      take: 200,
      include: {
        college: { select: { code: true, name: true } },
        staff: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            salutation: true,
            department: true,
            designation: true,
          },
        },
      },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * POST /api/attendance/staff
 * STRICTLY SUPER_ADMIN ONLY — manual staff attendance entry & overrides.
 * All other roles receive 403 Forbidden.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    if (!isSuperAdminRole(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can enter or modify manual attendance." },
        { status: 403 }
      );
    }

    const parsed = staffAttendanceSchema.parse(await req.json());
    const targetDate = new Date(`${parsed.date}T00:00:00.000Z`);
    const ipAddress = await getRequestIp();

    const fallbackCollege = await db.college.findFirst({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true },
    });

    const staffIds = parsed.entries.map((e) => e.staffId);
    const [staffRows, existingRows] = await Promise.all([
      db.staffProfile.findMany({
        where: { id: { in: staffIds } },
        select: { id: true, collegeId: true, fullName: true, employeeCode: true },
      }),
      db.staffAttendance.findMany({
        where: { staffId: { in: staffIds }, date: targetDate },
      }),
    ]);

    const staffMap = new Map(staffRows.map((s) => [s.id, s]));
    const existingMap = new Map(existingRows.map((r) => [r.staffId, r]));

    await db.$transaction(async (tx) => {
      for (const entry of parsed.entries) {
        const staff = staffMap.get(entry.staffId);
        if (!staff) continue;
        const resolvedCollegeId =
          parsed.collegeId || staff.collegeId || fallbackCollege?.id;
        if (!resolvedCollegeId) continue;

        const prev = existingMap.get(entry.staffId);
        const nextSource =
          prev?.source === "BIOMETRIC" || prev?.source === "BIOMETRIC_EDITED"
            ? "BIOMETRIC_EDITED"
            : "MANUAL";

        await tx.staffAttendance.upsert({
          where: { staffId_date: { staffId: entry.staffId, date: targetDate } },
          update: {
            status: entry.status,
            checkInTime: entry.checkInTime || null,
            checkOutTime: entry.checkOutTime || null,
            remarks: entry.remarks || null,
            source: nextSource,
            isManualOverride: true,
            isLocked: true,
            updatedById: ctx.userId,
            updateReason: parsed.reason || entry.remarks || "Manual entry by Super Admin",
          },
          create: {
            collegeId: resolvedCollegeId,
            staffId: entry.staffId,
            date: targetDate,
            status: entry.status,
            checkInTime: entry.checkInTime || null,
            checkOutTime: entry.checkOutTime || null,
            remarks: entry.remarks || null,
            source: "MANUAL",
            isManualOverride: true,
            isLocked: true,
            markedById: ctx.userId,
            updatedById: ctx.userId,
            updateReason: parsed.reason || entry.remarks || "Manual entry by Super Admin",
          },
        });
      }
    });

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId || null,
      module: "ATTENDANCE",
      action: "MANUAL_STAFF_ATTENDANCE",
      entityType: "StaffAttendance",
      entityId: parsed.date,
      oldValue: {
        existingCount: existingRows.length,
        previous: existingRows.map((r) => ({
          staffId: r.staffId,
          status: r.status,
          checkInTime: r.checkInTime,
          checkOutTime: r.checkOutTime,
          source: r.source,
        })),
      },
      newValue: {
        targetDate: parsed.date,
        reason: parsed.reason || null,
        entries: parsed.entries.map((e) => ({
          staffId: e.staffId,
          status: e.status,
          checkInTime: e.checkInTime || null,
          checkOutTime: e.checkOutTime || null,
        })),
      },
      ipAddress,
    });

    return NextResponse.json(
      {
        success: true,
        count: parsed.entries.length,
        message: `Saved ${parsed.entries.length} manual staff attendance record(s) (locked & protected from biometric overwrite).`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH() {
  return NextResponse.json(
    { error: "Use PATCH /api/attendance/staff/[id] to update a staff attendance record." },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: "Use DELETE /api/attendance/staff/[id] to delete a staff attendance record." },
    { status: 405 }
  );
}
