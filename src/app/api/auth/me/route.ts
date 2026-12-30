import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ user: null }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  let agentInfo: { agentId: string; agentCode: string; agencyName: string } | null = null;
  if (ctx.role === "AGENT" && ctx.agentProfileId) {
    const ap = await db.agentProfile.findUnique({
      where: { id: ctx.agentProfileId },
      select: { id: true, agentCode: true, agencyName: true },
    });
    if (ap) {
      agentInfo = { agentId: ap.id, agentCode: ap.agentCode, agencyName: ap.agencyName };
    }
  }

  return NextResponse.json(
    {
      user: {
        ...ctx,
        ...(agentInfo ?? {}),
      },
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
