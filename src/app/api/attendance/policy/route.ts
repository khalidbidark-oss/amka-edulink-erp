import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  ATTENDANCE_POLICY_KEY,
  getAttendanceEntryMode,
  isSuperAdminRole,
} from "@/lib/attendance-policy";

export const dynamic = "force-dynamic";

const schema = z.object({
  mode: z.enum(["SUPER_ADMIN_ONLY", "ALLOW_INITIAL_STUDENT_SUBMIT"]),
});

export async function GET() {
  try {
    await requirePermission("attendance:read");
    const mode = await getAttendanceEntryMode();
    return NextResponse.json({ mode }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    if (!isSuperAdminRole(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can change attendance lock policy." },
        { status: 403 }
      );
    }

    const parsed = schema.parse(await req.json());
    const prev = await getAttendanceEntryMode();

    await db.siteSetting.upsert({
      where: { key: ATTENDANCE_POLICY_KEY },
      update: { value: parsed.mode },
      create: { key: ATTENDANCE_POLICY_KEY, value: parsed.mode },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "ATTENDANCE",
      action: "UPDATE_ATTENDANCE_POLICY",
      entityType: "SiteSetting",
      entityId: ATTENDANCE_POLICY_KEY,
      oldValue: { mode: prev },
      newValue: { mode: parsed.mode },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      mode: parsed.mode,
      message:
        parsed.mode === "SUPER_ADMIN_ONLY"
          ? "Strict mode enabled: Only Super Admin can mark or update Staff & Student attendance."
          : "Option B enabled: Faculty/Admin can submit initial unmarked Student attendance once (auto-locked immediately). Staff attendance & all updates remain Super Admin-only.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
