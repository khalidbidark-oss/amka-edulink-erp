import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("ENCRYPTION_KEY must be a 64-character hex string (32 bytes)");
    }
    // Deterministic dev-only fallback derived from SESSION_SECRET or static dev label
    return crypto
      .createHash("sha256")
      .update(process.env.SESSION_SECRET ?? "amka-edulink-dev-encryption-key")
      .digest();
  }
  return Buffer.from(hex, "hex");
}

/** Hash opaque tokens (session tokens, OTPs) using SHA-256. */
export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const value = crypto.randomInt(0, max);
  return String(value).padStart(digits, "0");
}

/** Encrypt sensitive strings such as Aadhaar numbers or WhatsApp tokens. */
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(":");
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Invalid encrypted payload format");
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const data = Buffer.from(dataHex, "hex");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function getPasswordVaultKey(): Buffer {
  const vaultSecret = process.env.PASSWORD_VAULT_SECRET;
  if (vaultSecret && vaultSecret.length > 0) {
    if (/^[0-9a-fA-F]{64}$/.test(vaultSecret)) {
      return Buffer.from(vaultSecret, "hex");
    }
    return crypto.createHash("sha256").update(vaultSecret).digest();
  }
  return getEncryptionKey();
}

/** Encrypt user password for the SUPER_ADMIN-only audited vault (AES-256-GCM). */
export function encryptPasswordVault(plaintext: string): string {
  const key = getPasswordVaultKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptPasswordVault(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(":");
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Invalid encrypted password vault payload");
  }
  const key = getPasswordVaultKey();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const data = Buffer.from(dataHex, "hex");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Always mask Aadhaar numbers in UI/API responses: XXXX-XXXX-1234 */
export function maskAadhaar(aadhaarLast4: string | null | undefined): string {
  if (!aadhaarLast4) return "—";
  const last4 = aadhaarLast4.replace(/\D/g, "").slice(-4);
  if (last4.length !== 4) return "XXXX-XXXX-XXXX";
  return `XXXX-XXXX-${last4}`;
}

/** Safe constant-time comparison for signatures/OTPs. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
