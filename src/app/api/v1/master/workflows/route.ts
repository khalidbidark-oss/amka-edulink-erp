import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";

export const dynamic = "force-dynamic";

const workflowSchema = z.object({
  code: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(140),
  entityType: z.enum(["APPLICATION", "AGENT_REQUEST", "LEAVE_REQUEST", "CUSTOM"]).default("APPLICATION"),
  steps: z
    .array(
      z.object({
        stepOrder: z.coerce.number().int().min(1),
        stepName: z.string().trim().min(2).max(100),
        assignedRole: z.string().trim().min(2).max(40),
        slaHours: z.coerce.number().int().positive().optional().nullable(),
        allowReturnForCorrection: z.boolean().optional().default(true),
      })
    )
    .min(1),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensurePhase5Engines2026Schema();

    const [workflows, instances] = await Promise.all([
      db.workflowDefinition.findMany({
        include: { steps: { orderBy: { stepOrder: "asc" } } },
        orderBy: { createdAt: "desc" },
      }),
      db.workflowInstance.findMany({
        include: {
          workflow: { select: { code: true, name: true } },
          logs: { orderBy: { createdAt: "desc" }, take: 5 },
        },
        orderBy: { updatedAt: "desc" },
        take: 40,
      }),
    ]);

    return NextResponse.json(
      { workflows, instances },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensurePhase5Engines2026Schema();

    const parsed = workflowSchema.parse(await req.json());
    const code = parsed.code.toUpperCase();

    const wf = await db.workflowDefinition.upsert({
      where: { code },
      update: {
        name: parsed.name,
        entityType: parsed.entityType,
        version: { increment: 1 },
      },
      create: {
        code,
        name: parsed.name,
        entityType: parsed.entityType,
        createdBy: ctx.userId,
      },
    });

    await db.workflowStep.deleteMany({ where: { workflowId: wf.id } });
    await db.workflowStep.createMany({
      data: parsed.steps.map((s) => ({
        workflowId: wf.id,
        stepOrder: s.stepOrder,
        stepName: s.stepName,
        assignedRole: s.assignedRole.toUpperCase(),
        slaHours: s.slaHours ?? null,
        allowReturnForCorrection: s.allowReturnForCorrection,
      })),
    });

    await writeAuditLog({
      ctx,
      module: "master_control",
      action: "UPSERT_WORKFLOW_DEFINITION",
      entityType: "WorkflowDefinition",
      entityId: wf.id,
      ipAddress: await getRequestIp(),
      newValue: { code: wf.code, stepsCount: parsed.steps.length },
    });

    return NextResponse.json({ workflow: wf }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
