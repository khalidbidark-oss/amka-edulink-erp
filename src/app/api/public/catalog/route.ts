import { NextResponse } from "next/server";
import { getPublicCatalog } from "@/lib/public-catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const catalog = await getPublicCatalog();
  return NextResponse.json(catalog, {
    headers: {
      "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
    },
  });
}
