import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { putPrivateObject, validateUploadedImage } from "@/lib/storage";
import {
  buildTransformationUrls,
  enhanceWithSharp,
  getCloudinaryConfig,
  uploadBufferToCloudinary,
  type EnhanceEngine,
  type EnhanceMode,
  type EnhancePreset,
} from "@/lib/cloudinary-ai";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await requireAuth();
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select an image file." }, { status: 400 });
    }

    const moduleName = String(fd.get("module") ?? "gallery")
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "") || "gallery";
    const modeRaw = String(fd.get("mode") ?? "AUTO_CLEAR").toUpperCase();
    const mode: EnhanceMode =
      modeRaw === "SUPER_CLEAR"
        ? "SUPER_CLEAR"
        : modeRaw === "ORIGINAL"
          ? "ORIGINAL"
          : "AUTO_CLEAR";
    const presetRaw = String(fd.get("preset") ?? "AUTO").toUpperCase();
    const preset: EnhancePreset =
      presetRaw === "INDOOR"
        ? "INDOOR"
        : presetRaw === "OUTDOOR"
          ? "OUTDOOR"
          : "AUTO";
    const isPortrait = moduleName === "faculty" || moduleName === "students";

    const buf = Buffer.from(await file.arrayBuffer());
    const valid = validateUploadedImage(buf, file.type);
    if (!valid.valid) {
      return NextResponse.json({ error: valid.error }, { status: 400 });
    }

    // Try Cloudinary first when enabled & configured
    const cldCfg = await getCloudinaryConfig();
    if (cldCfg) {
      try {
        const folderPath = `${cldCfg.folder}/${moduleName}`;
        const uploaded = await uploadBufferToCloudinary(cldCfg, buf, folderPath);
        const urls = buildTransformationUrls(cldCfg.cloudName, uploaded.publicId, {
          mode,
          preset,
          isPortrait,
        });

        // Probe enhanced URL briefly if SUPER_CLEAR so credit-limit errors auto-fallback cleanly
        let finalEnhancedUrl = urls.enhancedUrl;
        let finalEngine: EnhanceEngine = urls.engine;
        let fallbackReason: string | null = null;
        if (mode === "SUPER_CLEAR") {
          try {
            const probe = await fetch(urls.enhancedUrl, { method: "HEAD" });
            if (!probe.ok) {
              const fastUrls = buildTransformationUrls(cldCfg.cloudName, uploaded.publicId, {
                mode: "AUTO_CLEAR",
                preset,
                isPortrait,
              });
              finalEnhancedUrl = fastUrls.enhancedUrl;
              finalEngine = "CLOUDINARY_FAST";
              fallbackReason = "Generative AI restore/upscale unavailable on current plan credits — automatically used fast AI Auto-Clear.";
            }
          } catch {
            // Keep Cloudinary URL (CDN lazy-generates)
          }
        }

        return NextResponse.json({
          success: true,
          engine: finalEngine,
          mode,
          preset,
          cloudinaryPublicId: uploaded.publicId,
          originalPreviewUrl: urls.originalPreviewUrl,
          enhancedUrl: finalEnhancedUrl,
          thumbnailUrl: urls.thumbnailUrl,
          storageDriver: "cloudinary",
          storageKey: uploaded.publicId,
          mimeType: file.type,
          sizeBytes: uploaded.bytes || buf.length,
          fallbackReason,
        });
      } catch (err) {
        console.error("Cloudinary upload failed, falling back to built-in sharp:", err);
      }
    }

    // Zero-crash fallback: built-in free sharp Auto-Clear + Vercel Blob / local storage
    const enhanced = await enhanceWithSharp(buf, { mode, preset, isPortrait });
    const key = `${moduleName}/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${enhanced.ext}`;
    const stored = await putPrivateObject(key, enhanced.buffer, enhanced.mimeType);

    const originalDataUrl = `data:${file.type};base64,${buf.toString("base64")}`;
    const enhancedDataUrl = `data:${enhanced.mimeType};base64,${enhanced.buffer.toString("base64")}`;

    return NextResponse.json({
      success: true,
      engine: mode === "ORIGINAL" ? "ORIGINAL" : "SHARP_LOCAL",
      mode,
      preset,
      cloudinaryPublicId: null,
      originalPreviewUrl: originalDataUrl,
      enhancedUrl: enhancedDataUrl,
      thumbnailUrl: enhancedDataUrl,
      storageDriver: stored.driver,
      storageKey: stored.storageKey,
      mimeType: enhanced.mimeType,
      sizeBytes: enhanced.buffer.length,
      fallbackReason: cldCfg
        ? "Cloudinary temporarily unreachable — automatically enhanced using built-in Auto-Clear."
        : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
