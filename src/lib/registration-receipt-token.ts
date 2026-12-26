import crypto from "crypto";
import { safeEqual } from "@/lib/crypto";

function getReceiptSigningKey(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set in production to sign registration receipts.");
  }
  return "amka-edulink-dev-registration-receipt-key";
}

/**
 * Generates an HMAC-SHA256 signature binding a Lead ID and Reference ID so
 * students can securely download ONLY their own registration confirmation receipt PDF.
 */
export function signRegistrationReceiptToken(leadId: string, referenceNo: string): string {
  return crypto
    .createHmac("sha256", getReceiptSigningKey())
    .update(`reg_rcp:${leadId}:${referenceNo.trim().toUpperCase()}`)
    .digest("hex");
}

export function verifyRegistrationReceiptToken(
  leadId: string,
  referenceNo: string,
  token: string
): boolean {
  if (!leadId || !referenceNo || !token) return false;
  const expected = signRegistrationReceiptToken(leadId, referenceNo);
  return safeEqual(expected, token.trim());
}
