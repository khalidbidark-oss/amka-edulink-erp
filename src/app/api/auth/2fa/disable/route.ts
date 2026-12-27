import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth, verifyPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret } from "@/lib/crypto";
import {
  clearTrustedDeviceCookie,
  consumeBackupCode,
  parseStoredBackupCodes,
  verifyTotpCode,
} from "@/lib/two-factor";

export const dynamic = "force-dynamic";

const disableSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  code: z.string().trim().min(6, "Enter your 6-digit code or backup recovery code").max(32),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const parsed = disableSchema.parse(await req.json());

    const [user, setting] = await Promise.all([
      db.user.findUnique({
        where: { id: ctx.userId },
        select: { id: true, passwordHash: true },
      }),
      db.userTwoFaSetting.findUnique({
        where: { userId: ctx.userId },
      }),
    ]);

    if (!user || !(await verifyPassword(parsed.currentPassword, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }
    if (!setting?.twoFaEnabled) {
      return NextResponse.json({ error: "2-Step Verification is already disabled." }, { status: 400 });
    }

    let verified = false;
    let usedBackup = false;

    if (setting.twoFaMethod === "AUTHENTICATOR_APP" && setting.totpSecretEncrypted) {
      const secret = decryptSecret(setting.totpSecretEncrypted);
      if (verifyTotpCode(secret, parsed.code)) {
        verified = true;
      }
    }

    if (!verified) {
      const backupRes = consumeBackupCode(
        parseStoredBackupCodes(setting.backupCodesHashed),
        parsed.code
      );
      if (backupRes) {
        verified = true;
        usedBackup = true;
      }
    }

    if (!verified) {
      return NextResponse.json(
        { error: "Invalid 6-digit Authenticator code or unused backup recovery code." },
        { status: 400 }
      );
    }

    await db.$transaction([
      db.userTwoFaSetting.update({
        where: { userId: ctx.userId },
        data: {
          twoFaEnabled: false,
          totpSecretEncrypted: null,
          pendingTotpSecretEncrypted: null,
          backupCodesHashed: [],
          twoFaEnabledAt: null,
        },
      }),
      db.userTrustedDevice.deleteMany({ where: { userId: ctx.userId } }),
      db.emailOtpChallenge.updateMany({
        where: { userId: ctx.userId, used: false },
        data: { used: true },
      }),
    ]);

    await writeAuditLog({
      ctx,
      collegeId: ctx.collegeId,
      module: "AUTH",
      action: "2FA_DISABLED",
      entityType: "UserTwoFaSetting",
      entityId: ctx.userId,
      newValue: { verifiedWithBackupCode: usedBackup },
      ipAddress: await getRequestIp(),
    });

    const res = NextResponse.json({
      success: true,
      enabled: false,
      message: "2-Step Verification disabled and all trusted devices cleared.",
    });
    clearTrustedDeviceCookie(res);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
