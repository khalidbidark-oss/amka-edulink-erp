import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { generateNumericOtp, hashToken } from "@/lib/crypto";
import { isSmtpConfigured, sendTwoFactorOtpEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { isTwoFaEligibleRole, PENDING_2FA_TTL_MINUTES } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const ctx = await requireAuth();
    if (!isTwoFaEligibleRole(ctx.role)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (!isSmtpConfigured()) {
      return NextResponse.json(
        { error: "Email OTP requires SMTP_HOST, SMTP_USER, and SMTP_PASS env variables." },
        { status: 400 }
      );
    }

    const ip = await getRequestIp();
    const rate = await checkRateLimit(`2fa-email-setup:${ctx.userId}:${ip}`, 5, 300);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Please wait a few minutes before requesting another email code." },
        { status: 429 }
      );
    }

    await db.emailOtpChallenge.updateMany({
      where: { userId: ctx.userId, used: false },
      data: { used: true },
    });

    const otp = generateNumericOtp(6);
    const expiresAt = new Date(Date.now() + PENDING_2FA_TTL_MINUTES * 60 * 1000);
    const created = await db.emailOtpChallenge.create({
      data: {
        userId: ctx.userId,
        otpHash: `placeholder-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        expiresAt,
      },
    });
    const finalHash = hashToken(`setup-email:${created.id}:${otp}`);
    await db.emailOtpChallenge.update({
      where: { id: created.id },
      data: { otpHash: finalHash },
    });

    await sendTwoFactorOtpEmail({
      to: ctx.email,
      fullName: ctx.fullName,
      otp,
      expiresMinutes: PENDING_2FA_TTL_MINUTES,
    });

    return NextResponse.json({
      success: true,
      challengeId: created.id,
      message: `A 6-digit verification code was sent to ${ctx.email}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
