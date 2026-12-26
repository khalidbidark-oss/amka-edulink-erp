import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user: ctx });
}
