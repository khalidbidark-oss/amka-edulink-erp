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

const ruleCreateSchema = z.object({
  label: z.string().trim().min(2, "Rule label is required").max(160),
  collegeId: z.string().trim().optional().nullable().or(z.literal("")),
  courseId: z.string().trim().optional().nullable().or(z.literal("")),
  academicSessionId: z.string().trim().optional().nullable().or(z.literal("")),
  agentId: z.string().trim().optional().nullable().or(z.literal("")),
  calcType: z.nativeEnum(CommissionCalcType).default(CommissionCalcType.FIXED),
  value: z.coerce.number().positive("Commission value must be greater than 0").max(5000000),
  unlockTrigger: z.enum(UNLOCK_TRIGGERS).default("ON_ADMISSION_CONFIRMED"),
  minFeeThresholdInr: z.coerce.number().min(0).max(5000000).default(0),
  isActive: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:read");
    await ensureAgents2026Schema();

    const sp = req.nextUrl.searchParams;
    const collegeId = sp.get("collegeId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;

    const data = await db.commissionRule.findMany({
      where: {
        ...(ctx.role === "AGENT"
          ? { OR: [{ agentId: ctx.agentProfileId ?? "__none__" }, { agentId: null }] }
          : {}),
        ...(collegeId && collegeId !== "ALL"
          ? { OR: [{ collegeId }, { collegeId: null }] }
          : {}),
        ...(sessionId && sessionId !== "ALL"
          ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] }
          : {}),
      },
      orderBy: [{ priorityOrder: "asc" }, { createdAt: "desc" }],
      include: {
        college: { select: { id: true, name: true, code: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        course: { select: { id: true, name: true, code: true } },
        academicSession: { select: { id: true, label: true } },
      },
    });

    return NextResponse.json(
      {
        data: data.map((r) => ({
          ...r,
          value: Number(r.value),
          minFeeThresholdInr: Number(r.minFeeThresholdInr || 0),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:manage");
    await ensureAgents2026Schema();

    const body = await req.json();
    const parsed = ruleCreateSchema.parse(body);

    const collegeId = parsed.collegeId?.trim() || null;
    const courseId = parsed.courseId?.trim() || null;
    const academicSessionId = parsed.academicSessionId?.trim() || null;
    const agentId = parsed.agentId?.trim() || null;

    if (courseId && collegeId) {
      const course = await db.course.findFirst({
        where: { id: courseId, collegeId },
        select: { id: true },
      });
      if (!course) {
        return NextResponse.json(
          { error: "Selected course does not belong to the selected college." },
          { status: 400 }
        );
      }
    }

    if (parsed.calcType === CommissionCalcType.PERCENTAGE && parsed.value > 100) {
      return NextResponse.json(
        { error: "Percentage commission cannot exceed 100%." },
        { status: 400 }
      );
    }

    const priorityOrder = computeRulePriority({
      agentId,
      courseId,
      academicSessionId,
      collegeId,
    });

    const created = await db.commissionRule.create({
      data: {
        label: parsed.label,
        collegeId,
        courseId,
        academicSessionId,
        agentId,
        calcType: parsed.calcType,
        value: parsed.value,
        unlockTrigger: parsed.unlockTrigger,
        minFeeThresholdInr:
          parsed.unlockTrigger === "ON_MIN_FEE_PAID" ? parsed.minFeeThresholdInr : 0,
        priorityOrder,
        createdBy: ctx.userId,
        isActive: parsed.isActive,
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
      action: "CREATE_RULE",
      entityType: "CommissionRule",
      entityId: created.id,
      newValue: {
        label: created.label,
        collegeId,
        courseId,
        academicSessionId,
        agentId,
        calcType: created.calcType,
        value: Number(created.value),
        unlockTrigger: created.unlockTrigger,
        minFeeThresholdInr: Number(created.minFeeThresholdInr),
        priorityOrder,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        data: {
          ...created,
          value: Number(created.value),
          minFeeThresholdInr: Number(created.minFeeThresholdInr),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
