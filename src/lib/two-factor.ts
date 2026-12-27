import crypto from "crypto";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { generateOpaqueToken, hashToken, safeEqual } from "@/lib/crypto";

export const PENDING_2FA_COOKIE_NAME = "amka_2fa_pending";
export const TRUSTED_DEVICE_COOKIE_NAME = "amka_trusted_device";
export const PENDING_2FA_TTL_MINUTES = 5;
export const TRUSTED_DEVICE_TTL_DAYS = 30;
export const MAX_2FA_ATTEMPTS = 5;
export const BACKUP_CODE_COUNT = 8;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BACKUP_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // excludes 0,O,1,I

export interface StoredBackupCode {
  hash: string;
  used: boolean;
  usedAt?: string | null;
}

export function isTwoFaEligibleRole(role: string): boolean {
  const normalized = String(role ?? "").trim().toUpperCase();
  return normalized === "SUPER_ADMIN" || normalized === "COLLEGE_ADMIN";
}

export function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Generate a standard 160-bit (20-byte) RFC 6238 TOTP secret in Base32. */
export function generateTotpSecret(): string {
  return encodeBase32(crypto.randomBytes(20));
}

export function formatManualKey(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

export function buildOtpAuthUri(params: {
  secret: string;
  accountEmail: string;
  issuer?: string;
}): string {
  const issuer = params.issuer || "AMKA EduLink HQ";
  const label = `${issuer} (${params.accountEmail})`;
  const qs = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${encodeURIComponent(label)}?${qs.toString()}`;
}

export async function generateQrDataUrl(otpauthUri: string): Promise<string> {
  return QRCode.toDataURL(otpauthUri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

function hotp(secretKey: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac("sha1", secretKey).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

/**
 * Verifies a 6-digit RFC 6238 TOTP code with ±1 time-step (30s) drift tolerance.
 */
export function verifyTotpCode(secretBase32: string, rawCode: string, window = 1): boolean {
  const code = rawCode.replace(/\D/g, "");
  if (!/^\d{6}$/.test(code)) return false;
  const key = decodeBase32(secretBase32);
  if (key.length === 0) return false;

  const step = Math.floor(Date.now() / 1000 / 30);
  let valid = false;
  for (let delta = -window; delta <= window; delta++) {
    if (safeEqual(hotp(key, step + delta), code)) {
      valid = true;
    }
  }
  return valid;
}

/**
 * Generates 8 single-use recovery codes formatted like AMKA-4829-K7P2.
 */
export function generateBackupCodes(count = BACKUP_CODE_COUNT): {
  plainCodes: string[];
  hashedCodes: StoredBackupCode[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: StoredBackupCode[] = [];
  const randBlock = (len: number) => {
    let out = "";
    for (let i = 0; i < len; i++) {
      out += BACKUP_CHARSET[crypto.randomInt(0, BACKUP_CHARSET.length)];
    }
    return out;
  };
  for (let i = 0; i < count; i++) {
    const plain = `AMKA-${randBlock(4)}-${randBlock(4)}`;
    plainCodes.push(plain);
    hashedCodes.push({
      hash: hashToken(normalizeBackupCode(plain)),
      used: false,
      usedAt: null,
    });
  }
  return { plainCodes, hashedCodes };
}

export function normalizeBackupCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function parseStoredBackupCodes(raw: unknown): StoredBackupCode[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      hash: String(item.hash ?? ""),
      used: Boolean(item.used),
      usedAt: typeof item.usedAt === "string" ? item.usedAt : null,
    }))
    .filter((item) => item.hash.length >= 32);
}

/**
 * Attempts to match and consume a single unused backup recovery code.
 * Returns updated array when matched, or null when invalid/already used.
 */
export function consumeBackupCode(
  stored: StoredBackupCode[],
  candidateRaw: string
): { updated: StoredBackupCode[]; remaining: number } | null {
  const normalized = normalizeBackupCode(candidateRaw);
  if (normalized.length < 8) return null;
  const candidateHash = hashToken(normalized);

  let matchedIdx = -1;
  for (let i = 0; i < stored.length; i++) {
    if (!stored[i].used && safeEqual(stored[i].hash, candidateHash)) {
      matchedIdx = i;
      break;
    }
  }
  if (matchedIdx === -1) return null;

  const updated = stored.map((entry, idx) =>
    idx === matchedIdx
      ? { ...entry, used: true, usedAt: new Date().toISOString() }
      : entry
  );
  const remaining = updated.filter((c) => !c.used).length;
  return { updated, remaining };
}

/**
 * Masks an email address safely (e.g. s***n@amkaedulink.in).
 */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

/**
 * Parses a User-Agent header into a clean readable device label (e.g. "Firefox on Windows").
 */
export function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent || "";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  let os = "Unknown OS";
  if (/Windows NT 10/i.test(ua)) os = "Windows 10/11";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} on ${os}`;
}

export function attachPending2FaCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  res.cookies.set(PENDING_2FA_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearPending2FaCookie(res: NextResponse): void {
  res.cookies.set(PENDING_2FA_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function attachTrustedDeviceCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  res.cookies.set(TRUSTED_DEVICE_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearTrustedDeviceCookie(res: NextResponse): void {
  res.cookies.set(TRUSTED_DEVICE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function createRawChallengeToken(): { rawToken: string; tokenHash: string } {
  const rawToken = generateOpaqueToken(32);
  return { rawToken, tokenHash: hashToken(`totp:${rawToken}`) };
}

export function hashTotpChallengeToken(rawToken: string): string {
  return hashToken(`totp:${rawToken}`);
}

export function createRawTrustedDeviceToken(): { rawToken: string; tokenHash: string } {
  const rawToken = generateOpaqueToken(32);
  return { rawToken, tokenHash: hashToken(rawToken) };
}

export function hashEmailOtpChallengeKey(rawToken: string, otp: string): string {
  return hashToken(`email:${rawToken}:${otp}`);
}
