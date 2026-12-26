import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  attachSessionCookie,
  createSession,
  getRequestIp,
  hashPassword,
  requireAuth,
  revokeAllUserSessions,
  verifyPassword,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptPasswordVault } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .regex(/[A-Z]/, "New password must include at least one uppercase letter")
    .regex(/[0-9]/, "New password must include at least one number"),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await req.json();
    const parsed = changePasswordSchema.parse(body);

    if (parsed.currentPassword === parsed.newPassword) {
      return NextResponse.json(
        { error: "New password must be different from your current password." },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({
      where: { id: ctx.userId },
      select: { id: true, email: true, role: true, collegeId: true, passwordHash: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Account not found or inactive." }, { status: 404 });
    }

    const valid = await verifyPassword(parsed.currentPassword, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.newPassword);
    const encryptedPassword = encryptPasswordVault(parsed.newPassword);
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash, encryptedPassword },
    });

    // Revoke all old sessions, then issue a fresh session for this browser
    await revokeAllUserSessions(user.id);
    const { rawToken, expiresAt } = await createSession(user.id);

    await writeAuditLog({
      ctx,
      collegeId: user.collegeId,
      module: "AUTH",
      action: "PASSWORD_CHANGED_SELF",
      entityType: "User",
      entityId: user.id,
      ipAddress: await getRequestIp(),
    });

    const res = NextResponse.json({
      message: "Password updated successfully. All other sessions have been signed out.",
    });
    attachSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
