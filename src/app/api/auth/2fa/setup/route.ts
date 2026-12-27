import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { encryptSecret } from "@/lib/crypto";
import {
  buildOtpAuthUri,
  formatManualKey,
  generateQrDataUrl,
  generateTotpSecret,
  isTwoFaEligibleRole,
} from "@/lib/two-factor";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/2fa/setup
 * Generates a new RFC 6238 TOTP secret, encrypts it with AES-256-GCM into
 * pendingTotpSecretEncrypted (does NOT turn on 2FA yet until Step 2 verifies),
 * and returns the scannable QR data URL + formatted manual setup key.
 */
export async function POST() {
  try {
    const ctx = await requireAuth();
    if (!isTwoFaEligibleRole(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: 2-Step Verification setup is available for Super Admin and College Admin accounts." },
        { status: 403 }
      );
    }

    const secret = generateTotpSecret();
    const issuer = ctx.role === "SUPER_ADMIN" ? "AMKA EduLink HQ" : "AMKA EduLink";
    const otpauthUri = buildOtpAuthUri({
      secret,
      accountEmail: ctx.email,
      issuer,
    });
    const qrDataUrl = await generateQrDataUrl(otpauthUri);
    const encryptedPending = encryptSecret(secret);

    await db.userTwoFaSetting.upsert({
      where: { userId: ctx.userId },
      create: {
        userId: ctx.userId,
        twoFaEnabled: false,
        twoFaMethod: "AUTHENTICATOR_APP",
        pendingTotpSecretEncrypted: encryptedPending,
      },
      update: {
        pendingTotpSecretEncrypted: encryptedPending,
      },
    });

    return NextResponse.json({
      qrDataUrl,
      manualKey: formatManualKey(secret),
      issuer,
      account: ctx.email,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
