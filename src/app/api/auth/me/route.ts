import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { getActiveCollegeSubscription } from "@/lib/college-subscriptions";
import { mapCollegeModulesToErpKeys } from "@/lib/college-modules";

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

  let subscriptionInfo = null;
  let effectiveModules = ctx.effectiveModules;
  const roleUpper = String(ctx.role).toUpperCase();
  if (roleUpper !== "SUPER_ADMIN" && roleUpper !== "AGENT" && ctx.collegeId) {
    subscriptionInfo = await getActiveCollegeSubscription(ctx.collegeId);
    if (subscriptionInfo?.hasSubscription && subscriptionInfo.enabledCollegeModules.length > 0) {
      const allowedBySub = new Set(
        mapCollegeModulesToErpKeys(subscriptionInfo.enabledCollegeModules)
      );
      effectiveModules = ctx.effectiveModules.filter((m) => allowedBySub.has(m));
    }
  }

  return NextResponse.json(
    {
      user: {
        ...ctx,
        effectiveModules,
        ...(agentInfo ?? {}),
        subscription: subscriptionInfo,
      },
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
