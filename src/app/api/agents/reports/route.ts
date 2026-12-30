import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentReportData } from "@/lib/agent-reports-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("agents:read");
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agentId")?.trim() || undefined;
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;
    const department = searchParams.get("department")?.trim() || undefined;

    const data = await buildAgentReportData({ agentId, sessionId, department });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
