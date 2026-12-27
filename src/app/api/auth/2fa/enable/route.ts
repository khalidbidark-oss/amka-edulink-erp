import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret, hashToken, safeEqual } from "@/lib/crypto";
import { isSmtpConfigured } from "@/lib/mailer";
import {
  generateBackupCodes,
  isTwoFaEligibleRole,
  MAX_2FA_ATTEMPTS,
  verifyTotpCode,
} from "@/lib/two-factor";

export const dynamic = "force-dynamic";

const enableSchema = z.object({
  method: z.enum(["AUTHENTICATOR_APP", "EMAIL_OTP"]).default("AUTHENTICATOR_APP"),
  code: z.string().trim().min(6, "Enter the 6-digit verification code").max(12),
  challengeId: z.string().trim().optional(),
});

/**
 * POST /api/auth/2fa/enable
 * Strictly verifies the live 6-digit code BEFORE enabling twoFaEnabled = true.
 * Generates 8 single-use backup recovery codes, stores SHA-256 hashes in DB,
 * and returns the plaintext codes ONCE for the user to copy/download.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isTwoFaEligibleRole(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: 2-Step Verification setup is available for Super Admin and College Admin accounts." },
        { status: 403 }
      );
    }

    const parsed = enableSchema.parse(await req.json());
    const cleanCode = parsed.code.replace(/\D/g, "");
    if (!/^\d{6}$/.test(cleanCode)) {
      return NextResponse.json(
        { error: "Please enter a valid 6-digit numeric code." },
        { status: 400 }
      );
    }

    const setting = await db.userTwoFaSetting.findUnique({
      where: { userId: ctx.userId },
    });

    if (parsed.method === "EMAIL_OTP") {
      if (!isSmtpConfigured()) {
        return NextResponse.json(
          { error: "SMTP is not configured on this server. Use Authenticator App instead." },
          { status: 400 }
        );
      }
      if (!parsed.challengeId) {
        return NextResponse.json(
          { error: "Request a verification email code first." },
          { status: 400 }
        );
      }
      const ch = await db.emailOtpChallenge.findFirst({
        where: {
          id: parsed.challengeId,
          userId: ctx.userId,
          used: false,
          expiresAt: { gt: new Date() },
        },
      });
      if (!ch) {
        return NextResponse.json(
          { error: "Email verification code expired or invalid. Please request a new code." },
          { status: 400 }
        );
      }
      if (ch.attempts >= MAX_2FA_ATTEMPTS) {
        await db.emailOtpChallenge.update({ where: { id: ch.id }, data: { used: true } });
        return NextResponse.json(
          { error: "Too many wrong attempts. Request a new code." },
          { status: 429 }
        );
      }
      const expected = hashToken(`setup-email:${ch.id}:${cleanCode}`);
      if (!safeEqual(ch.otpHash, expected)) {
        await db.emailOtpChallenge.update({
          where: { id: ch.id },
          data: { attempts: { increment: 1 } },
        });
        return NextResponse.json({ error: "Incorrect 6-digit email code." }, { status: 400 });
      }
      await db.emailOtpChallenge.update({ where: { id: ch.id }, data: { used: true } });
    } else {
      if (!setting?.pendingTotpSecretEncrypted) {
        return NextResponse.json(
          { error: "Start Authenticator App setup first to generate your QR code." },
          { status: 400 }
        );
      }
      const pendingSecret = decryptSecret(setting.pendingTotpSecretEncrypted);
      if (!verifyTotpCode(pendingSecret, cleanCode)) {
        return NextResponse.json(
          { error: "Incorrect 6-digit code. Check the current code in your Authenticator app and phone time." },
          { status: 400 }
        );
      }
    }

    const { plainCodes, hashedCodes } = generateBackupCodes(8);
    const enabledAt = new Date();

    await db.userTwoFaSetting.upsert({
      where: { userId: ctx.userId },
      create: {
        userId: ctx.userId,
        twoFaEnabled: true,
        twoFaMethod: parsed.method,
        totpSecretEncrypted:
          parsed.method === "AUTHENTICATOR_APP" ? setting?.pendingTotpSecretEncrypted ?? null : null,
        pendingTotpSecretEncrypted: null,
        backupCodesHashed: hashedCodes as unknown as object,
        twoFaEnabledAt: enabledAt,
      },
      update: {
        twoFaEnabled: true,
        twoFaMethod: parsed.method,
        totpSecretEncrypted:
          parsed.method === "AUTHENTICATOR_APP"
            ? setting?.pendingTotpSecretEncrypted ?? setting?.totpSecretEncrypted ?? null
            : null,
        pendingTotpSecretEncrypted: null,
        backupCodesHashed: hashedCodes as unknown as object,
        twoFaEnabledAt: enabledAt,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: ctx.collegeId,
      module: "AUTH",
      action: "2FA_ENABLED",
      entityType: "UserTwoFaSetting",
      entityId: ctx.userId,
      newValue: { method: parsed.method, backupCodesGenerated: plainCodes.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      enabled: true,
      method: parsed.method,
      enabledAt: enabledAt.toISOString(),
      backupCodes: plainCodes,
      message: "2-Step Verification is now ACTIVE! Save your 8 backup recovery codes safely.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
