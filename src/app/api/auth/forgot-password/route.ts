import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { generateNumericOtp, hashToken } from "@/lib/crypto";
import { sendPasswordResetOtpEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-response";
import { forgotPasswordSchema } from "@/lib/validators/phase1";
import { writeAuditLog } from "@/lib/audit";

const OTP_TTL_MINUTES = 15;

export async function POST(req: NextRequest) {
  try {
    const ip = await getRequestIp();
    const rate = await checkRateLimit(`forgot:${ip}`, 5, 300);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many OTP requests. Please wait 5 minutes." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = forgotPasswordSchema.parse(body);

    const user = await db.user.findUnique({ where: { email: parsed.email } });
    // Always return generic message to prevent email enumeration
    if (!user || !user.isActive) {
      return NextResponse.json({
        message: "If an account exists for that email, a 6-digit OTP has been sent.",
      });
    }

    const otp = generateNumericOtp(6);
    const otpHash = hashToken(`${user.email}:${otp}`);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

    await db.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await db.passwordResetToken.create({
      data: { userId: user.id, otpHash, expiresAt },
    });

    const mailResult = await sendPasswordResetOtpEmail({
      to: user.email,
      fullName: user.fullName,
      otp,
      expiresMinutes: OTP_TTL_MINUTES,
    });

    await writeAuditLog({
      collegeId: user.collegeId,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      module: "AUTH",
      action: "PASSWORD_RESET_OTP_REQUESTED",
      entityType: "User",
      entityId: user.id,
      ipAddress: ip,
      newValue: { deliveredVia: mailResult.deliveredVia },
    });

    return NextResponse.json({
      message: "If an account exists for that email, a 6-digit OTP has been sent.",
      devModeNotice:
        mailResult.deliveredVia === "console"
          ? "SMTP is not configured; check the server terminal for the dev OTP."
          : undefined,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
