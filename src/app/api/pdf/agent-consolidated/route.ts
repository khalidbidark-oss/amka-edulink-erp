import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildConsolidatedThreeLedgerReport } from "@/lib/agent-consolidated-data";
import { generateConsolidated3LedgerPdfBuffer } from "@/lib/pdf/agent-consolidated-pdf";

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

    const pdf = await generateConsolidated3LedgerPdfBuffer(data);
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="amka-3ledger-consolidated-report.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
