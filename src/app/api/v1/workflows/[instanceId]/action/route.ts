import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";
import { executeWorkflowAction } from "@/lib/workflow-engine";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["SUBMIT", "APPROVE", "REJECT", "RETURN_FOR_CORRECTION", "RESUBMIT", "REASSIGN"]),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ instanceId: string }> }
) {
  try {
    await requireAuth();
    await ensurePhase5Engines2026Schema();
    const { instanceId } = await context.params;

    const instance = await db.workflowInstance.findUnique({
      where: { id: instanceId },
      include: {
        workflow: { include: { steps: { orderBy: { stepOrder: "asc" } } } },
        logs: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!instance) {
      return NextResponse.json({ error: "Workflow instance not found" }, { status: 404 });
    }

    return NextResponse.json({ instance }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ instanceId: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (
      !["SUPER_ADMIN", "ORG_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "AGENT"].includes(
        String(ctx.role).toUpperCase()
      )
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { instanceId } = await context.params;
    const parsed = actionSchema.parse(await req.json());

    const updated = await executeWorkflowAction({
      ctx,
      instanceId,
      action: parsed.action,
      remarks: parsed.remarks,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ instance: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
