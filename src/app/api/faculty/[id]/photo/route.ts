import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import {
  putPrivateObject,
  readLocalPrivateObject,
  readPrivateBlobObject,
  validateUploadedImage,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * GET /api/faculty/[id]/photo
 * Serves faculty photo ONLY if staff is published on website (public) OR caller is authenticated ERP user.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const staff = await db.staffProfile.findUnique({
      where: { id },
      select: { photoKey: true, photoDriver: true, showOnWebsite: true, status: true },
    });
    if (!staff?.photoKey) {
      return new NextResponse("Not found", { status: 404 });
    }

    // Strict privacy: unpublished faculty photos require login!
    if (!(staff.showOnWebsite && staff.status === "ACTIVE")) {
      await requirePermission("attendance:read");
    }

    const driver = staff.photoDriver || "blob";
    if (driver === "blob") {
      const result = await readPrivateBlobObject(staff.photoKey);
      if (!result || result.statusCode !== 200) {
        return new NextResponse("Not found", { status: 404 });
      }
      return new NextResponse(result.stream, {
        headers: {
          "Content-Type": result.blob.contentType || "image/jpeg",
          "Cache-Control": staff.showOnWebsite
            ? "public, max-age=300"
            : "private, max-age=120",
        },
      });
    }

    const buf = await readLocalPrivateObject(staff.photoKey);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": staff.showOnWebsite
          ? "public, max-age=300"
          : "private, max-age=120",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const staff = await db.staffProfile.findUnique({ where: { id }, select: { id: true, collegeId: true } });
    if (!staff) {
      return NextResponse.json({ error: "Faculty not found." }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please attach a photo file." }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const valid = validateUploadedImage(buf, file.type);
    if (!valid.valid) {
      return NextResponse.json({ error: valid.error }, { status: 400 });
    }

    const safeExt =
      file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const storageKey = `faculty-photos/${staff.id}-${Date.now()}.${safeExt}`;
    const stored = await putPrivateObject(storageKey, buf, file.type);

    await db.staffProfile.update({
      where: { id: staff.id },
      data: {
        photoKey: stored.storageKey,
        photoDriver: stored.driver,
      },
    });

    return NextResponse.json({
      success: true,
      photoUrl: `/api/faculty/${staff.id}/photo?v=${Date.now()}`,
      message: "Faculty photo uploaded.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
