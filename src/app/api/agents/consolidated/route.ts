import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildConsolidatedThreeLedgerReport } from "@/lib/agent-consolidated-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    if (String(ctx.role).toUpperCase() === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const data = await buildConsolidatedThreeLedgerReport({
      sessionId: searchParams.get("sessionId")?.trim() || undefined,
      agentId: searchParams.get("agentId")?.trim() || undefined,
      collegeId: searchParams.get("collegeId")?.trim() || undefined,
      masterCourseId: searchParams.get("masterCourseId")?.trim() || undefined,
      approvalStatus: searchParams.get("approvalStatus")?.trim() || undefined,
      search: searchParams.get("search")?.trim() || undefined,
    });

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
