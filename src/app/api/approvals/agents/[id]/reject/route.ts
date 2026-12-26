import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AgentEnquiryStatus, Prisma, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "Please provide a rejection reason (min 3 characters)").max(400),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== UserRole.COLLEGE_ADMIN) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = rejectSchema.parse(body);
    const ipAddress = await getRequestIp();

    const existing = await db.agentEnquiry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Agent registration request not found." }, { status: 404 });
    }
    if (existing.status === AgentEnquiryStatus.APPROVED || existing.approvedAgentId) {
      return NextResponse.json(
        { error: "Cannot reject an agent request that is already approved." },
        { status: 409 }
      );
    }

    const updated = await db.$transaction(async (tx) => {
      const row = await tx.agentEnquiry.update({
        where: { id },
        data: {
          status: AgentEnquiryStatus.REJECTED,
          rejectionReason: parsed.reason,
          reviewedById: ctx.userId,
          reviewedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          collegeId: null,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "APPROVALS",
          action: "REJECT_AGENT_REGISTRATION",
          entityType: "AgentEnquiry",
          entityId: id,
          oldValue: { status: existing.status } as Prisma.InputJsonValue,
          newValue: { status: "REJECTED", reason: parsed.reason } as Prisma.InputJsonValue,
          ipAddress,
        },
      });
      return row;
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Agent registration request marked as Rejected.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
