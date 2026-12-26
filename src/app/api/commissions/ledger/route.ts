import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentScopedWhere } from "@/lib/tenant";
import { CommissionStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const status = req.nextUrl.searchParams.get("status") as CommissionStatus | null;

    // Agents ALWAYS locked to their own commission ledger
    const where = {
      ...buildAgentScopedWhere(ctx, requestedCollegeId),
      ...(status ? { status } : {}),
    };

    const data = await db.commissionLedger.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { id: true, name: true, code: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        application: {
          select: {
            id: true,
            applicationNo: true,
            applicantName: true,
            course: { select: { code: true } },
          },
        },
      },
    });

    const summary = {
      payable: data
        .filter((d) => d.status === CommissionStatus.PAYABLE)
        .reduce((s, d) => s + Number(d.amount), 0),
      paid: data
        .filter((d) => d.status === CommissionStatus.PAID)
        .reduce((s, d) => s + Number(d.amount), 0),
    };

    return NextResponse.json({ data, summary });
  } catch (err) {
    return handleApiError(err);
  }
}
