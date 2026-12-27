import { NextRequest, NextResponse } from "next/server";
import { CommissionCalcType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { computeRulePriority, UNLOCK_TRIGGERS } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

const ruleUpdateSchema = z.object({
  label: z.string().trim().min(2).max(160).optional(),
  collegeId: z.string().trim().optional().nullable().or(z.literal("")),
  courseId: z.string().trim().optional().nullable().or(z.literal("")),
  academicSessionId: z.string().trim().optional().nullable().or(z.literal("")),
  agentId: z.string().trim().optional().nullable().or(z.literal("")),
  calcType: z.nativeEnum(CommissionCalcType).optional(),
  value: z.coerce.number().positive().max(5000000).optional(),
  unlockTrigger: z.enum(UNLOCK_TRIGGERS).optional(),
  minFeeThresholdInr: z.coerce.number().min(0).max(5000000).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("commissions:manage");
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const existing = await db.commissionRule.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Rule not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = ruleUpdateSchema.parse(body);

    const collegeId =
      parsed.collegeId !== undefined ? parsed.collegeId?.trim() || null : existing.collegeId;
    const courseId =
      parsed.courseId !== undefined ? parsed.courseId?.trim() || null : existing.courseId;
    const academicSessionId =
      parsed.academicSessionId !== undefined
        ? parsed.academicSessionId?.trim() || null
        : existing.academicSessionId;
    const agentId =
      parsed.agentId !== undefined ? parsed.agentId?.trim() || null : existing.agentId;
    const unlockTrigger = parsed.unlockTrigger ?? existing.unlockTrigger;

    const priorityOrder = computeRulePriority({
      agentId,
      courseId,
      academicSessionId,
      collegeId,
    });

    const updated = await db.commissionRule.update({
      where: { id },
      data: {
        ...(parsed.label !== undefined ? { label: parsed.label } : {}),
        collegeId,
        courseId,
        academicSessionId,
        agentId,
        ...(parsed.calcType !== undefined ? { calcType: parsed.calcType } : {}),
        ...(parsed.value !== undefined ? { value: parsed.value } : {}),
        unlockTrigger,
        minFeeThresholdInr:
          unlockTrigger === "ON_MIN_FEE_PAID"
            ? parsed.minFeeThresholdInr ?? Number(existing.minFeeThresholdInr || 0)
            : 0,
        priorityOrder,
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        course: { select: { id: true, name: true, code: true } },
        academicSession: { select: { id: true, label: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "COMMISSIONS",
      action: "UPDATE_RULE",
      entityType: "CommissionRule",
      entityId: id,
      oldValue: { label: existing.label, isActive: existing.isActive, value: Number(existing.value) },
      newValue: { label: updated.label, isActive: updated.isActive, value: Number(updated.value), unlockTrigger },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: {
        ...updated,
        value: Number(updated.value),
        minFeeThresholdInr: Number(updated.minFeeThresholdInr),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("commissions:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may delete commission rules." },
        { status: 403 }
      );
    }
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const existing = await db.commissionRule.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Rule not found." }, { status: 404 });
    }

    await db.commissionRule.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "COMMISSIONS",
      action: "DELETE_RULE",
      entityType: "CommissionRule",
      entityId: id,
      oldValue: { label: existing.label },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
