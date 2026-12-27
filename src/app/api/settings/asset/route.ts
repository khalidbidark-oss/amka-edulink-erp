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
  type AssetSlot,
  SITE_SETTING_KEYS,
  validateBrandingImage,
} from "@/lib/site-settings";

export const dynamic = "force-dynamic";

function isSuperAdmin(role: string) {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

function parseSlot(raw: string | null | undefined): AssetSlot | null {
  if (!raw) return null;
  if (raw in ASSET_SLOT_CONFIG) return raw as AssetSlot;
  return null;
}

/**
 * POST /api/settings/asset (multipart/form-data: slot, file)
 * Uploads a branding asset (logo_light, logo_dark, favicon, hero_banner, og_image).
 * Uses Vercel Blob/S3 when configured and automatically falls back to validated
 * database base64 data URI storage (driver = "db") so uploads NEVER fail silently.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can upload branding assets." },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const slot = parseSlot(String(formData.get("slot") ?? "").trim());
    if (!slot) {
      return NextResponse.json(
        { error: "Invalid asset slot. Use logo_light, logo_dark, favicon, hero_banner, or og_image." },
        { status: 400 }
      );
    }
    const cfg = ASSET_SLOT_CONFIG[slot];

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: `Please select a valid image file for ${cfg.label}.` },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const effectiveMime =
      file.type || (file.name.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "");
    const validation = validateBrandingImage(buf, effectiveMime, {
      maxBytes: cfg.maxBytes,
      allowSvg: cfg.allowSvg,
    });
    if (!validation.valid || !validation.normalizedMime || !validation.ext) {
      return NextResponse.json(
        { error: validation.error || "Invalid image file." },
        { status: 400 }
      );
    }

    const objectKey = `branding/${slot}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${validation.ext}`;
    let storedDriver: string;
    let storedValue: string;

    try {
      const stored = await putPrivateObject(objectKey, buf, validation.normalizedMime);
      storedDriver = stored.driver;
      storedValue = stored.storageKey;
    } catch (storageErr) {
      console.warn(
        `[Branding Asset] Primary storage failed for ${slot}, falling back to DB base64:`,
        storageErr instanceof Error ? storageErr.message : storageErr
      );
      storedDriver = "db";
      storedValue = `data:${validation.normalizedMime};base64,${buf.toString("base64")}`;
    }

    const previous = await db.siteSetting.findUnique({ where: { key: cfg.dbKey } });
    const [saved] = await db.$transaction([
      db.siteSetting.upsert({
        where: { key: cfg.dbKey },
        create: {
          key: cfg.dbKey,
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
      action: `UPLOAD_${slot.toUpperCase()}`,
      entityType: "SiteSetting",
      entityId: cfg.dbKey,
      newValue: {
        slot,
        mimeType: validation.normalizedMime,
        sizeBytes: buf.length,
        driver: storedDriver,
      },
      ipAddress: await getRequestIp(),
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/our-faculty");
    revalidatePath("/login");
    revalidatePath("/settings");

    return NextResponse.json({
      success: true,
      slot,
      driver: storedDriver,
      url: `/api/public/media/${cfg.publicSlug}?v=${saved.updatedAt.getTime()}`,
      message: `${cfg.label} uploaded and published live!`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * DELETE /api/settings/asset?slot=logo_light
 */
export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can remove branding assets." },
        { status: 403 }
      );
    }

    const slot = parseSlot(req.nextUrl.searchParams.get("slot"));
    if (!slot) {
      return NextResponse.json({ error: "Invalid asset slot." }, { status: 400 });
    }
    const cfg = ASSET_SLOT_CONFIG[slot];

    const existing = await db.siteSetting.findUnique({ where: { key: cfg.dbKey } });
    if (existing) {
      await db.siteSetting.delete({ where: { key: cfg.dbKey } });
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
      action: `RESET_${slot.toUpperCase()}`,
      entityType: "SiteSetting",
      entityId: cfg.dbKey,
      ipAddress: await getRequestIp(),
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/our-faculty");
    revalidatePath("/login");
    revalidatePath("/settings");

    return NextResponse.json({
      success: true,
      slot,
      message: `${cfg.label} reset to default.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
