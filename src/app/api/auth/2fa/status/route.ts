import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { hashToken } from "@/lib/crypto";
import { isSmtpConfigured } from "@/lib/mailer";
import {
  isTwoFaEligibleRole,
  parseStoredBackupCodes,
  TRUSTED_DEVICE_COOKIE_NAME,
} from "@/lib/two-factor";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireAuth();
    const eligible = isTwoFaEligibleRole(ctx.role);
    const cookieStore = await cookies();
    const currentTrustedRaw = cookieStore.get(TRUSTED_DEVICE_COOKIE_NAME)?.value ?? null;
    const currentTrustedHash = currentTrustedRaw ? hashToken(currentTrustedRaw) : null;

    const [setting, devices] = await Promise.all([
      db.userTwoFaSetting.findUnique({
        where: { userId: ctx.userId },
        select: {
          twoFaEnabled: true,
          twoFaMethod: true,
          twoFaEnabledAt: true,
          backupCodesHashed: true,
        },
      }),
      db.userTrustedDevice.findMany({
        where: { userId: ctx.userId, expiresAt: { gt: new Date() } },
        orderBy: { lastUsedAt: "desc" },
        select: {
          id: true,
          deviceTokenHash: true,
          deviceLabel: true,
          ipAddress: true,
          lastUsedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    ]);

    const backupCodes = parseStoredBackupCodes(setting?.backupCodesHashed);
    const backupCodesRemaining = backupCodes.filter((c) => !c.used).length;

    return NextResponse.json(
      {
        eligible,
        enabled: Boolean(setting?.twoFaEnabled),
        method: setting?.twoFaMethod ?? "AUTHENTICATOR_APP",
        enabledAt: setting?.twoFaEnabledAt?.toISOString() ?? null,
        smtpConfigured: isSmtpConfigured(),
        backupCodesRemaining,
        backupCodesTotal: backupCodes.length,
        trustedDevices: devices.map((d) => ({
          id: d.id,
          deviceLabel: d.deviceLabel,
          ipAddress: d.ipAddress,
          lastUsedAt: d.lastUsedAt.toISOString(),
          expiresAt: d.expiresAt.toISOString(),
          createdAt: d.createdAt.toISOString(),
          isCurrentDevice: Boolean(currentTrustedHash && d.deviceTokenHash === currentTrustedHash),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
