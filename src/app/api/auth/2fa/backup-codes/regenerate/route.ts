import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth, verifyPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateBackupCodes } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

const schema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const parsed = schema.parse(await req.json());

    const [user, setting] = await Promise.all([
      db.user.findUnique({
        where: { id: ctx.userId },
        select: { passwordHash: true },
      }),
      db.userTwoFaSetting.findUnique({
        where: { userId: ctx.userId },
        select: { twoFaEnabled: true },
      }),
    ]);

    if (!user || !(await verifyPassword(parsed.currentPassword, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }
    if (!setting?.twoFaEnabled) {
      return NextResponse.json({ error: "Enable 2-Step Verification first." }, { status: 400 });
    }

    const { plainCodes, hashedCodes } = generateBackupCodes(8);
    await db.userTwoFaSetting.update({
      where: { userId: ctx.userId },
      data: { backupCodesHashed: hashedCodes as unknown as object },
    });

    await writeAuditLog({
      ctx,
      collegeId: ctx.collegeId,
      module: "AUTH",
      action: "2FA_BACKUP_CODES_REGENERATED",
      entityType: "UserTwoFaSetting",
      entityId: ctx.userId,
      newValue: { count: plainCodes.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      backupCodes: plainCodes,
      message: "Generated 8 new single-use backup recovery codes. Previous codes are invalidated.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
