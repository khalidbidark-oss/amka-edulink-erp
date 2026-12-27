import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  attachSessionCookie,
  createSession,
  getRequestIp,
  getRequestUserAgent,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret, safeEqual } from "@/lib/crypto";
import {
  getFirstAccessibleRoute,
  resolveEffectiveModules,
} from "@/lib/module-access";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachTrustedDeviceCookie,
  clearPending2FaCookie,
  consumeBackupCode,
  createRawTrustedDeviceToken,
  hashEmailOtpChallengeKey,
  hashTotpChallengeToken,
  MAX_2FA_ATTEMPTS,
  parseDeviceLabel,
  parseStoredBackupCodes,
  PENDING_2FA_COOKIE_NAME,
  TRUSTED_DEVICE_TTL_DAYS,
  verifyTotpCode,
} from "@/lib/two-factor";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  code: z.string().trim().min(6, "Enter the 6-digit code or backup recovery code").max(32),
  useBackupCode: z.boolean().optional().default(false),
  trustDevice: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const ip = await getRequestIp();
    const rate = await checkRateLimit(`verify-2fa:${ip}`, 20, 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const cookieStore = await cookies();
    const pendingRaw = cookieStore.get(PENDING_2FA_COOKIE_NAME)?.value ?? "";
    const parts = pendingRaw.split(":");
    if (parts.length !== 3) {
      return NextResponse.json(
        { error: "Your verification session expired. Please sign in again." },
        { status: 401 }
      );
    }

    const method = parts[0] as "AUTHENTICATOR_APP" | "EMAIL_OTP";
    const challengeId = parts[1];
    const rawToken = parts[2];
    if (!challengeId || !rawToken || rawToken.length < 32) {
      return NextResponse.json(
        { error: "Invalid verification session. Please sign in again." },
        { status: 401 }
      );
    }

    const parsed = verifySchema.parse(await req.json());

    // Locate the exact server-side challenge bound to this cookie
    const challenge = await db.emailOtpChallenge.findUnique({
      where: { id: challengeId },
      include: {
        user: {
          include: {
            college: { select: { id: true, name: true, code: true, isActive: true } },
            twoFaSetting: true,
          },
        },
      },
    });

    if (!challenge || challenge.used || challenge.expiresAt <= new Date()) {
      const res = NextResponse.json(
        { error: "Verification code expired or invalid. Please sign in again." },
        { status: 401 }
      );
      clearPending2FaCookie(res);
      return res;
    }

    // For TOTP challenges, also verify the opaque rawToken matches the stored hash
    if (method === "AUTHENTICATOR_APP") {
      if (!safeEqual(challenge.otpHash, hashTotpChallengeToken(rawToken))) {
        const res = NextResponse.json(
          { error: "Invalid verification session. Please sign in again." },
          { status: 401 }
        );
        clearPending2FaCookie(res);
        return res;
      }
    }

    if (challenge.attempts >= MAX_2FA_ATTEMPTS) {
      await db.emailOtpChallenge.update({ where: { id: challenge.id }, data: { used: true } });
      await writeAuditLog({
        collegeId: challenge.user.collegeId,
        actorUserId: challenge.user.id,
        actorEmail: challenge.user.email,
        actorRole: challenge.user.role,
        module: "AUTH",
        action: "2FA_LOGIN_FAILED",
        entityType: "User",
        entityId: challenge.user.id,
        newValue: { reason: "max_attempts_exceeded", method },
        ipAddress: ip,
      });
      const res = NextResponse.json(
        { error: "Maximum 5 failed attempts reached. Please sign in again." },
        { status: 429 }
      );
      clearPending2FaCookie(res);
      return res;
    }

    const user = challenge.user;
    const setting = user.twoFaSetting;
    if (!user.isActive || !setting?.twoFaEnabled) {
      const res = NextResponse.json(
        { error: "Account or 2FA state changed. Please sign in again." },
        { status: 401 }
      );
      clearPending2FaCookie(res);
      return res;
    }

    let verified = false;
    let usedBackupCode = false;
    let updatedBackupCodes: ReturnType<typeof parseStoredBackupCodes> | null = null;
    let remainingBackupCodes = 0;

    if (parsed.useBackupCode) {
      const stored = parseStoredBackupCodes(setting.backupCodesHashed);
      const consumed = consumeBackupCode(stored, parsed.code);
      if (consumed) {
        verified = true;
        usedBackupCode = true;
        updatedBackupCodes = consumed.updated;
        remainingBackupCodes = consumed.remaining;
      }
    } else if (method === "AUTHENTICATOR_APP" && setting.totpSecretEncrypted) {
      const secret = decryptSecret(setting.totpSecretEncrypted);
      if (verifyTotpCode(secret, parsed.code)) {
        verified = true;
      }
    } else if (method === "EMAIL_OTP") {
      const expected = hashEmailOtpChallengeKey(rawToken, parsed.code.replace(/\D/g, ""));
      if (safeEqual(challenge.otpHash, expected)) {
        verified = true;
      }
    }

    if (!verified) {
      const nextAttempts = challenge.attempts + 1;
      const exhausted = nextAttempts >= MAX_2FA_ATTEMPTS;
      await db.emailOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: nextAttempts, used: exhausted },
      });

      await writeAuditLog({
        collegeId: user.collegeId,
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        module: "AUTH",
        action: "2FA_LOGIN_FAILED",
        entityType: "User",
        entityId: user.id,
        newValue: { attempt: nextAttempts, exhausted, usedBackupCode: parsed.useBackupCode, method },
        ipAddress: ip,
      });

      const res = NextResponse.json(
        {
          error: exhausted
            ? "Too many incorrect codes. Your login challenge has been locked — please sign in again."
            : parsed.useBackupCode
              ? `Invalid or already used backup recovery code (${MAX_2FA_ATTEMPTS - nextAttempts} attempts left).`
              : `Invalid 6-digit verification code (${MAX_2FA_ATTEMPTS - nextAttempts} attempts left).`,
        },
        { status: exhausted ? 429 : 401 }
      );
      if (exhausted) clearPending2FaCookie(res);
      return res;
    }

    // Consume challenge atomically (and backup code if used)
    await db.$transaction(async (tx) => {
      await tx.emailOtpChallenge.update({
        where: { id: challenge.id },
        data: { used: true },
      });
      if (usedBackupCode && updatedBackupCodes) {
        await tx.userTwoFaSetting.update({
          where: { userId: user.id },
          data: { backupCodesHashed: updatedBackupCodes as unknown as object },
        });
      }
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
    });

    const { rawToken: sessionToken, expiresAt: sessionExpires } = await createSession(user.id);

    let trustedCookie: { rawToken: string; expiresAt: Date } | null = null;
    if (parsed.trustDevice) {
      const { rawToken: devRaw, tokenHash: devHash } = createRawTrustedDeviceToken();
      const devExpires = new Date(Date.now() + TRUSTED_DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000);
      const ua = await getRequestUserAgent();
      await db.userTrustedDevice.create({
        data: {
          userId: user.id,
          deviceTokenHash: devHash,
          deviceLabel: parseDeviceLabel(ua),
          ipAddress: ip,
          expiresAt: devExpires,
        },
      });
      trustedCookie = { rawToken: devRaw, expiresAt: devExpires };
    }

    if (usedBackupCode) {
      await writeAuditLog({
        collegeId: user.collegeId,
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        module: "AUTH",
        action: "2FA_BACKUP_CODE_USED",
        entityType: "UserTwoFaSetting",
        entityId: user.id,
        newValue: { remainingBackupCodes },
        ipAddress: ip,
      });
    }

    await writeAuditLog({
      collegeId: user.collegeId,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      module: "AUTH",
      action: "2FA_LOGIN_SUCCESS",
      entityType: "User",
      entityId: user.id,
      newValue: { method, usedBackupCode, trustedDeviceAdded: Boolean(trustedCookie) },
      ipAddress: ip,
    });

    const effectiveModules = resolveEffectiveModules(user.role, user.assignedModules);
    const redirectTo = getFirstAccessibleRoute(user.role, effectiveModules);

    const res = NextResponse.json({
      redirectTo,
      user: {
        id: user.id,
        fullName: user.fullName,
        workTitle: user.workTitle ?? null,
        email: user.email,
        role: user.role,
        collegeId: user.collegeId,
        collegeName: user.college?.name ?? null,
        collegeCode: user.college?.code ?? null,
        effectiveModules,
        firstAccessibleRoute: redirectTo,
      },
      usedBackupCode,
      remainingBackupCodes: usedBackupCode ? remainingBackupCodes : undefined,
    });
    clearPending2FaCookie(res);
    attachSessionCookie(res, sessionToken, sessionExpires);
    if (trustedCookie) {
      attachTrustedDeviceCookie(res, trustedCookie.rawToken, trustedCookie.expiresAt);
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
