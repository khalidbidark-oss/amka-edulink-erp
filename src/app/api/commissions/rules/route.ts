import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { commissionRuleSchema } from "@/lib/validators/phase2";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const baseWhere = buildCollegeWhere(ctx, requestedCollegeId);

    const data = await db.commissionRule.findMany({
      where: {
        ...baseWhere,
        ...(ctx.role === "AGENT"
          ? { OR: [{ agentId: ctx.agentProfileId }, { agentId: null }] }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { id: true, name: true, code: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        course: { select: { id: true, name: true, code: true } },
      },
    });

    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:manage");
    const body = await req.json();
    const parsed = commissionRuleSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    if (parsed.courseId) {
      const course = await db.course.findFirst({
        where: { id: parsed.courseId, collegeId },
      });
      if (!course) {
        return NextResponse.json(
          { error: "Course does not belong to the selected college." },
          { status: 400 }
        );
      }
    }

    const created = await db.commissionRule.create({
      data: {
        collegeId,
        agentId: parsed.agentId || null,
        courseId: parsed.courseId || null,
        label: parsed.label,
        calcType: parsed.calcType,
        value: parsed.value,
        isActive: parsed.isActive ?? true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "COMMISSIONS",
      action: "CREATE_RULE",
      entityType: "CommissionRule",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
