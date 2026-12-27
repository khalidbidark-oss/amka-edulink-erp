import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { deletePrivateObject, putPrivateObject } from "@/lib/storage";
import {
  ASSET_SLOT_CONFIG,
  SITE_SETTING_KEYS,
  validateBrandingImage,
} from "@/lib/site-settings";

export const dynamic = "force-dynamic";

function isSuperAdmin(role: string) {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can manage logo settings." },
        { status: 403 }
      );
    }
    const setting = await db.siteSetting.findUnique({
      where: { key: "custom_logo" },
    });
    return NextResponse.json(
      {
        customLogoUrl: setting
          ? `/api/public/media/site-logo?v=${setting.updatedAt.getTime()}`
          : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can upload the site logo." },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please choose a logo image (PNG, JPG, WEBP, or SVG)." },
        { status: 400 }
      );
    }

    const cfg = ASSET_SLOT_CONFIG.logo_light;
    const buf = Buffer.from(await file.arrayBuffer());
    const effectiveMime =
      file.type || (file.name.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "");
    const validation = validateBrandingImage(buf, effectiveMime, {
      maxBytes: cfg.maxBytes,
      allowSvg: true,
    });
    if (!validation.valid || !validation.normalizedMime || !validation.ext) {
      return NextResponse.json(
        { error: validation.error || "Invalid logo image." },
        { status: 400 }
      );
    }

    const key = `branding/logo-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${validation.ext}`;
    let storedDriver: string;
    let storedValue: string;

    try {
      const stored = await putPrivateObject(key, buf, validation.normalizedMime);
      storedDriver = stored.driver;
      storedValue = stored.storageKey;
    } catch (storageErr) {
      console.warn(
        "[Logo Upload] Primary storage unavailable, falling back to DB base64:",
        storageErr instanceof Error ? storageErr.message : storageErr
      );
      storedDriver = "db";
      storedValue = `data:${validation.normalizedMime};base64,${buf.toString("base64")}`;
    }

    const previous = await db.siteSetting.findUnique({ where: { key: "custom_logo" } });
    const [saved] = await db.$transaction([
      db.siteSetting.upsert({
        where: { key: "custom_logo" },
        create: {
          key: "custom_logo",
          value: storedValue,
          mimeType: validation.normalizedMime,
          driver: storedDriver,
        },
        update: {
          value: storedValue,
          mimeType: validation.normalizedMime,
          driver: storedDriver,
        },
      }),
      db.siteSetting.upsert({
        where: { key: SITE_SETTING_KEYS.updatedBy },
        create: {
          key: SITE_SETTING_KEYS.updatedBy,
          value: ctx.fullName || ctx.email || "Super Admin",
          driver: "text",
        },
        update: { value: ctx.fullName || ctx.email || "Super Admin" },
      }),
    ]);

    if (previous && previous.driver && previous.driver !== "db" && previous.driver !== "text") {
      await deletePrivateObject(previous.driver, previous.value);
    }

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "SETTINGS",
      action: "UPDATE_CUSTOM_LOGO",
      entityType: "SiteSetting",
      entityId: saved.id,
      newValue: { mimeType: validation.normalizedMime, driver: storedDriver, sizeBytes: buf.length },
      ipAddress: await getRequestIp(),
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/our-faculty");
    revalidatePath("/login");
    revalidatePath("/settings");

    return NextResponse.json({
      success: true,
      driver: storedDriver,
      customLogoUrl: `/api/public/media/site-logo?v=${saved.updatedAt.getTime()}`,
      message: "Custom logo uploaded and synced across the website and ERP!",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can reset the site logo." },
        { status: 403 }
      );
    }

    const existing = await db.siteSetting.findUnique({ where: { key: "custom_logo" } });
    if (existing) {
      await db.siteSetting.delete({ where: { key: "custom_logo" } });
      if (existing.driver && existing.driver !== "db" && existing.driver !== "text") {
        await deletePrivateObject(existing.driver, existing.value);
      }
    }

    await db.siteSetting.upsert({
      where: { key: SITE_SETTING_KEYS.updatedBy },
      create: {
        key: SITE_SETTING_KEYS.updatedBy,
        value: ctx.fullName || ctx.email || "Super Admin",
        driver: "text",
      },
      update: { value: ctx.fullName || ctx.email || "Super Admin" },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "SETTINGS",
      action: "RESET_CUSTOM_LOGO",
      entityType: "SiteSetting",
      entityId: "custom_logo",
      ipAddress: await getRequestIp(),
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/our-faculty");
    revalidatePath("/login");
    revalidatePath("/settings");

    return NextResponse.json({
      success: true,
      message: "Restored official default AMKA EduLink SVG logo.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
