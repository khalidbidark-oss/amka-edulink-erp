import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  PLATFORM_NEW_TAB_SETTING_KEY,
  resolveUserNavigation,
} from "@/lib/navigation-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireAuth();
    const payload = await resolveUserNavigation(ctx);
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const updateNavPrefSchema = z.object({
  defaultOpenInNewTab: z.boolean(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    const parsed = updateNavPrefSchema.parse(await req.json());
    await db.siteSetting.upsert({
      where: { key: PLATFORM_NEW_TAB_SETTING_KEY },
      update: { value: parsed.defaultOpenInNewTab ? "true" : "false" },
      create: {
        key: PLATFORM_NEW_TAB_SETTING_KEY,
        value: parsed.defaultOpenInNewTab ? "true" : "false",
      },
    });
    await writeAuditLog({
      ctx,
      module: "master_control",
      action: "UPDATE_NEW_TAB_DEFAULT",
      entityType: "SiteSetting",
      entityId: PLATFORM_NEW_TAB_SETTING_KEY,
      ipAddress: await getRequestIp(),
      newValue: { defaultOpenInNewTab: parsed.defaultOpenInNewTab },
    });
    return NextResponse.json({ defaultOpenInNewTab: parsed.defaultOpenInNewTab });
  } catch (error) {
    return handleApiError(error);
  }
}
