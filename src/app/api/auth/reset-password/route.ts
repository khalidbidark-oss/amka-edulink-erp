import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, revokeAllUserSessions } from "@/lib/auth";
import { encryptPasswordVault, hashToken, safeEqual } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-response";
import { resetPasswordSchema } from "@/lib/validators/phase1";
import { writeAuditLog } from "@/lib/audit";

const MAX_OTP_ATTEMPTS = 5;

export async function POST(req: NextRequest) {
  try {
    const ip = await getRequestIp();
    const rate = await checkRateLimit(`reset:${ip}`, 10, 300);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many reset attempts. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = resetPasswordSchema.parse(body);

    const user = await db.user.findUnique({ where: { email: parsed.email } });
    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Invalid email or OTP." }, { status: 400 });
    }

    const tokenRecord = await db.passwordResetToken.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!tokenRecord || tokenRecord.expiresAt <= new Date()) {
      return NextResponse.json(
        { error: "OTP has expired. Please request a new one." },
        { status: 400 }
      );
    }

    if (tokenRecord.attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        { error: "Maximum OTP attempts exceeded. Please request a new OTP." },
        { status: 429 }
      );
    }

    const candidateHash = hashToken(`${user.email}:${parsed.otp}`);
    if (!safeEqual(candidateHash, tokenRecord.otpHash)) {
      await db.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json({ error: "Invalid OTP code." }, { status: 400 });
    }

    const passwordHash = await hashPassword(parsed.newPassword);
    const encryptedPassword = encryptPasswordVault(parsed.newPassword);

    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { passwordHash, encryptedPassword } }),
      db.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await revokeAllUserSessions(user.id);

    await writeAuditLog({
      collegeId: user.collegeId,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      module: "AUTH",
      action: "PASSWORD_RESET_COMPLETED",
      entityType: "User",
      entityId: user.id,
      ipAddress: ip,
    });

    return NextResponse.json({
      message: "Password updated successfully. Please sign in with your new password.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
