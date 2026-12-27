import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { clearTrustedDeviceCookie } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/auth/2fa/trusted-devices?id=<deviceId>  (revoke one)
 * DELETE /api/auth/2fa/trusted-devices               (revoke all)
 * Strictly scoped to ctx.userId — users can never revoke another user's device.
 */
export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const deviceId = req.nextUrl.searchParams.get("id")?.trim() || null;

    if (deviceId) {
      const existing = await db.userTrustedDevice.findFirst({
        where: { id: deviceId, userId: ctx.userId },
      });
      if (!existing) {
        return NextResponse.json(
          { error: "Trusted device not found or access denied." },
          { status: 404 }
        );
      }
      await db.userTrustedDevice.delete({ where: { id: existing.id } });

      await writeAuditLog({
        ctx,
        collegeId: ctx.collegeId,
        module: "AUTH",
        action: "2FA_TRUSTED_DEVICE_REVOKED",
        entityType: "UserTrustedDevice",
        entityId: existing.id,
        newValue: { deviceLabel: existing.deviceLabel, scope: "single" },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({
        success: true,
        message: `Revoked trusted device: ${existing.deviceLabel}`,
      });
    }

    const result = await db.userTrustedDevice.deleteMany({
      where: { userId: ctx.userId },
    });

    await writeAuditLog({
      ctx,
      collegeId: ctx.collegeId,
      module: "AUTH",
      action: "2FA_TRUSTED_DEVICE_REVOKED",
      entityType: "UserTrustedDevice",
      entityId: ctx.userId,
      newValue: { revokedCount: result.count, scope: "all" },
      ipAddress: await getRequestIp(),
    });

    const res = NextResponse.json({
      success: true,
      revokedCount: result.count,
      message: "All trusted devices have been revoked.",
    });
    clearTrustedDeviceCookie(res);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
