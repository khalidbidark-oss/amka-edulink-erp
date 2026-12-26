import { NextResponse } from "next/server";
import { getPublicUniqueCourses } from "@/lib/public-catalog";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Returns ALL active courses deduplicated by course name (case-insensitive).
 * NEVER exposes college names, codes, or college mappings.
 */
export async function GET() {
  const courses = await getPublicUniqueCourses();
  return NextResponse.json(
    {
      courses,
      count: courses.length,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
