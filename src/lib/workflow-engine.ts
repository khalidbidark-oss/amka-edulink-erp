import { db } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { sendInAppNotification } from "@/lib/notifications";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";
import type { AuthContext } from "@/lib/tenant";

export type WorkflowStatus =
  | "PENDING"
  | "IN_REVIEW"
  | "RETURNED_FOR_CORRECTION"
  | "RESUBMITTED"
  | "APPROVED"
  | "REJECTED";

export type WorkflowAction =
  | "SUBMIT"
  | "APPROVE"
  | "REJECT"
  | "RETURN_FOR_CORRECTION"
  | "RESUBMIT"
  | "REASSIGN";

/**
 * Pure workflow state transition validator.
 * Prevents invalid state jumps (e.g., mutating an already APPROVED/REJECTED instance).
 */
export function validateWorkflowTransition(
  currentStatus: string,
  action: WorkflowAction
): { valid: boolean; nextStatus?: WorkflowStatus; error?: string } {
  const cur = String(currentStatus).toUpperCase();

  if (cur === "APPROVED" || cur === "REJECTED") {
    return { valid: false, error: `Workflow already finalized (${cur})` };
  }

  switch (action) {
    case "SUBMIT":
      if (cur === "PENDING") return { valid: true, nextStatus: "IN_REVIEW" };
      return { valid: false, error: `Cannot SUBMIT from ${cur}` };
    case "RETURN_FOR_CORRECTION":
      if (["PENDING", "IN_REVIEW", "RESUBMITTED"].includes(cur)) {
        return { valid: true, nextStatus: "RETURNED_FOR_CORRECTION" };
      }
      return { valid: false, error: `Cannot RETURN_FOR_CORRECTION from ${cur}` };
    case "RESUBMIT":
      if (cur === "RETURNED_FOR_CORRECTION") {
        return { valid: true, nextStatus: "RESUBMITTED" };
      }
      return { valid: false, error: `Cannot RESUBMIT from ${cur}` };
    case "APPROVE":
      if (["PENDING", "IN_REVIEW", "RESUBMITTED"].includes(cur)) {
        return { valid: true, nextStatus: "APPROVED" };
      }
      return { valid: false, error: `Cannot APPROVE from ${cur}` };
    case "REJECT":
      if (["PENDING", "IN_REVIEW", "RESUBMITTED", "RETURNED_FOR_CORRECTION"].includes(cur)) {
        return { valid: true, nextStatus: "REJECTED" };
      }
      return { valid: false, error: `Cannot REJECT from ${cur}` };
    case "REASSIGN":
      return { valid: true, nextStatus: cur as WorkflowStatus };
    default:
      return { valid: false, error: `Unknown workflow action ${action}` };
  }
}

export async function ensureWorkflowInstance(params: {
  workflowCode?: string;
  entityType: string;
  entityId: string;
  organizationId?: string | null;
  collegeId?: string | null;
  startedBy?: string | null;
}) {
  await ensurePhase5Engines2026Schema();

  const existing = await db.workflowInstance.findFirst({
    where: { entityType: params.entityType, entityId: params.entityId },
    include: {
      workflow: { include: { steps: { orderBy: { stepOrder: "asc" } } } },
      logs: { orderBy: { createdAt: "desc" } },
    },
  });
  if (existing) return existing;

  const wf = await db.workflowDefinition.findFirst({
    where: {
      ...(params.workflowCode ? { code: params.workflowCode } : { entityType: params.entityType }),
      isActive: true,
    },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });
  if (!wf) return null;

  const firstStep = wf.steps[0];
  const dueAt = firstStep?.slaHours
    ? new Date(Date.now() + firstStep.slaHours * 3600 * 1000)
    : null;

  return db.workflowInstance.create({
    data: {
      workflowId: wf.id,
      entityType: params.entityType,
      entityId: params.entityId,
      organizationId: params.organizationId ?? null,
      collegeId: params.collegeId ?? null,
      currentStepOrder: firstStep?.stepOrder ?? 1,
      status: "PENDING",
      dueAt,
      startedBy: params.startedBy ?? null,
    },
    include: {
      workflow: { include: { steps: { orderBy: { stepOrder: "asc" } } } },
      logs: { orderBy: { createdAt: "desc" } },
    },
  });
}

export async function executeWorkflowAction(params: {
  ctx: AuthContext;
  instanceId: string;
  action: WorkflowAction;
  remarks?: string | null;
  ipAddress?: string | null;
}) {
  await ensurePhase5Engines2026Schema();

  const instance = await db.workflowInstance.findUnique({
    where: { id: params.instanceId },
    include: { workflow: { include: { steps: { orderBy: { stepOrder: "asc" } } } } },
  });
  if (!instance) {
    throw new Error("Workflow instance not found");
  }

  if (params.action === "RETURN_FOR_CORRECTION" && !params.remarks?.trim()) {
    throw new Error("Remarks are required when returning for correction");
  }

  const check = validateWorkflowTransition(instance.status, params.action);
  if (!check.valid || !check.nextStatus) {
    throw new Error(check.error || "Invalid workflow transition");
  }

  const steps = instance.workflow.steps;
  const maxStep = steps.length > 0 ? steps[steps.length - 1].stepOrder : instance.currentStepOrder;

  let nextStepOrder = instance.currentStepOrder;
  let finalStatus: WorkflowStatus = check.nextStatus;

  if (params.action === "APPROVE" && instance.currentStepOrder < maxStep) {
    nextStepOrder = instance.currentStepOrder + 1;
    finalStatus = "IN_REVIEW";
  }

  const updated = await db.workflowInstance.update({
    where: { id: instance.id },
    data: {
      status: finalStatus,
      currentStepOrder: nextStepOrder,
      ...(finalStatus === "APPROVED" || finalStatus === "REJECTED"
        ? { completedAt: new Date() }
        : {}),
    },
  });

  await db.workflowActionLog.create({
    data: {
      instanceId: instance.id,
      stepOrder: instance.currentStepOrder,
      action: params.action,
      actorUserId: params.ctx.userId,
      remarks: params.remarks?.trim() || null,
    },
  });

  await writeAuditLog({
    ctx: params.ctx,
    organizationId: instance.organizationId,
    collegeId: instance.collegeId,
    module: "workflows",
    action: `WORKFLOW_${params.action}`,
    entityType: instance.entityType,
    entityId: instance.entityId,
    ipAddress: params.ipAddress ?? null,
    oldValue: { status: instance.status, step: instance.currentStepOrder },
    newValue: { status: finalStatus, step: nextStepOrder, remarks: params.remarks ?? null },
  });

  if (instance.startedBy && instance.startedBy !== params.ctx.userId) {
    await sendInAppNotification({
      recipientUserId: instance.startedBy,
      organizationId: instance.organizationId,
      collegeId: instance.collegeId,
      category: "WORKFLOW",
      title: `Workflow Update: ${finalStatus.replaceAll("_", " ")}`,
      message: params.remarks?.trim()
        ? `${instance.entityType} (${instance.entityId}): ${params.remarks.trim()}`
        : `${instance.entityType} moved to ${finalStatus}.`,
      actionUrl: "/approvals",
      entityType: instance.entityType,
      entityId: instance.entityId,
    });
  }

  return updated;
}
