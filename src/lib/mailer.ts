import nodemailer from "nodemailer";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface SendOtpEmailParams {
  to: string;
  fullName: string;
  otp: string;
  expiresMinutes: number;
}

/**
 * Sends a password-reset OTP email via SMTP (nodemailer).
 * When SMTP_* env vars are not configured, logs the OTP to the server console
 * in non-production environments so developers can test the reset flow.
 */
export async function sendPasswordResetOtpEmail(
  params: SendOtpEmailParams
): Promise<{ deliveredVia: "smtp" | "console" }> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || "587");
  const from = process.env.EMAIL_FROM || "noreply@amkaedulink.in";

  if (!host || !user || !pass) {
    if (process.env.NODE_ENV !== "production") {
      console.info("=========================================================");
      console.info("[Amka EduLink - DEV EMAIL / OTP]");
      console.info(`To: ${params.to} (${params.fullName})`);
      console.info(`OTP Code: ${params.otp} (valid for ${params.expiresMinutes} min)`);
      console.info("Configure SMTP_HOST, SMTP_USER, SMTP_PASS in .env for real email.");
      console.info("=========================================================");
    } else {
      console.warn(
        "[Amka EduLink] SMTP is not configured in production; OTP email was not delivered."
      );
    }
    return { deliveredVia: "console" };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: params.to,
    subject: "Amka EduLink — Password Reset OTP",
    text: `Hello ${params.fullName},\n\nYour password reset OTP code is: ${params.otp}\n\nThis code is valid for ${params.expiresMinutes} minutes. If you did not request a password reset, please ignore this email.\n\n— Amka EduLink Security`,
    html: `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
        <h2 style="margin:0 0 12px;color:#0f172a;">Password Reset OTP</h2>
        <p style="color:#475569;font-size:14px;">Hello ${escapeHtml(params.fullName)},</p>
        <p style="color:#475569;font-size:14px;">Use the verification code below to reset your Amka EduLink password:</p>
        <div style="margin:20px 0;padding:14px;background:#f1f5f9;border-radius:8px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#1e3a8a;">
          ${params.otp}
        </div>
        <p style="color:#64748b;font-size:12px;">Valid for ${params.expiresMinutes} minutes. If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });

  return { deliveredVia: "smtp" };
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * Sends a 2-Step Verification (2FA) Email OTP via SMTP (nodemailer).
 */
export async function sendTwoFactorOtpEmail(
  params: SendOtpEmailParams
): Promise<{ deliveredVia: "smtp" | "console" }> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || "587");
  const from = process.env.EMAIL_FROM || "noreply@amkaedulink.in";

  if (!host || !user || !pass) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[Amka EduLink - DEV 2FA EMAIL OTP] To: ${params.to} | Code: ${params.otp}`);
    }
    return { deliveredVia: "console" };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: params.to,
    subject: "AMKA EduLink — Your 2-Step Verification Code",
    text: `Hello ${params.fullName},\n\nYour 2-step verification code is: ${params.otp}\n\nThis code expires in ${params.expiresMinutes} minutes. Never share this code with anyone.\n\n— AMKA EduLink Security`,
    html: `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
        <h2 style="margin:0 0 12px;color:#0f172a;">2-Step Verification Code</h2>
        <p style="color:#475569;font-size:14px;">Hello ${escapeHtml(params.fullName)},</p>
        <p style="color:#475569;font-size:14px;">Enter the 6-digit code below to complete your sign-in to AMKA EduLink:</p>
        <div style="margin:20px 0;padding:14px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px;color:#1e3a8a;">
          ${params.otp}
        </div>
        <p style="color:#64748b;font-size:12px;">This code expires in ${params.expiresMinutes} minutes. If you did not try to sign in, change your password immediately.</p>
      </div>
    `,
  });

  return { deliveredVia: "smtp" };
}
