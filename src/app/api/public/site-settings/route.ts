import { NextResponse } from "next/server";
import { getPublicSiteSettings } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/site-settings
 * Safe read-only endpoint returning ONLY public branding, CMS, contact,
 * visibility toggles, and SEO settings. NEVER exposes Cloudinary credentials
 * or any internal/user metadata.
 */
export async function GET() {
  const settings = await getPublicSiteSettings();
  return NextResponse.json(settings, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
