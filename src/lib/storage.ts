import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { del as blobDel, get as blobGet, put as blobPut } from "@vercel/blob";
import { safeEqual } from "@/lib/crypto";

export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_DOCUMENT_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MIME_TO_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const PRIVATE_LOCAL_ROOT = path.resolve(process.cwd(), "storage-private");

function getSigningSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "SESSION_SECRET must be set (minimum 16 characters) in production for signed download URLs."
      );
    }
    return "amka-edulink-dev-file-signing-secret";
  }
  return secret;
}

function isBlobConfigured(): boolean {
  const driver = process.env.STORAGE_DRIVER || "local";
  if (driver !== "blob") return false;
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function getS3Client(): S3Client | null {
  const driver = process.env.STORAGE_DRIVER || "local";
  if (driver !== "s3") return null;
  if (!process.env.S3_BUCKET || !process.env.S3_ACCESS_KEY_ID || !process.env.S3_SECRET_ACCESS_KEY) {
    return null;
  }
  return new S3Client({
    region: process.env.S3_REGION || "ap-south-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    },
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  });
}

/** Basic magic-byte check to block disguised executable/HTML uploads. */
export function verifyFileMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function validateUploadedFile(buffer: Buffer, mimeType: string): {
  valid: boolean;
  error?: string;
} {
  if (!ALLOWED_DOCUMENT_MIMES.has(mimeType)) {
    return {
      valid: false,
      error: "Only PDF, JPEG, PNG, and WEBP files are allowed.",
    };
  }
  if (buffer.length === 0) {
    return { valid: false, error: "Uploaded file is empty." };
  }
  if (buffer.length > MAX_DOCUMENT_SIZE_BYTES) {
    return { valid: false, error: "File size must not exceed 5 MB." };
  }
  if (!verifyFileMagicBytes(buffer, mimeType)) {
    return {
      valid: false,
      error: "File content does not match the declared file type.",
    };
  }
  return { valid: true };
}

export function buildDocumentStorageKey(
  collegeId: string,
  ownerFolder: string,
  mimeType: string
): string {
  const ext = MIME_TO_EXT[mimeType] ?? "bin";
  const rand = crypto.randomBytes(12).toString("hex");
  return `colleges/${collegeId}/${ownerFolder}/${Date.now()}-${rand}.${ext}`;
}

export async function putPrivateObject(
  storageKey: string,
  body: Buffer,
  mimeType: string
): Promise<{ driver: "blob" | "s3" | "local"; storageKey: string }> {
  if (isBlobConfigured()) {
    await blobPut(storageKey, body, {
      access: "private",
      contentType: mimeType,
      addRandomSuffix: false,
    });
    return { driver: "blob", storageKey };
  }

  const s3 = getS3Client();
  if (s3 && process.env.S3_BUCKET) {
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: storageKey,
        Body: body,
        ContentType: mimeType,
      })
    );
    return { driver: "s3", storageKey };
  }

  if (
    process.env.VERCEL === "1" ||
    process.env.STORAGE_DRIVER === "s3" ||
    process.env.STORAGE_DRIVER === "blob"
  ) {
    throw new Error(
      "Cloud object storage is required in serverless/production mode. Configure Vercel Blob (BLOB_READ_WRITE_TOKEN) with STORAGE_DRIVER=blob, or S3 keys with STORAGE_DRIVER=s3."
    );
  }

  // Private local disk fallback (never inside /public) — for local dev or VPS only
  const fullPath = path.resolve(PRIVATE_LOCAL_ROOT, storageKey);
  if (!fullPath.startsWith(PRIVATE_LOCAL_ROOT)) {
    throw new Error("Invalid storage path");
  }
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, body);
  return { driver: "local", storageKey };
}

export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function validateUploadedImage(buffer: Buffer, mimeType: string): {
  valid: boolean;
  error?: string;
} {
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return { valid: false, error: "Only JPG, PNG, and WEBP images are allowed." };
  }
  if (buffer.length === 0) {
    return { valid: false, error: "Uploaded image is empty." };
  }
  if (buffer.length > MAX_DOCUMENT_SIZE_BYTES) {
    return { valid: false, error: "Image size must not exceed 5 MB." };
  }
  if (!verifyFileMagicBytes(buffer, mimeType)) {
    return { valid: false, error: "Image content does not match the declared file type." };
  }
  return { valid: true };
}

export async function deletePrivateObject(driver: string, storageKey: string): Promise<void> {
  try {
    if (driver === "blob") {
      await blobDel(storageKey);
      return;
    }
    if (driver === "local") {
      const fullPath = path.resolve(PRIVATE_LOCAL_ROOT, storageKey);
      if (fullPath.startsWith(PRIVATE_LOCAL_ROOT)) {
        await fs.unlink(fullPath).catch(() => undefined);
      }
    }
  } catch {
    // Best-effort cleanup
  }
}

export async function readPrivateBlobObject(storageKey: string) {
  return blobGet(storageKey, { access: "private" });
}

export async function readLocalPrivateObject(storageKey: string): Promise<Buffer> {
  const fullPath = path.resolve(PRIVATE_LOCAL_ROOT, storageKey);
  if (!fullPath.startsWith(PRIVATE_LOCAL_ROOT)) {
    throw new Error("Invalid storage path");
  }
  return fs.readFile(fullPath);
}

/** Generate short-lived HMAC token for local signed downloads (5 min TTL). */
export function signLocalDownloadToken(docId: string, expUnix: number): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${docId}:${expUnix}`)
    .digest("hex");
}

export function verifyLocalDownloadToken(
  docId: string,
  expUnix: number,
  sig: string
): boolean {
  if (!Number.isFinite(expUnix) || expUnix < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = signLocalDownloadToken(docId, expUnix);
  return safeEqual(expected, sig);
}

export async function createSignedDownloadUrl(params: {
  documentId: string;
  driver: string;
  storageKey: string;
  ttlSeconds?: number;
}): Promise<{ url: string; expiresIn: number; driver: string }> {
  const expiresIn = params.ttlSeconds ?? 300;
  const s3 = getS3Client();

  if (params.driver === "s3" && s3 && process.env.S3_BUCKET) {
    const command = new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: params.storageKey,
    });
    const url = await getSignedUrl(s3, command, { expiresIn });
    return { url, expiresIn, driver: "s3" };
  }

  if (params.driver === "blob") {
    const expUnix = Math.floor(Date.now() / 1000) + expiresIn;
    const sig = signLocalDownloadToken(params.documentId, expUnix);
    return {
      url: `/api/documents/${params.documentId}/download?exp=${expUnix}&sig=${sig}`,
      expiresIn,
      driver: "blob",
    };
  }

  const expUnix = Math.floor(Date.now() / 1000) + expiresIn;
  const sig = signLocalDownloadToken(params.documentId, expUnix);
  return {
    url: `/api/documents/${params.documentId}/download?exp=${expUnix}&sig=${sig}`,
    expiresIn,
    driver: "local",
  };
}
