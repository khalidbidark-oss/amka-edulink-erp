import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Public image streaming route for ONLY:
 * - Published GalleryPhoto items (isPublished = true)
 * - Custom site logo (id = "site-logo")
 * Private student documents can never be read through this route.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  let driver: string;
  let storageKey: string;
  let mimeType: string;

  if (id === "site-logo") {
    const setting = await db.siteSetting.findUnique({
      where: { key: "custom_logo" },
    });
    if (!setting) {
      return NextResponse.json({ error: "No custom logo uploaded." }, { status: 404 });
    }
    driver = setting.driver || "blob";
    storageKey = setting.value;
    mimeType = setting.mimeType || "image/png";
  } else {
    const photo = await db.galleryPhoto.findFirst({
      where: { id, isPublished: true },
      select: { storageDriver: true, storageKey: true, mimeType: true, imageUrl: true },
    });
    if (!photo) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    if (photo.imageUrl && photo.imageUrl.startsWith("https://")) {
      return NextResponse.redirect(photo.imageUrl, 302);
    }
    driver = photo.storageDriver;
    storageKey = photo.storageKey;
    mimeType = photo.mimeType;
  }

  if (driver === "blob") {
    try {
      const result = await readPrivateBlobObject(storageKey);
      if (!result || result.statusCode !== 200) {
        return NextResponse.json({ error: "Image not found." }, { status: 404 });
      }
      return new NextResponse(result.stream, {
        headers: {
          "Content-Type": result.blob.contentType || mimeType,
          "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return NextResponse.json({ error: "Failed to load image." }, { status: 500 });
    }
  }

  try {
    const buf = await readLocalPrivateObject(storageKey);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image not found." }, { status: 404 });
  }
}
