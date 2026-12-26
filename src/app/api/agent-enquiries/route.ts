import { NextRequest, NextResponse } from "next/server";
import { AgentEnquiryStatus, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.COLLEGE_ADMIN,
  UserRole.ADMISSION_STAFF,
];

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    if (!ALLOWED_ROLES.includes(ctx.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const statusParam = req.nextUrl.searchParams.get("status");
    const statusFilter =
      statusParam && statusParam in AgentEnquiryStatus
        ? (statusParam as AgentEnquiryStatus)
        : undefined;

    const enquiries = await db.agentEnquiry.findMany({
      where: statusFilter ? { status: statusFilter } : undefined,
      orderBy: { createdAt: "desc" },
    });

    const pendingCount = enquiries.filter((e) => e.status === AgentEnquiryStatus.PENDING).length;

    return NextResponse.json({
      data: enquiries,
      summary: {
        total: enquiries.length,
        pending: pendingCount,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
