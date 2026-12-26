import { NextRequest, NextResponse } from "next/server";
import { Prisma, CommissionStatus, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptPasswordVault } from "@/lib/crypto";
import { buildCollegeWhere } from "@/lib/tenant";
import { generateNextAgentCode } from "@/lib/agent-code";
import { createAgentSchema } from "@/lib/validators/phase2";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const collegeFilter = buildCollegeWhere(ctx, requestedCollegeId);

    const all = req.nextUrl.searchParams.get("all") === "true";

    // Multi-college partner network:
    // - AGENT sees ONLY their own profile
    // - SUPER_ADMIN / COLLEGE_ADMIN / ACCOUNTANT / ADMISSION_STAFF see agents,
    //   with lead/app/student/commission stats scoped to their own collegeFilter.
    const agents = await db.agentProfile.findMany({
      where: {
        ...(ctx.role === "AGENT" ? { id: ctx.agentProfileId ?? "__none__" } : {}),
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
            collegeId: true,
            agentColleges: {
              where: { ...collegeFilter, isActive: true },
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
        interestedCourseNames: a.interestedCourseNames ?? [],
        isActive: a.isActive,
        user: {
          id: a.user.id,
          fullName: a.user.fullName,
          email: a.user.email,
          phone: a.user.phone,
          isActive: a.user.isActive,
        },
        colleges: a.user.agentColleges.map((ac) => ac.college),
        isMultiCollege: a.user.collegeId === null || a.user.agentColleges.length !== 1,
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

    const passwordHash = await hashPassword(parsed.password);
    const encryptedPassword = encryptPasswordVault(parsed.password);
    // Agents are NOT restricted to a single college by default (collegeId = null)
    const optionalCollegeId =
      parsed.collegeId && parsed.collegeId.trim().length > 0
        ? parsed.collegeId.trim()
        : null;

    if (optionalCollegeId) {
      const exists = await db.college.findUnique({
        where: { id: optionalCollegeId },
        select: { id: true },
      });
      if (!exists) {
        return NextResponse.json({ error: "Target college not found." }, { status: 404 });
      }
    }

    let created: {
      user: { id: string; email: string; fullName: string };
      profile: { id: string; agentCode: string; agencyName: string };
    } | null = null;

    // Retry safely on rare concurrent unique-code conflict (P2002 on agentCode)
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        created = await db.$transaction(async (tx) => {
          const agentCode = await generateNextAgentCode(tx);

          const user = await tx.user.create({
            data: {
              fullName: parsed.fullName,
              email: parsed.email,
              phone: parsed.phone || null,
              passwordHash,
              encryptedPassword,
              role: UserRole.AGENT,
              collegeId: null, // Multi-college unrestricted agent
              department: "Partner Network",
            },
            select: { id: true, email: true, fullName: true },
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
              interestedCourseIds: parsed.interestedCourseIds ?? [],
              interestedCourseNames: parsed.interestedCourseNames ?? [],
            },
            select: { id: true, agentCode: true, agencyName: true },
          });

          if (parsed.enquiryId) {
            await tx.agentEnquiry.updateMany({
              where: { id: parsed.enquiryId },
              data: {
                status: "APPROVED",
                approvedAgentId: profile.id,
                reviewedById: ctx.userId,
                reviewedAt: new Date(),
              },
            });
          }

          if (optionalCollegeId) {
            await tx.agentCollege.create({
              data: { agentUserId: user.id, collegeId: optionalCollegeId, agentCode },
            });
          }

          return { user, profile };
        });
        break;
      } catch (err) {
        const isCodeCollision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          String((err.meta as { target?: unknown })?.target ?? "").includes("agentCode");
        if (isCodeCollision && attempt < 5) {
          continue;
        }
        throw err;
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Could not allocate a unique Agent Code. Please try again." },
        { status: 500 }
      );
    }

    await writeAuditLog({
      ctx,
      collegeId: optionalCollegeId,
      module: "AGENTS",
      action: "CREATE_AGENT",
      entityType: "AgentProfile",
      entityId: created.profile.id,
      newValue: {
        email: parsed.email,
        agentCode: created.profile.agentCode,
        agencyName: created.profile.agencyName,
        accessScope: "ALL_COLLEGES",
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        data: {
          id: created.profile.id,
          agentCode: created.profile.agentCode,
          email: created.user.email,
          fullName: created.user.fullName,
          agencyName: created.profile.agencyName,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
