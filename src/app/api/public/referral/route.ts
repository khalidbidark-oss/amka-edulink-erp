import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/referral?code=AGT-0001
 * Privacy-safe validation for public Student Online Registration ?ref= auto-tagging.
 * Returns ONLY agencyName & agentCode (zero email/phone/bank leaks).
 */
export async function GET(req: NextRequest) {
  try {
    const code = req.nextUrl.searchParams.get("code")?.trim();
    if (!code || code.length < 3 || code.length > 40) {
      return NextResponse.json({ valid: false }, { headers: { "Cache-Control": "no-store" } });
    }

    await ensureAgents2026Schema();

    const agent = await db.agentProfile.findFirst({
      where: {
        status: "ACTIVE",
        isActive: true,
        OR: [
          { agentCode: { equals: code, mode: "insensitive" } },
          { referralSlug: { equals: code, mode: "insensitive" } },
        ],
      },
      select: { agentCode: true, agencyName: true },
    });

    if (!agent) {
      return NextResponse.json({ valid: false }, { headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json(
      {
        valid: true,
        agentCode: agent.agentCode,
        agencyName: agent.agencyName,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ valid: false }, { headers: { "Cache-Control": "no-store" } });
  }
}
