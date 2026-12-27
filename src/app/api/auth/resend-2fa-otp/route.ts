import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { generateNumericOtp, generateOpaqueToken } from "@/lib/crypto";
import { isSmtpConfigured, sendTwoFactorOtpEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachPending2FaCookie,
  hashEmailOtpChallengeKey,
  PENDING_2FA_COOKIE_NAME,
  PENDING_2FA_TTL_MINUTES,
} from "@/lib/two-factor";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const ip = await getRequestIp();
    const rate = await checkRateLimit(`resend-2fa:${ip}`, 5, 180);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Please wait a couple of minutes before requesting another code." },
        { status: 429 }
      );
    }

    if (!isSmtpConfigured()) {
      return NextResponse.json(
        { error: "Email OTP is unavailable because SMTP is not configured." },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const pendingRaw = cookieStore.get(PENDING_2FA_COOKIE_NAME)?.value ?? "";
    const parts = pendingRaw.split(":");
    if (parts.length !== 3 || parts[0] !== "EMAIL_OTP") {
      return NextResponse.json(
        { error: "No active Email OTP login challenge found. Please sign in again." },
        { status: 401 }
      );
    }

    const challengeId = parts[1];
    const current = await db.emailOtpChallenge.findUnique({
      where: { id: challengeId },
      include: { user: { select: { id: true, email: true, fullName: true, isActive: true } } },
    });

    if (!current || !current.user.isActive) {
      return NextResponse.json(
        { error: "Verification session expired. Please sign in again." },
        { status: 401 }
      );
    }

    await db.emailOtpChallenge.updateMany({
      where: { userId: current.userId, used: false },
      data: { used: true },
    });

    const newRaw = generateOpaqueToken(32);
    const otp = generateNumericOtp(6);
    const expiresAt = new Date(Date.now() + PENDING_2FA_TTL_MINUTES * 60 * 1000);
    const created = await db.emailOtpChallenge.create({
      data: {
        userId: current.userId,
        otpHash: hashEmailOtpChallengeKey(newRaw, otp),
        expiresAt,
      },
    });

    await sendTwoFactorOtpEmail({
      to: current.user.email,
      fullName: current.user.fullName,
      otp,
      expiresMinutes: PENDING_2FA_TTL_MINUTES,
    });

    const res = NextResponse.json({
      success: true,
      message: "A fresh 6-digit code was sent to your email.",
    });
    attachPending2FaCookie(res, `EMAIL_OTP:${created.id}:${newRaw}`, expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
