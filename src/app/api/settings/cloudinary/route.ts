import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptSecret } from "@/lib/crypto";
import { CLOUDINARY_KEYS, getCloudinaryPublicStatus } from "@/lib/cloudinary-ai";

export const dynamic = "force-dynamic";

function isSuperAdmin(role: string) {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can manage Cloudinary AI settings." },
        { status: 403 }
      );
    }
    const status = await getCloudinaryPublicStatus();
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

const saveSchema = z.object({
  enabled: z.boolean().default(true),
  cloudName: z.string().trim().min(1, "Cloud Name is required").max(100),
  apiKey: z.string().trim().min(1, "API Key is required").max(100),
  apiSecret: z.string().trim().max(200).optional().or(z.literal("")),
  folder: z.string().trim().min(1).max(80).default("amka-edulink"),
  defaultMode: z.enum(["STANDARD_AI", "DEEP_AI_RESTORE"]).default("STANDARD_AI"),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can configure Cloudinary AI settings." },
        { status: 403 }
      );
    }

    const parsed = saveSchema.parse(await req.json());
    const existingSecret = await db.siteSetting.findUnique({
      where: { key: CLOUDINARY_KEYS.apiSecretEncrypted },
    });
    if (!parsed.apiSecret && !existingSecret?.value && !process.env.CLOUDINARY_API_SECRET) {
      return NextResponse.json(
        { error: "API Secret is required on initial setup." },
        { status: 400 }
      );
    }

    const cleanFolder = parsed.folder.replace(/^\/+|\/+$/g, "") || "amka-edulink";

    const upserts: Array<{ key: string; value: string }> = [
      { key: CLOUDINARY_KEYS.enabled, value: parsed.enabled ? "true" : "false" },
      { key: CLOUDINARY_KEYS.cloudName, value: parsed.cloudName },
      { key: CLOUDINARY_KEYS.apiKey, value: parsed.apiKey },
      { key: CLOUDINARY_KEYS.folder, value: cleanFolder },
      { key: CLOUDINARY_KEYS.defaultMode, value: parsed.defaultMode },
    ];
    if (parsed.apiSecret) {
      upserts.push({
        key: CLOUDINARY_KEYS.apiSecretEncrypted,
        value: encryptSecret(parsed.apiSecret),
      });
    }

    await db.$transaction(
      upserts.map((u) =>
        db.siteSetting.upsert({
          where: { key: u.key },
          update: { value: u.value },
          create: { key: u.key, value: u.value },
        })
      )
    );

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "SETTINGS",
      action: "SAVE_CLOUDINARY_SETTINGS",
      entityType: "SiteSetting",
      entityId: "cloudinary",
      newValue: {
        enabled: parsed.enabled,
        cloudName: parsed.cloudName,
        folder: cleanFolder,
        defaultMode: parsed.defaultMode,
        secretUpdated: Boolean(parsed.apiSecret),
      },
      ipAddress: await getRequestIp(),
    });

    const status = await getCloudinaryPublicStatus();
    return NextResponse.json({
      success: true,
      ...status,
      message: parsed.enabled
        ? "Cloudinary AI settings saved & encrypted! True AI photo enhancement is now active."
        : "Cloudinary settings saved (currently disabled — built-in Auto-Clear fallback active).",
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
        { error: "Forbidden: Only Super Admin can disconnect Cloudinary." },
        { status: 403 }
      );
    }

    await db.siteSetting.deleteMany({
      where: { key: { in: Object.values(CLOUDINARY_KEYS) } },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "SETTINGS",
      action: "CLEAR_CLOUDINARY_SETTINGS",
      entityType: "SiteSetting",
      entityId: "cloudinary",
      newValue: { disconnected: true },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: "Cloudinary keys cleared. Built-in Auto-Clear fallback is active.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
