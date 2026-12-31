import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureMasterRegistryPhase3Schema } from "@/lib/master-registry-bootstrap";
import { STANDARD_15_ACTIONS } from "@/lib/permission-engine";

export const dynamic = "force-dynamic";

const patchAssignmentSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"]).optional(),
  allowedActions: z.array(z.enum(STANDARD_15_ACTIONS)).optional(),
  deniedActions: z.array(z.enum(STANDARD_15_ACTIONS)).optional(),
  expiresAt: z.string().trim().optional().nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const { id } = await context.params;
    const existing = await db.moduleAssignment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    }

    const parsed = patchAssignmentSchema.parse(await req.json());
    const updated = await db.moduleAssignment.update({
      where: { id },
      data: {
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
        ...(parsed.allowedActions !== undefined
          ? { allowedActionsJson: parsed.allowedActions }
          : {}),
        ...(parsed.deniedActions !== undefined
          ? { deniedActionsJson: parsed.deniedActions }
          : {}),
        ...(parsed.expiresAt !== undefined
          ? { expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null }
          : {}),
      },
    });

    const historyAction =
      parsed.status === "SUSPENDED"
        ? "SUSPEND"
        : parsed.status === "REVOKED"
          ? "REVOKE"
          : parsed.status === "ACTIVE" && existing.status !== "ACTIVE"
            ? "REACTIVATE"
            : "EDIT";

    await db.assignmentHistory.create({
      data: {
        assignmentId: updated.id,
        moduleId: existing.moduleId,
        action: historyAction,
        actorUserId: ctx.userId,
        organizationId: existing.organizationId,
        collegeId: existing.collegeId,
        previousStateJson: {
          status: existing.status,
          allowedActions: existing.allowedActionsJson,
        },
        newStateJson: {
          status: updated.status,
          allowedActions: updated.allowedActionsJson,
        },
        reason: parsed.reason || `${historyAction} via Master Control`,
      },
    });

    await writeAuditLog({
      ctx,
      organizationId: existing.organizationId,
      collegeId: existing.collegeId,
      module: "master_control",
      action: `ASSIGNMENT_${historyAction}`,
      entityType: "ModuleAssignment",
      entityId: updated.id,
      ipAddress: await getRequestIp(),
      oldValue: { status: existing.status },
      newValue: { status: updated.status },
    });

    return NextResponse.json({ assignment: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
