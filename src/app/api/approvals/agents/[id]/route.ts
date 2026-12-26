import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

/**
 * DELETE /api/approvals/agents/[id]
 * STRICTLY SUPER_ADMIN only — deletes an Agent registration enquiry row while keeping
 * any already-approved Agent login / User account completely intact.
 */
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete agent registration entries." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.agentEnquiry.findUnique({ where: { id } });
      if (!existing) {
        return { error: "Agent registration request not found.", status: 404 as const };
      }

      const snapshot = {
        enquiryId: existing.id,
        referenceNo: existing.referenceNo,
        fullName: existing.fullName,
        agencyName: existing.agencyName,
        phone: existing.phone,
        email: existing.email,
        cityState: existing.cityState,
        courseNames: existing.courseNames,
        status: existing.status,
        wasApprovedAgentKept: Boolean(existing.approvedAgentId),
        approvedAgentId: existing.approvedAgentId ?? null,
        deletedBy: ctx.email,
        deletedAt: new Date().toISOString(),
      };

      await tx.auditLog.create({
        data: {
          collegeId: null,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "APPROVALS",
          action: "DELETE_AGENT_REGISTRATION",
          entityType: "AgentEnquiry",
          entityId: existing.id,
          oldValue: snapshot as Prisma.InputJsonValue,
          newValue: { deleted: true } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      await tx.agentEnquiry.delete({ where: { id } });

      return {
        referenceNo: existing.referenceNo,
        agencyName: existing.agencyName,
        keptApprovedAgent: Boolean(existing.approvedAgentId),
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        success: true,
        data: result,
        message: result.keptApprovedAgent
          ? `Deleted enquiry ${result.referenceNo} (${result.agencyName}). Active agent login kept intact.`
          : `Permanently deleted agent registration ${result.referenceNo} (${result.agencyName}).`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
