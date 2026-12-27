import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

function isSuperAdmin(role: string) {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can access login settings." },
        { status: 403 }
      );
    }
    const row = await db.siteSetting.findUnique({
      where: { key: "login_dropdown_mode" },
      select: { value: true },
    });
    return NextResponse.json(
      { mode: row?.value === "ROLES" ? "ROLES" : "WORKERS" },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const schema = z.object({
  mode: z.enum(["WORKERS", "ROLES"]),
});

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can change login dropdown mode." },
        { status: 403 }
      );
    }
    const parsed = schema.parse(await req.json());
    await db.siteSetting.upsert({
      where: { key: "login_dropdown_mode" },
      create: { key: "login_dropdown_mode", value: parsed.mode, driver: "text" },
      update: { value: parsed.mode },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "USERS",
      action: "UPDATE_LOGIN_DROPDOWN_MODE",
      entityType: "SiteSetting",
      entityId: "login_dropdown_mode",
      newValue: { mode: parsed.mode },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      mode: parsed.mode,
      message:
        parsed.mode === "WORKERS"
          ? "Login dropdown set to Assigned Workers (Name + Role)."
          : "Login dropdown set to Active Assigned Roles Only.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
