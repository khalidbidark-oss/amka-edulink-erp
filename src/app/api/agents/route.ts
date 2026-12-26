import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { createAgentSchema } from "@/lib/validators/phase2";
import { CommissionStatus, UserRole } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const collegeFilter = buildCollegeWhere(ctx, requestedCollegeId);

    const all = req.nextUrl.searchParams.get("all") === "true";

    const agents = await db.agentProfile.findMany({
      where: {
        ...(ctx.role === "AGENT" ? { id: ctx.agentProfileId ?? "__none__" } : {}),
        user: {
          agentColleges: {
            some: {
              ...collegeFilter,
              isActive: true,
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            isActive: true,
            agentColleges: {
              where: collegeFilter,
              include: { college: { select: { id: true, name: true, code: true } } },
            },
          },
        },
        _count: {
          select: {
            leads: { where: collegeFilter },
            applications: { where: collegeFilter },
            students: { where: collegeFilter },
          },
        },
        commissionLedgers: {
          where: collegeFilter,
          select: { amount: true, status: true },
        },
      },
    });

    if (all) {
      return NextResponse.json({
        data: agents.map((a) => ({
          id: a.id,
          agentCode: a.agentCode,
          agencyName: a.agencyName,
          fullName: a.user.fullName,
        })),
      });
    }

    const data = agents.map((a) => {
      const payable = a.commissionLedgers
        .filter((l) => l.status === CommissionStatus.PAYABLE)
        .reduce((sum, l) => sum + Number(l.amount), 0);
      const paid = a.commissionLedgers
        .filter((l) => l.status === CommissionStatus.PAID)
        .reduce((sum, l) => sum + Number(l.amount), 0);

      return {
        id: a.id,
        agentCode: a.agentCode,
        agencyName: a.agencyName,
        city: a.city,
        state: a.state,
        panMasked: a.panMasked,
        bankAccountMasked: a.bankAccountMasked,
        isActive: a.isActive,
        user: {
          id: a.user.id,
          fullName: a.user.fullName,
          email: a.user.email,
          phone: a.user.phone,
          isActive: a.user.isActive,
        },
        colleges: a.user.agentColleges.map((ac) => ac.college),
        stats: {
          leads: a._count.leads,
          applications: a._count.applications,
          students: a._count.students,
          payableCommission: payable,
          paidCommission: paid,
        },
      };
    });

    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:manage");
    const body = await req.json();
    const parsed = createAgentSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const college = await db.college.findUnique({
      where: { id: collegeId },
      select: { id: true, code: true },
    });
    if (!college) {
      return NextResponse.json({ error: "Target college not found." }, { status: 404 });
    }

    const passwordHash = await hashPassword(parsed.password);
    const agentCode =
      parsed.agentCode?.trim().toUpperCase() ||
      `AGT-${college.code}-${Date.now().toString().slice(-4)}`;

    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: parsed.fullName,
          email: parsed.email,
          phone: parsed.phone || null,
          passwordHash,
          role: UserRole.AGENT,
          collegeId,
          department: "Partner Network",
        },
      });

      const profile = await tx.agentProfile.create({
        data: {
          userId: user.id,
          agentCode,
          agencyName: parsed.agencyName,
          city: parsed.city || null,
          state: parsed.state || null,
          panMasked: parsed.panMasked || null,
          bankAccountMasked: parsed.bankAccountMasked || null,
        },
      });

      await tx.agentCollege.create({
        data: { agentUserId: user.id, collegeId, agentCode },
      });

      return { user, profile };
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "AGENTS",
      action: "CREATE_AGENT",
      entityType: "AgentProfile",
      entityId: created.profile.id,
      newValue: { email: parsed.email, agentCode, agencyName: parsed.agencyName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: { id: created.profile.id, agentCode, email: created.user.email } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
