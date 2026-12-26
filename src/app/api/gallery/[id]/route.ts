import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { GalleryCategory } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { deletePrivateObject } from "@/lib/storage";

const updateGallerySchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  caption: z.string().trim().max(500).optional().or(z.literal("")),
  category: z.nativeEnum(GalleryCategory).optional(),
  collegeId: z.string().optional().nullable(),
  eventDate: z.string().optional().nullable(),
  isPublished: z.boolean().optional(),
});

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

    const body = await req.json();
    const parsed = updateGallerySchema.parse(body);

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
      data: { ...updated, imageUrl: `/api/public/media/${updated.id}` },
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
    await deletePrivateObject(existing.storageDriver, existing.storageKey);

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "GALLERY",
      action: "DELETE_PHOTO",
      entityType: "GalleryPhoto",
      entityId: id,
      oldValue: { title: existing.title },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
