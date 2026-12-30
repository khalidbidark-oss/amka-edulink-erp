import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptPasswordVault } from "@/lib/crypto";
import { generateNextAgentCode } from "@/lib/agent-code";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { ensureAgentMouForAgent } from "@/lib/agent-fixed-rates";
import {
  computeStudentFeeTotals,
  maskBankAcc,
  maskPan,
  parseAllowedCollegeIds,
  round2,
} from "@/lib/agent-commission-engine";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const createAgentV2Schema = z.object({
  fullName: z.string().trim().min(2, "Agent name is required").max(120),
  agencyName: z.string().trim().min(2, "Agency name is required").max(140),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z.string().trim().max(24).optional().or(z.literal("")),
  whatsappPhone: z.string().trim().max(24).optional().or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters"),
  agentCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,30}$/, "Agent code can contain letters, numbers, - and _")
    .optional()
    .or(z.literal("")),
  collegeScopeMode: z.enum(["ALL_COLLEGES", "SELECTED_COLLEGES"]).default("ALL_COLLEGES"),
  allowedCollegeIds: z.array(z.string().trim().min(1)).optional().default([]),
  showInLoginDropdown: z.boolean().optional().default(true),
  panNumber: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  bankName: z.string().trim().max(120).optional().or(z.literal("")),
  accountHolderName: z.string().trim().max(120).optional().or(z.literal("")),
  bankAccountNo: z.string().trim().max(40).optional().or(z.literal("")),
  ifscCode: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  upiId: z.string().trim().max(100).optional().or(z.literal("")),
  tdsApplicable: z.boolean().optional().default(false),
  tdsRatePct: z.coerce.number().min(0).max(50).optional().default(0),
  status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]).optional().default("ACTIVE"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  enquiryId: z.string().trim().optional().or(z.literal("")),
  interestedCourseIds: z.array(z.string().trim().min(1)).optional().default([]),
  interestedCourseNames: z.array(z.string().trim().min(1)).optional().default([]),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    if (ctx.role === "AGENT") {
      return NextResponse.json(
        { error: "Forbidden: agents must use /api/agent-portal endpoints." },
        { status: 403 }
      );
    }

    await ensureAgents2026Schema();

    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const statusFilter = sp.get("status")?.trim() || null;
    const search = sp.get("search")?.trim().toLowerCase() || "";
    const all = sp.get("all") === "true";

    const collegeFilter = buildCollegeWhere(
      ctx,
      requestedCollegeId && requestedCollegeId !== "ALL" ? requestedCollegeId : null
    );

    const agents = await db.agentProfile.findMany({
      where: {
        ...(statusFilter && ["ACTIVE", "SUSPENDED", "INACTIVE"].includes(statusFilter)
          ? { status: statusFilter }
          : {}),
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
            showInLoginDropdown: true,
            lastLoginAt: true,
          },
        },
        leads: {
          where: { ...collegeFilter },
          select: { id: true, status: true },
        },
        applications: {
          where: {
            ...collegeFilter,
            ...(sessionId ? { sessionId } : {}),
          },
          select: { id: true, status: true },
        },
        students: {
          where: {
            ...collegeFilter,
            ...(sessionId ? { sessionId } : {}),
          },
          select: { id: true, collegeId: true, amkaFixedNetRate: true },
        },
        agentCommissions: {
          where: {
            ...collegeFilter,
            ...(sessionId ? { academicSessionId: sessionId } : {}),
          },
          select: {
            id: true,
            status: true,
            netPayableInr: true,
            paidAmountInr: true,
            balancePayableInr: true,
            grossCommissionInr: true,
          },
        },
        agentPayouts: {
          where: { status: "POSTED" },
          select: { id: true, netPaidAmount: true, grossAmount: true },
        },
      },
    });

    if (all) {
      return NextResponse.json(
        {
          data: agents.map((a) => ({
            id: a.id,
            agentCode: a.agentCode,
            agencyName: a.agencyName,
            fullName: a.user.fullName,
            status: a.status,
            referralSlug: a.referralSlug || a.agentCode,
            collegeScopeMode: a.collegeScopeMode,
            allowedCollegeIds: parseAllowedCollegeIds(a.allowedCollegeIds),
            bankName: a.bankName,
            accountHolderName: a.accountHolderName,
            bankAccountNo: a.bankAccountNo,
            ifscCode: a.ifscCode,
            upiId: a.upiId,
            tdsApplicable: a.tdsApplicable,
            tdsRatePct: Number(a.tdsRatePct || 0),
          })),
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Fetch colleges map for readable scope badges
    const allColleges = await db.college.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true },
    });
    const collegeMap = new Map(allColleges.map((c) => [c.id, c]));

    // Compute live fee collected per student in one batch query (no N+1)
    const allStudentIds = agents.flatMap((a) => a.students.map((s) => s.id));
    const studentPaidMap = new Map<string, number>();
    if (allStudentIds.length > 0) {
      const feeRows = await db.studentFeeAssignment.findMany({
        where: { studentId: { in: allStudentIds } },
        select: {
          studentId: true,
          installments: { select: { amountPaid: true } },
        },
      });
      for (const r of feeRows) {
        const sum = r.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
        studentPaidMap.set(r.studentId, (studentPaidMap.get(r.studentId) ?? 0) + sum);
      }
    }

    const appUrl =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      "https://amka-edulink-erp.vercel.app";

    // Filter rows by college scope match if a specific college filter is set
    let data = agents.map((a) => {
      const allowedIds = parseAllowedCollegeIds(a.allowedCollegeIds);
      const scopeColleges =
        a.collegeScopeMode === "SELECTED_COLLEGES"
          ? allowedIds.map((id) => collegeMap.get(id)).filter(Boolean) as Array<{
              id: string;
              name: string;
              code: string;
            }>
          : [];

      const feesCollected = round2(
        a.students.reduce((s, st) => s + (studentPaidMap.get(st.id) ?? 0), 0)
      );

      let lockedCommission = 0;
      let payableCommission = 0;
      let paidCommission = 0;
      for (const c of a.agentCommissions) {
        if (c.status === "LOCKED_WAITING_FEE") {
          lockedCommission += Number(c.netPayableInr);
        } else if (c.status === "PAYABLE" || c.status === "PARTIALLY_PAID") {
          payableCommission += Number(c.balancePayableInr);
          paidCommission += Number(c.paidAmountInr);
        } else if (c.status === "PAID") {
          paidCommission += Number(c.paidAmountInr);
        }
      }

      const referralSlug = a.referralSlug || a.agentCode;
      return {
        id: a.id,
        userId: a.user.id,
        agentCode: a.agentCode,
        referralSlug,
        referralUrl: `${appUrl}/?ref=${encodeURIComponent(referralSlug)}#register`,
        agencyName: a.agencyName,
        whatsappPhone: a.whatsappPhone,
        address: a.address,
        city: a.city,
        state: a.state,
        collegeScopeMode: a.collegeScopeMode,
        allowedCollegeIds: allowedIds,
        colleges: scopeColleges,
        panNumber: a.panNumber,
        panMasked: a.panMasked || maskPan(a.panNumber),
        bankName: a.bankName,
        accountHolderName: a.accountHolderName,
        bankAccountNo: a.bankAccountNo,
        bankAccountMasked: a.bankAccountMasked || maskBankAcc(a.bankAccountNo),
        ifscCode: a.ifscCode,
        upiId: a.upiId,
        tdsApplicable: a.tdsApplicable,
        tdsRatePct: Number(a.tdsRatePct || 0),
        status: a.status,
        notes: a.notes,
        isActive: a.isActive,
        interestedCourseNames: a.interestedCourseNames ?? [],
        user: {
          id: a.user.id,
          fullName: a.user.fullName,
          email: a.user.email,
          phone: a.user.phone,
          isActive: a.user.isActive,
          showInLoginDropdown: a.user.showInLoginDropdown,
          lastLoginAt: a.user.lastLoginAt,
        },
        stats: {
          leads: a.leads.length,
          applications: a.applications.length,
          students: a.students.length,
          feesCollected,
          lockedCommission: round2(lockedCommission),
          payableCommission: round2(payableCommission),
          paidCommission: round2(paidCommission),
          payoutCount: a.agentPayouts.length,
        },
        createdAt: a.createdAt,
      };
    });

    if (requestedCollegeId && requestedCollegeId !== "ALL") {
      data = data.filter(
        (a) =>
          a.collegeScopeMode === "ALL_COLLEGES" ||
          a.allowedCollegeIds.includes(requestedCollegeId) ||
          a.stats.students > 0 ||
          a.stats.leads > 0
      );
    }

    if (search) {
      data = data.filter(
        (a) =>
          a.agencyName.toLowerCase().includes(search) ||
          a.agentCode.toLowerCase().includes(search) ||
          a.user.fullName.toLowerCase().includes(search) ||
          a.user.email.toLowerCase().includes(search) ||
          (a.city ?? "").toLowerCase().includes(search) ||
          (a.state ?? "").toLowerCase().includes(search) ||
          (a.user.phone ?? "").toLowerCase().includes(search)
      );
    }

    const [pendingEnquiries, pendingSubmissionsCount, amkaPaidRows] = await Promise.all([
      db.agentEnquiry.count({ where: { status: "PENDING" } }).catch(() => 0),
      db.lead.count({
        where: {
          agentId: { not: null },
          approvalStatus: "PENDING_COLLEGE_ASSIGNMENT",
        },
      }).catch(() => 0),
      db.agentAmkaPayment.groupBy({
        by: ["agentId"],
        where: { status: "POSTED" },
        _sum: { amountInr: true },
      }).catch(() => []),
    ]);

    const paidToAmkaByAgent = new Map<string, number>();
    for (const row of amkaPaidRows) {
      paidToAmkaByAgent.set(row.agentId, Number(row._sum.amountInr || 0));
    }

    const totalLeads = data.reduce((s, a) => s + a.stats.leads, 0);
    const totalStudents = data.reduce((s, a) => s + a.stats.students, 0);
    const dataWithAmka = data.map((a) => {
      const origAgent = agents.find((ag) => ag.id === a.id);
      const fixedRateValue = round2(
        (origAgent?.students ?? []).reduce(
          (sum, st) => sum + Number((st as { amkaFixedNetRate?: unknown }).amkaFixedNetRate || 0),
          0
        )
      );
      const paidToAmka = round2(paidToAmkaByAgent.get(a.id) ?? 0);
      const balanceToAmka = round2(Math.max(0, fixedRateValue - paidToAmka));
      return {
        ...a,
        stats: {
          ...a.stats,
          fixedRateValue,
          paidToAmka,
          balanceToAmka,
        },
      };
    });

    const totalFixedRateValue = round2(
      dataWithAmka.reduce((s, a) => s + a.stats.fixedRateValue, 0)
    );
    const totalPaidToAmka = round2(
      dataWithAmka.reduce((s, a) => s + a.stats.paidToAmka, 0)
    );

    const kpis = {
      activeAgents: dataWithAmka.filter((a) => a.status === "ACTIVE").length,
      pendingAgentRequests: pendingEnquiries,
      pendingCollegeSubmissions: pendingSubmissionsCount,
      referredLeads: totalLeads,
      referredAdmissions: totalStudents,
      conversionPct: totalLeads > 0 ? round2((totalStudents / totalLeads) * 100) : 0,
      totalFixedRateValue,
      totalPaidToAmka,
      lockedCommissions: 0,
      netPayableCommissions: 0,
      totalDisbursedPayouts: 0,
    };

    // Keep unused import check happy without overhead
    void computeStudentFeeTotals;

    return NextResponse.json({ data: dataWithAmka, kpis }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:manage");
    await ensureAgents2026Schema();

    const body = await req.json();
    const parsed = createAgentV2Schema.parse(body);

    const existingEmail = await db.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });
    if (existingEmail) {
      return NextResponse.json(
        { error: `A user account with email "${parsed.email}" already exists.` },
        { status: 409 }
      );
    }

    const scopeMode = parsed.collegeScopeMode;
    const allowedCollegeIds =
      scopeMode === "SELECTED_COLLEGES" ? parsed.allowedCollegeIds : [];

    if (scopeMode === "SELECTED_COLLEGES" && allowedCollegeIds.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one college for Selected Colleges scope." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.password);
    const encryptedPassword = encryptPasswordVault(parsed.password);
    const isActive = parsed.status === "ACTIVE";

    let created: {
      user: { id: string; email: string; fullName: string };
      profile: { id: string; agentCode: string; agencyName: string; referralSlug: string | null };
    } | null = null;

    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        created = await db.$transaction(async (tx) => {
          const agentCode =
            parsed.agentCode && parsed.agentCode.length >= 3
              ? parsed.agentCode
              : await generateNextAgentCode(tx);

          const user = await tx.user.create({
            data: {
              fullName: parsed.fullName,
              email: parsed.email,
              phone: parsed.phone || null,
              passwordHash,
              encryptedPassword,
              role: UserRole.AGENT,
              collegeId: null,
              department: "Partner Network",
              showInLoginDropdown: parsed.showInLoginDropdown,
              isActive,
              assignedCollegeIds:
                scopeMode === "ALL_COLLEGES" ? ["ALL"] : allowedCollegeIds,
            },
            select: { id: true, email: true, fullName: true },
          });

          const profile = await tx.agentProfile.create({
            data: {
              userId: user.id,
              agentCode,
              referralSlug: agentCode,
              agencyName: parsed.agencyName,
              whatsappPhone: parsed.whatsappPhone || parsed.phone || null,
              address: parsed.address || null,
              city: parsed.city || null,
              state: parsed.state || null,
              collegeScopeMode: scopeMode,
              allowedCollegeIds,
              panNumber: parsed.panNumber || null,
              panMasked: maskPan(parsed.panNumber),
              bankName: parsed.bankName || null,
              accountHolderName: parsed.accountHolderName || null,
              bankAccountNo: parsed.bankAccountNo || null,
              bankAccountMasked: maskBankAcc(parsed.bankAccountNo),
              ifscCode: parsed.ifscCode || null,
              upiId: parsed.upiId || null,
              tdsApplicable: parsed.tdsApplicable,
              tdsRatePct: parsed.tdsApplicable ? parsed.tdsRatePct : 0,
              status: parsed.status,
              notes: parsed.notes || null,
              isActive,
              interestedCourseIds: parsed.interestedCourseIds ?? [],
              interestedCourseNames: parsed.interestedCourseNames ?? [],
            },
            select: { id: true, agentCode: true, agencyName: true, referralSlug: true },
          });

          if (scopeMode === "SELECTED_COLLEGES" && allowedCollegeIds.length > 0) {
            await tx.agentCollege.createMany({
              data: allowedCollegeIds.map((collegeId) => ({
                agentUserId: user.id,
                collegeId,
                agentCode,
              })),
              skipDuplicates: true,
            });
          }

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

          return { user, profile };
        });
        break;
      } catch (err) {
        const isCodeCollision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          String((err.meta as { target?: unknown })?.target ?? "").includes("agentCode");
        if (isCodeCollision && !parsed.agentCode && attempt < 5) continue;
        throw err;
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Could not allocate a unique Agent Code. Please try again." },
        { status: 500 }
      );
    }

    await ensureAgentMouForAgent(created.profile.id, ctx.userId).catch(() => undefined);

    const appUrl =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      "https://amka-edulink-erp.vercel.app";

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "AGENTS",
      action: "CREATE_AGENT",
      entityType: "AgentProfile",
      entityId: created.profile.id,
      newValue: {
        email: parsed.email,
        agentCode: created.profile.agentCode,
        agencyName: created.profile.agencyName,
        collegeScopeMode: scopeMode,
        allowedCollegeIds,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        data: {
          id: created.profile.id,
          agentCode: created.profile.agentCode,
          referralSlug: created.profile.referralSlug,
          referralUrl: `${appUrl}/?ref=${encodeURIComponent(created.profile.referralSlug || created.profile.agentCode)}#register`,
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
