import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";
import { parseDbDataUri, PUBLIC_SLUG_TO_DB_KEY } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

function buildMediaHeaders(mimeType: string, cacheControl: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": mimeType,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  };
  if (mimeType === "image/svg+xml") {
    headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  }
  return headers;
}

/**
 * Public image streaming route for ONLY:
 * - Published GalleryPhoto items (isPublished = true)
 * - Public branding assets (site-logo, logo-dark, favicon, hero-banner, og-image)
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

  const brandingDbKey = PUBLIC_SLUG_TO_DB_KEY[id];
  if (brandingDbKey) {
    const setting = await db.siteSetting.findUnique({
      where: { key: brandingDbKey },
    });
    if (!setting) {
      return NextResponse.json({ error: "Asset not uploaded." }, { status: 404 });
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

  // Database base64 fallback storage (logos, favicons, banners, OG images)
  if (driver === "db") {
    const decoded = parseDbDataUri(storageKey);
    if (!decoded) {
      return NextResponse.json({ error: "Corrupt image payload." }, { status: 500 });
    }
    return new NextResponse(new Uint8Array(decoded.buffer), {
      headers: buildMediaHeaders(
        decoded.mimeType || mimeType,
        "public, max-age=3600, stale-while-revalidate=86400"
      ),
    });
  }

  if (driver === "blob") {
    try {
      const result = await readPrivateBlobObject(storageKey);
      if (!result || result.statusCode !== 200) {
        return NextResponse.json({ error: "Image not found." }, { status: 404 });
      }
      return new NextResponse(result.stream, {
        headers: buildMediaHeaders(
          result.blob.contentType || mimeType,
          "public, max-age=3600, stale-while-revalidate=86400"
        ),
      });
    } catch {
      return NextResponse.json({ error: "Failed to load image." }, { status: 500 });
    }
  }

  try {
    const buf = await readLocalPrivateObject(storageKey);
    return new NextResponse(new Uint8Array(buf), {
      headers: buildMediaHeaders(mimeType, "public, max-age=3600"),
    });
  } catch {
    return NextResponse.json({ error: "Image not found." }, { status: 404 });
  }
}
