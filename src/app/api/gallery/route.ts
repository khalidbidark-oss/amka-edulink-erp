import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { GalleryCategory } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { putPrivateObject, validateUploadedImage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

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
      imageUrl: `/api/public/media/${r.id}`,
    }));

    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("gallery:manage");
    const formData = await req.formData();

    const file = formData.get("file");
    const title = String(formData.get("title") ?? "").trim();
    const caption = String(formData.get("caption") ?? "").trim();
    const categoryRaw = String(formData.get("category") ?? "COLLEGE_PHOTO").trim();
    const collegeIdRaw = String(formData.get("collegeId") ?? "").trim();
    const eventDateRaw = String(formData.get("eventDate") ?? "").trim();
    const isPublished = String(formData.get("isPublished") ?? "true") !== "false";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select a photo to upload." }, { status: 400 });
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
      if (!col) {
        return NextResponse.json({ error: "Selected college not found." }, { status: 400 });
      }
      collegeId = col.id;
    }

    let eventDate: Date | null = null;
    if (eventDateRaw) {
      const parsed = new Date(`${eventDateRaw}T12:00:00.000Z`);
      if (!Number.isNaN(parsed.getTime())) eventDate = parsed;
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedImage(buf, file.type);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const ext = MIME_EXT[file.type] ?? "jpg";
    const storageKey = `gallery/${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${ext}`;
    const stored = await putPrivateObject(storageKey, buf, file.type);

    const created = await db.galleryPhoto.create({
      data: {
        collegeId,
        uploadedById: ctx.userId,
        title: title.slice(0, 140),
        caption: caption ? caption.slice(0, 500) : null,
        category,
        eventDate,
        storageDriver: stored.driver,
        storageKey: stored.storageKey,
        mimeType: file.type,
        sizeBytes: buf.length,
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
      newValue: { title: created.title, category: created.category, isPublished },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: { ...created, imageUrl: `/api/public/media/${created.id}` } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
