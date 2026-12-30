import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("agents:read");
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status")?.trim().toUpperCase() || "";
    const search = searchParams.get("search")?.trim().toLowerCase() || "";

    const allRows = await db.agentEnquiry.findMany({
      orderBy: { createdAt: "desc" },
    });

    const summary = {
      pending: allRows.filter((r) => r.status === "PENDING" || r.status === "CONTACTED").length,
      approved: allRows.filter((r) => r.status === "APPROVED").length,
      rejected: allRows.filter((r) => r.status === "REJECTED").length,
      total: allRows.length,
    };

    let filtered = allRows;
    if (status === "PENDING") {
      filtered = filtered.filter((r) => r.status === "PENDING" || r.status === "CONTACTED");
    } else if (status && ["APPROVED", "REJECTED"].includes(status)) {
      filtered = filtered.filter((r) => r.status === status);
    }

    if (search) {
      filtered = filtered.filter(
        (r) =>
          r.agencyName.toLowerCase().includes(search) ||
          r.fullName.toLowerCase().includes(search) ||
          r.phone.toLowerCase().includes(search) ||
          r.email.toLowerCase().includes(search) ||
          r.cityState.toLowerCase().includes(search) ||
          (r.referenceNo ?? "").toLowerCase().includes(search)
      );
    }

    return NextResponse.json(
      {
        summary,
        requests: filtered.map((r) => ({
          id: r.id,
          referenceNo: r.referenceNo,
          fullName: r.fullName,
          agencyName: r.agencyName,
          phone: r.phone,
          email: r.email,
          cityState: r.cityState,
          courseIds: r.courseIds,
          courseNames: r.courseNames,
          experienceIntake: r.experienceIntake,
          notes: r.notes,
          status: r.status,
          source: "Public Website",
          approvedAgentId: r.approvedAgentId,
          rejectionReason: r.rejectionReason,
          reviewedAt: r.reviewedAt,
          createdAt: r.createdAt,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
