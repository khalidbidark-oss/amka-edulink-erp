import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptPasswordVault } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const patchLoginSchema = z.object({
  isActive: z.boolean().optional(),
  newPassword: z.string().min(8).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await context.params;
    const parsed = patchLoginSchema.parse(await req.json());

    const data: Record<string, unknown> = {};
    if (parsed.isActive !== undefined) data.isActive = parsed.isActive;
    if (parsed.newPassword) {
      data.passwordHash = await hashPassword(parsed.newPassword);
      data.passwordEncrypted = encryptPasswordVault(parsed.newPassword);
      await db.session.deleteMany({ where: { userId: id } });
    }

    const updated = await db.user.update({
      where: { id },
      data,
      select: { id: true, email: true, isActive: true, collegeId: true },
    });

    await writeAuditLog({
      ctx,
      collegeId: updated.collegeId,
      module: "subscriptions",
      action: parsed.newPassword ? "RESET_COLLEGE_LOGIN_PASSWORD" : "TOGGLE_COLLEGE_LOGIN",
      entityType: "User",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { isActive: updated.isActive },
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
