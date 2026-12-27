import { v2 as cloudinary } from "cloudinary";
import sharp from "sharp";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";

export type EnhanceMode = "AUTO_CLEAR" | "SUPER_CLEAR" | "ORIGINAL";
export type EnhancePreset = "AUTO" | "INDOOR" | "OUTDOOR";
export type EnhanceEngine =
  | "CLOUDINARY_AI"
  | "CLOUDINARY_FAST"
  | "SHARP_LOCAL"
  | "ORIGINAL";

export const CLOUDINARY_KEYS = {
  enabled: "cloudinary_enabled",
  cloudName: "cloudinary_cloud_name",
  apiKey: "cloudinary_api_key",
  apiSecretEncrypted: "cloudinary_api_secret_encrypted",
  folder: "cloudinary_folder",
  defaultMode: "cloudinary_default_mode",
} as const;

export interface CloudinaryResolvedConfig {
  enabled: boolean;
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
  defaultMode: "STANDARD_AI" | "DEEP_AI_RESTORE";
  source: "db" | "env";
}

export async function getCloudinaryConfig(): Promise<CloudinaryResolvedConfig | null> {
  try {
    const rows = await db.siteSetting.findMany({
      where: { key: { in: Object.values(CLOUDINARY_KEYS) } },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));

    const dbEnabled = map.get(CLOUDINARY_KEYS.enabled) === "true";
    const dbCloud = map.get(CLOUDINARY_KEYS.cloudName)?.trim() || "";
    const dbKey = map.get(CLOUDINARY_KEYS.apiKey)?.trim() || "";
    const dbSecretEnc = map.get(CLOUDINARY_KEYS.apiSecretEncrypted)?.trim() || "";
    const folder = map.get(CLOUDINARY_KEYS.folder)?.trim() || "amka-edulink";
    const defaultMode =
      map.get(CLOUDINARY_KEYS.defaultMode) === "DEEP_AI_RESTORE"
        ? "DEEP_AI_RESTORE"
        : "STANDARD_AI";

    if (dbCloud && dbKey && dbSecretEnc) {
      if (!dbEnabled) return null;
      return {
        enabled: true,
        cloudName: dbCloud,
        apiKey: dbKey,
        apiSecret: decryptSecret(dbSecretEnc),
        folder,
        defaultMode,
        source: "db",
      };
    }

    // Fallback to environment variables if configured
    const envCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
    const envKey = process.env.CLOUDINARY_API_KEY?.trim() || "";
    const envSecret = process.env.CLOUDINARY_API_SECRET?.trim() || "";
    if (envCloud && envKey && envSecret && map.get(CLOUDINARY_KEYS.enabled) !== "false") {
      return {
        enabled: true,
        cloudName: envCloud,
        apiKey: envKey,
        apiSecret: envSecret,
        folder,
        defaultMode,
        source: "env",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCloudinaryPublicStatus() {
  const rows = await db.siteSetting
    .findMany({ where: { key: { in: Object.values(CLOUDINARY_KEYS) } } })
    .catch(() => []);
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const hasDbCreds = Boolean(
    map.get(CLOUDINARY_KEYS.cloudName) &&
      map.get(CLOUDINARY_KEYS.apiKey) &&
      map.get(CLOUDINARY_KEYS.apiSecretEncrypted)
  );
  const hasEnvCreds = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );

  return {
    enabled: map.get(CLOUDINARY_KEYS.enabled) === "true" || (!hasDbCreds && hasEnvCreds),
    configured: hasDbCreds || hasEnvCreds,
    cloudName: map.get(CLOUDINARY_KEYS.cloudName) || process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: map.get(CLOUDINARY_KEYS.apiKey) || process.env.CLOUDINARY_API_KEY || "",
    hasSecret: hasDbCreds || hasEnvCreds,
    folder: map.get(CLOUDINARY_KEYS.folder) || "amka-edulink",
    defaultMode:
      map.get(CLOUDINARY_KEYS.defaultMode) === "DEEP_AI_RESTORE"
        ? ("DEEP_AI_RESTORE" as const)
        : ("STANDARD_AI" as const),
    source: hasDbCreds ? ("db" as const) : hasEnvCreds ? ("env" as const) : ("none" as const),
  };
}

export function configureCloudinaryInstance(cfg: {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}) {
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
  return cloudinary;
}

export function buildTransformationUrls(
  cloudName: string,
  publicId: string,
  options: {
    mode: EnhanceMode;
    preset: EnhancePreset;
    isPortrait: boolean;
  }
) {
  const base = `https://res.cloudinary.com/${cloudName}/image/upload`;
  const sizing = options.isPortrait
    ? "c_fill,g_face,w_600,h_600"
    : "c_limit,w_1920,h_1920";
  const thumbSize = options.isPortrait ? "c_fill,g_face,w_240,h_240" : "c_fill,w_480,h_360";

  const originalPreviewUrl = `${base}/q_auto:good,f_auto,c_limit,w_1600,h_1600/${publicId}`;

  if (options.mode === "ORIGINAL") {
    return {
      originalPreviewUrl,
      enhancedUrl: `${base}/q_auto:good,f_auto,${sizing}/${publicId}`,
      thumbnailUrl: `${base}/q_auto:good,f_auto,${thumbSize}/${publicId}`,
      engine: "ORIGINAL" as EnhanceEngine,
    };
  }

  const improveEffect =
    options.preset === "INDOOR"
      ? "e_improve:indoor"
      : options.preset === "OUTDOOR"
        ? "e_improve:outdoor"
        : "e_improve";

  if (options.mode === "SUPER_CLEAR") {
    return {
      originalPreviewUrl,
      enhancedUrl: `${base}/e_gen_restore/e_upscale/${improveEffect},e_sharpen:80,q_auto:best,f_auto,${sizing}/${publicId}`,
      thumbnailUrl: `${base}/${improveEffect},e_sharpen:60,q_auto:good,f_auto,${thumbSize}/${publicId}`,
      engine: "CLOUDINARY_AI" as EnhanceEngine,
    };
  }

  return {
    originalPreviewUrl,
    enhancedUrl: `${base}/${improveEffect},e_sharpen:80,q_auto:best,f_auto,${sizing}/${publicId}`,
    thumbnailUrl: `${base}/${improveEffect},e_sharpen:60,q_auto:good,f_auto,${thumbSize}/${publicId}`,
    engine: "CLOUDINARY_AI" as EnhanceEngine,
  };
}

export async function uploadBufferToCloudinary(
  cfg: CloudinaryResolvedConfig,
  buffer: Buffer,
  folderPath: string
): Promise<{ publicId: string; secureUrl: string; format: string; bytes: number }> {
  const cld = configureCloudinaryInstance(cfg);
  return new Promise((resolve, reject) => {
    const stream = cld.uploader.upload_stream(
      {
        folder: folderPath,
        resource_type: "image",
        overwrite: false,
      },
      (err, res) => {
        if (err || !res) {
          reject(err ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve({
          publicId: res.public_id,
          secureUrl: res.secure_url,
          format: res.format,
          bytes: res.bytes,
        });
      }
    );
    stream.end(buffer);
  });
}

export async function destroyCloudinaryAsset(publicId: string | null | undefined) {
  if (!publicId) return;
  try {
    const cfg = await getCloudinaryConfig();
    if (!cfg) return;
    const cld = configureCloudinaryInstance(cfg);
    await cld.uploader.destroy(publicId, { invalidate: true });
  } catch {
    // Non-fatal cleanup error
  }
}

/**
 * Built-in free Auto-Clear fallback powered by `sharp` (zero external cost).
 */
export async function enhanceWithSharp(
  inputBuffer: Buffer,
  options: { mode: EnhanceMode; preset: EnhancePreset; isPortrait: boolean }
): Promise<{ buffer: Buffer; mimeType: string; ext: string }> {
  if (options.mode === "ORIGINAL") {
    return {
      buffer: await sharp(inputBuffer).rotate().webp({ quality: 86 }).toBuffer(),
      mimeType: "image/webp",
      ext: "webp",
    };
  }

  let pipeline = sharp(inputBuffer).rotate();
  if (options.isPortrait) {
    pipeline = pipeline.resize(600, 600, { fit: "cover", position: "attention" });
  } else {
    pipeline = pipeline.resize(1920, 1920, { fit: "inside", withoutEnlargement: true });
  }

  const brightness =
    options.preset === "INDOOR" ? 1.07 : options.preset === "OUTDOOR" ? 1.02 : 1.04;
  const saturation =
    options.preset === "OUTDOOR" ? 1.12 : options.mode === "SUPER_CLEAR" ? 1.1 : 1.06;

  pipeline = pipeline
    .normalize()
    .modulate({ brightness, saturation })
    .sharpen({ sigma: options.mode === "SUPER_CLEAR" ? 1.8 : 1.1 });

  const buffer = await pipeline.webp({ quality: 90 }).toBuffer();
  return { buffer, mimeType: "image/webp", ext: "webp" };
}
