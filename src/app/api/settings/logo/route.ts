import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  deletePrivateObject,
  putPrivateObject,
  validateUploadedImage,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requirePermission("settings:manage");
    const setting = await db.siteSetting.findUnique({
      where: { key: "custom_logo" },
    });
    return NextResponse.json({
      customLogoUrl: setting ? `/api/public/media/site-logo?v=${setting.updatedAt.getTime()}` : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("settings:manage");
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please choose a logo image (JPG/PNG/WEBP)." }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedImage(buf, file.type);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const key = `branding/logo-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
    const stored = await putPrivateObject(key, buf, file.type);

    const previous = await db.siteSetting.findUnique({ where: { key: "custom_logo" } });
    const saved = await db.siteSetting.upsert({
      where: { key: "custom_logo" },
      create: {
        key: "custom_logo",
        value: stored.storageKey,
        mimeType: file.type,
        driver: stored.driver,
      },
      update: {
        value: stored.storageKey,
        mimeType: file.type,
        driver: stored.driver,
      },
    });

    if (previous) {
      await deletePrivateObject(previous.driver || "blob", previous.value);
    }

    await writeAuditLog({
      ctx,
      module: "SETTINGS",
      action: "UPDATE_CUSTOM_LOGO",
      entityType: "SiteSetting",
      entityId: saved.id,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      customLogoUrl: `/api/public/media/site-logo?v=${saved.updatedAt.getTime()}`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const ctx = await requirePermission("settings:manage");
    const existing = await db.siteSetting.findUnique({ where: { key: "custom_logo" } });
    if (existing) {
      await db.siteSetting.delete({ where: { key: "custom_logo" } });
      await deletePrivateObject(existing.driver || "blob", existing.value);
    }
    await writeAuditLog({
      ctx,
      module: "SETTINGS",
      action: "RESET_CUSTOM_LOGO",
      entityType: "SiteSetting",
      entityId: "custom_logo",
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
