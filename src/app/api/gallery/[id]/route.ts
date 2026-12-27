import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { GalleryCategory } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  deletePrivateObject,
  putPrivateObject,
  readLocalPrivateObject,
  readPrivateBlobObject,
} from "@/lib/storage";
import {
  buildTransformationUrls,
  destroyCloudinaryAsset,
  enhanceWithSharp,
  getCloudinaryConfig,
  uploadBufferToCloudinary,
  type EnhanceMode,
  type EnhancePreset,
} from "@/lib/cloudinary-ai";

export const dynamic = "force-dynamic";

const updateGallerySchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  caption: z.string().trim().max(500).optional().or(z.literal("")),
  category: z.nativeEnum(GalleryCategory).optional(),
  collegeId: z.string().optional().nullable(),
  eventDate: z.string().optional().nullable(),
  isPublished: z.boolean().optional(),
  action: z.enum(["UPDATE", "RE_ENHANCE"]).optional(),
  mode: z.enum(["AUTO_CLEAR", "SUPER_CLEAR", "ORIGINAL"]).optional(),
  preset: z.enum(["AUTO", "INDOOR", "OUTDOOR"]).optional(),
});

async function readExistingBuffer(driver: string, storageKey: string): Promise<Buffer | null> {
  try {
    if (driver === "blob") {
      const res = await readPrivateBlobObject(storageKey);
      if (!res || res.statusCode !== 200) return null;
      const chunks: Buffer[] = [];
      const reader = res.stream.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    }
    return await readLocalPrivateObject(storageKey);
  } catch {
    return null;
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("gallery:manage");
    const { id } = await context.params;
    const existing = await db.galleryPhoto.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }

    const parsed = updateGallerySchema.parse(await req.json());

    if (parsed.action === "RE_ENHANCE") {
      const mode: EnhanceMode = parsed.mode ?? "AUTO_CLEAR";
      const preset: EnhancePreset = parsed.preset ?? "AUTO";
      const cldCfg = await getCloudinaryConfig();

      let nextPublicId = existing.cloudinaryPublicId;
      let nextImageUrl = existing.imageUrl;
      let nextOriginalUrl = existing.originalUrl;
      let nextEngine = existing.enhancementEngine;
      let nextStorageDriver = existing.storageDriver;
      let nextStorageKey = existing.storageKey;

      if (cldCfg && existing.cloudinaryPublicId) {
        const urls = buildTransformationUrls(cldCfg.cloudName, existing.cloudinaryPublicId, {
          mode,
          preset,
          isPortrait: false,
        });
        nextImageUrl = urls.enhancedUrl;
        nextOriginalUrl = urls.originalPreviewUrl;
        nextEngine = urls.engine;
      } else {
        const buf = await readExistingBuffer(existing.storageDriver, existing.storageKey);
        if (!buf) {
          return NextResponse.json({ error: "Could not read original image to re-enhance." }, { status: 400 });
        }
        if (cldCfg) {
          const uploaded = await uploadBufferToCloudinary(cldCfg, buf, `${cldCfg.folder}/gallery`);
          const urls = buildTransformationUrls(cldCfg.cloudName, uploaded.publicId, {
            mode,
            preset,
            isPortrait: false,
          });
          nextPublicId = uploaded.publicId;
          nextImageUrl = urls.enhancedUrl;
          nextOriginalUrl = urls.originalPreviewUrl;
          nextEngine = urls.engine;
          nextStorageDriver = "cloudinary";
          nextStorageKey = uploaded.publicId;
        } else {
          const enh = await enhanceWithSharp(buf, { mode, preset, isPortrait: false });
          const stored = await putPrivateObject(
            `gallery/${Date.now()}-reenhanced.${enh.ext}`,
            enh.buffer,
            enh.mimeType
          );
          nextStorageDriver = stored.driver;
          nextStorageKey = stored.storageKey;
          nextImageUrl = null;
          nextEngine = "SHARP_LOCAL";
        }
      }

      const updated = await db.galleryPhoto.update({
        where: { id },
        data: {
          cloudinaryPublicId: nextPublicId,
          imageUrl: nextImageUrl,
          originalUrl: nextOriginalUrl,
          storageDriver: nextStorageDriver,
          storageKey: nextStorageKey,
          enhancementMode: mode,
          enhancementEngine: nextEngine,
        },
        include: {
          college: { select: { id: true, name: true, code: true } },
          uploadedBy: { select: { id: true, fullName: true } },
        },
      });

      await writeAuditLog({
        ctx,
        collegeId: updated.collegeId,
        module: "GALLERY",
        action: "RE_ENHANCE_PHOTO",
        entityType: "GalleryPhoto",
        entityId: id,
        newValue: { mode, preset, engine: nextEngine },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({
        data: { ...updated, imageUrl: updated.imageUrl || `/api/public/media/${updated.id}` },
        message: nextEngine === "CLOUDINARY_AI"
          ? `Photo upgraded with Cloudinary AI (${mode})!`
          : "Photo enhanced with built-in Auto-Clear!",
      });
    }

    const updated = await db.galleryPhoto.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.caption !== undefined ? { caption: parsed.caption || null } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
        ...(parsed.collegeId !== undefined ? { collegeId: parsed.collegeId || null } : {}),
        ...(parsed.eventDate !== undefined
          ? { eventDate: parsed.eventDate ? new Date(`${parsed.eventDate}T12:00:00.000Z`) : null }
          : {}),
        ...(parsed.isPublished !== undefined ? { isPublished: parsed.isPublished } : {}),
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: updated.collegeId,
      module: "GALLERY",
      action: "UPDATE_PHOTO",
      entityType: "GalleryPhoto",
      entityId: id,
      newValue: { title: updated.title, category: updated.category, isPublished: updated.isPublished },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: { ...updated, imageUrl: updated.imageUrl || `/api/public/media/${updated.id}` },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("gallery:manage");
    const { id } = await context.params;
    const existing = await db.galleryPhoto.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }

    await db.galleryPhoto.delete({ where: { id } });
    if (existing.cloudinaryPublicId) {
      await destroyCloudinaryAsset(existing.cloudinaryPublicId);
    }
    if (existing.storageDriver !== "cloudinary") {
      await deletePrivateObject(existing.storageDriver, existing.storageKey);
    }

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "GALLERY",
      action: "DELETE_PHOTO",
      entityType: "GalleryPhoto",
      entityId: id,
      oldValue: { title: existing.title, cloudinaryPublicId: existing.cloudinaryPublicId },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
