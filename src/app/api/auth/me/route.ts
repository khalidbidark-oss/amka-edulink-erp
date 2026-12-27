import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ user: null }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    { user: ctx },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
