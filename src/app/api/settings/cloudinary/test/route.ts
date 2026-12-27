import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret } from "@/lib/crypto";
import { CLOUDINARY_KEYS, configureCloudinaryInstance } from "@/lib/cloudinary-ai";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can test Cloudinary connection." },
        { status: 403 }
      );
    }

    let cloudName = "";
    let apiKey = "";
    let apiSecret = "";
    try {
      const body = await req.json();
      cloudName = typeof body?.cloudName === "string" ? body.cloudName.trim() : "";
      apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
      apiSecret = typeof body?.apiSecret === "string" ? body.apiSecret.trim() : "";
    } catch { /* empty */ }

    if (!cloudName || !apiKey || !apiSecret) {
      const rows = await db.siteSetting.findMany({
        where: { key: { in: Object.values(CLOUDINARY_KEYS) } },
      });
      const map = new Map(rows.map((r) => [r.key, r.value]));
      cloudName = cloudName || map.get(CLOUDINARY_KEYS.cloudName) || process.env.CLOUDINARY_CLOUD_NAME || "";
      apiKey = apiKey || map.get(CLOUDINARY_KEYS.apiKey) || process.env.CLOUDINARY_API_KEY || "";
      if (!apiSecret) {
        const enc = map.get(CLOUDINARY_KEYS.apiSecretEncrypted);
        if (enc) apiSecret = decryptSecret(enc);
        else apiSecret = process.env.CLOUDINARY_API_SECRET || "";
      }
    }

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "Enter Cloud Name, API Key, and API Secret before testing." },
        { status: 400 }
      );
    }

    const cld = configureCloudinaryInstance({ cloudName, apiKey, apiSecret });
    const ping = await cld.api.ping();
    if (ping?.status !== "ok") {
      return NextResponse.json(
        { error: "Cloudinary ping did not return ok. Check credentials." },
        { status: 400 }
      );
    }

    let plan = "Free";
    let creditsUsed: number | null = null;
    let creditsLimit: number | null = null;
    let storageMb: number | null = null;
    try {
      const usage = await cld.api.usage();
      plan = usage?.plan || "Free";
      creditsUsed = typeof usage?.credits?.usage === "number" ? Math.round(usage.credits.usage * 100) / 100 : null;
      creditsLimit = typeof usage?.credits?.limit === "number" ? usage.credits.limit : null;
      storageMb = typeof usage?.storage?.usage === "number" ? Math.round((usage.storage.usage / (1024 * 1024)) * 100) / 100 : null;
    } catch {
      // Usage API optional — ping already verified valid credentials
    }

    return NextResponse.json({
      success: true,
      connected: true,
      cloudName,
      plan,
      creditsUsed,
      creditsLimit,
      storageMb,
      message:
        creditsLimit !== null && creditsUsed !== null
          ? `Connected ✓ — Plan: ${plan} | Credits Used: ${creditsUsed} / ${creditsLimit}`
          : `Connected ✓ — Plan: ${plan}`,
    });
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      ("status" in err || (err as { name?: string }).name === "AuthError" || (err as { name?: string }).name === "TenantAccessError")
    ) {
      return handleApiError(err);
    }
    const msg =
      (err as { error?: { message?: string }; message?: string })?.error?.message ||
      (err as { message?: string })?.message ||
      "Invalid Cloudinary credentials or network error.";
    return NextResponse.json({ error: msg, connected: false }, { status: 400 });
  }
}
