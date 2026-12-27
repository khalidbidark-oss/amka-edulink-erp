import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { loadDashboardSummary } from "@/lib/dashboard-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const sp = req.nextUrl.searchParams;
    const summary = await loadDashboardSummary(ctx, {
      collegeId: sp.get("collegeId"),
      sessionId: sp.get("sessionId"),
      period: sp.get("period"),
      date: sp.get("date"),
    });
    return NextResponse.json(summary, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
