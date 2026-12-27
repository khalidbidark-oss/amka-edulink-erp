import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { GalleryCategory } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { putPrivateObject, validateUploadedImage } from "@/lib/storage";
import {
  buildTransformationUrls,
  enhanceWithSharp,
  getCloudinaryConfig,
  uploadBufferToCloudinary,
  type EnhanceMode,
  type EnhancePreset,
} from "@/lib/cloudinary-ai";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("gallery:read");
    const category = req.nextUrl.searchParams.get("category");
    const collegeId = req.nextUrl.searchParams.get("collegeId");

    const rows = await db.galleryPhoto.findMany({
      where: {
        ...(category === "COLLEGE_PHOTO" || category === "PROGRAM_PHOTO"
          ? { category }
          : {}),
        ...(collegeId ? { collegeId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { id: true, name: true, code: true } },
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    const data = rows.map((r) => ({
      ...r,
      imageUrl: r.imageUrl || `/api/public/media/${r.id}`,
    }));

    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("gallery:manage");
    const contentType = req.headers.get("content-type") || "";

    let title = "";
    let caption = "";
    let categoryRaw = "COLLEGE_PHOTO";
    let collegeIdRaw = "";
    let eventDateRaw = "";
    let isPublished = true;
    let cloudinaryPublicId: string | null = null;
    let imageUrl: string | null = null;
    let originalUrl: string | null = null;
    let enhancementMode: string | null = null;
    let enhancementEngine: string | null = null;
    let storageDriver = "blob";
    let storageKey = "";
    let mimeType = "image/webp";
    let sizeBytes = 0;

    if (contentType.includes("application/json")) {
      const body = await req.json();
      title = String(body.title ?? "").trim();
      caption = String(body.caption ?? "").trim();
      categoryRaw = String(body.category ?? "COLLEGE_PHOTO").trim();
      collegeIdRaw = String(body.collegeId ?? "").trim();
      eventDateRaw = String(body.eventDate ?? "").trim();
      isPublished = body.isPublished !== false;
      cloudinaryPublicId = body.cloudinaryPublicId ? String(body.cloudinaryPublicId) : null;
      imageUrl = body.imageUrl ? String(body.imageUrl) : null;
      originalUrl = body.originalUrl ? String(body.originalUrl) : null;
      enhancementMode = body.enhancementMode ? String(body.enhancementMode) : null;
      enhancementEngine = body.enhancementEngine ? String(body.enhancementEngine) : null;
      storageDriver = String(body.storageDriver ?? (cloudinaryPublicId ? "cloudinary" : "blob"));
      storageKey = String(body.storageKey ?? cloudinaryPublicId ?? "");
      mimeType = String(body.mimeType ?? "image/webp");
      sizeBytes = Number(body.sizeBytes ?? 0);

      if (!storageKey && !imageUrl) {
        return NextResponse.json({ error: "Missing uploaded photo reference." }, { status: 400 });
      }
    } else {
      const formData = await req.formData();
      const file = formData.get("file");
      title = String(formData.get("title") ?? "").trim();
      caption = String(formData.get("caption") ?? "").trim();
      categoryRaw = String(formData.get("category") ?? "COLLEGE_PHOTO").trim();
      collegeIdRaw = String(formData.get("collegeId") ?? "").trim();
      eventDateRaw = String(formData.get("eventDate") ?? "").trim();
      isPublished = String(formData.get("isPublished") ?? "true") !== "false";
      const modeRaw = String(formData.get("mode") ?? "AUTO_CLEAR").toUpperCase();
      const mode: EnhanceMode =
        modeRaw === "SUPER_CLEAR" ? "SUPER_CLEAR" : modeRaw === "ORIGINAL" ? "ORIGINAL" : "AUTO_CLEAR";
      const presetRaw = String(formData.get("preset") ?? "AUTO").toUpperCase();
      const preset: EnhancePreset =
        presetRaw === "INDOOR" ? "INDOOR" : presetRaw === "OUTDOOR" ? "OUTDOOR" : "AUTO";

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Please select a photo to upload." }, { status: 400 });
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const validation = validateUploadedImage(buf, file.type);
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }

      const cldCfg = await getCloudinaryConfig();
      if (cldCfg) {
        try {
          const uploaded = await uploadBufferToCloudinary(cldCfg, buf, `${cldCfg.folder}/gallery`);
          const urls = buildTransformationUrls(cldCfg.cloudName, uploaded.publicId, {
            mode,
            preset,
            isPortrait: false,
          });
          cloudinaryPublicId = uploaded.publicId;
          imageUrl = urls.enhancedUrl;
          originalUrl = urls.originalPreviewUrl;
          enhancementMode = mode;
          enhancementEngine = urls.engine;
          storageDriver = "cloudinary";
          storageKey = uploaded.publicId;
          mimeType = file.type;
          sizeBytes = uploaded.bytes || buf.length;
        } catch {
          // Fall back silently to sharp
        }
      }

      if (!storageKey) {
        const enhanced = await enhanceWithSharp(buf, { mode, preset, isPortrait: false });
        const key = `gallery/${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${enhanced.ext}`;
        const stored = await putPrivateObject(key, enhanced.buffer, enhanced.mimeType);
        storageDriver = stored.driver;
        storageKey = stored.storageKey;
        mimeType = enhanced.mimeType;
        sizeBytes = enhanced.buffer.length;
        enhancementMode = mode;
        enhancementEngine = mode === "ORIGINAL" ? "ORIGINAL" : "SHARP_LOCAL";
      }
    }

    if (title.length < 2) {
      return NextResponse.json({ error: "Please enter a photo title." }, { status: 400 });
    }

    const category: GalleryCategory =
      categoryRaw === "PROGRAM_PHOTO"
        ? GalleryCategory.PROGRAM_PHOTO
        : GalleryCategory.COLLEGE_PHOTO;

    let collegeId: string | null = null;
    if (collegeIdRaw) {
      const col = await db.college.findUnique({ where: { id: collegeIdRaw }, select: { id: true } });
      if (!col) return NextResponse.json({ error: "Selected college not found." }, { status: 400 });
      collegeId = col.id;
    }

    let eventDate: Date | null = null;
    if (eventDateRaw) {
      const parsed = new Date(`${eventDateRaw}T12:00:00.000Z`);
      if (!Number.isNaN(parsed.getTime())) eventDate = parsed;
    }

    const created = await db.galleryPhoto.create({
      data: {
        collegeId,
        uploadedById: ctx.userId,
        title: title.slice(0, 140),
        caption: caption ? caption.slice(0, 500) : null,
        category,
        eventDate,
        storageDriver,
        storageKey,
        cloudinaryPublicId,
        imageUrl,
        originalUrl,
        enhancementMode,
        enhancementEngine,
        mimeType,
        sizeBytes,
        isPublished,
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "GALLERY",
      action: "UPLOAD_PHOTO",
      entityType: "GalleryPhoto",
      entityId: created.id,
      newValue: { title: created.title, category: created.category, engine: enhancementEngine, isPublished },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: { ...created, imageUrl: created.imageUrl || `/api/public/media/${created.id}` } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
