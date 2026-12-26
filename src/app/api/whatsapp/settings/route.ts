import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptSecret } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { whatsappSettingsSchema } from "@/lib/validators/phase7";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const rows = await db.whatsAppSetting.findMany({
      where,
      include: { college: { select: { id: true, code: true, name: true } } },
    });

    // NEVER return encrypted or raw access tokens to frontend
    const data = rows.map((s) => ({
      id: s.id,
      collegeId: s.collegeId,
      college: s.college,
      phoneNumberId: s.phoneNumberId,
      businessAccountId: s.businessAccountId,
      hasAccessToken: Boolean(s.accessTokenEncrypted),
      isEnabled: s.isEnabled,
      testMode: s.testMode,
    }));

    return NextResponse.json({
      data,
      envMode: process.env.WHATSAPP_MODE ?? "mock",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:manage");
    const body = await req.json();
    const parsed = whatsappSettingsSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const encToken = parsed.accessToken ? encryptSecret(parsed.accessToken) : undefined;

    const upserted = await db.whatsAppSetting.upsert({
      where: { collegeId },
      update: {
        phoneNumberId: parsed.phoneNumberId || null,
        businessAccountId: parsed.businessAccountId || null,
        ...(encToken ? { accessTokenEncrypted: encToken } : {}),
        isEnabled: parsed.isEnabled,
        testMode: parsed.testMode,
      },
      create: {
        collegeId,
        phoneNumberId: parsed.phoneNumberId || null,
        businessAccountId: parsed.businessAccountId || null,
        accessTokenEncrypted: encToken ?? null,
        isEnabled: parsed.isEnabled,
        testMode: parsed.testMode,
      },
      select: { id: true, collegeId: true, isEnabled: true, testMode: true },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "WHATSAPP",
      action: "UPDATE_WHATSAPP_SETTINGS",
      entityType: "WhatsAppSetting",
      entityId: upserted.id,
      newValue: { isEnabled: upserted.isEnabled, testMode: upserted.testMode, tokenUpdated: Boolean(encToken) },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: upserted });
  } catch (err) {
    return handleApiError(err);
  }
}
