import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { buildAgentReportData } from "@/lib/agent-reports-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { agent } = await requireAgentSession();
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;
    const department = searchParams.get("department")?.trim() || undefined;

    const data = await buildAgentReportData({
      agentId: agent.id,
      sessionId,
      department,
    });

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
