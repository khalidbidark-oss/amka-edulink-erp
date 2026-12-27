import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import {
  maskBankAcc,
  maskPan,
  parseAllowedCollegeIds,
  round2,
} from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

const updateAgentSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  agencyName: z.string().trim().min(2).max(140).optional(),
  phone: z.string().trim().max(24).optional().or(z.literal("")),
  whatsappPhone: z.string().trim().max(24).optional().or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  agentCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,30}$/)
    .optional(),
  collegeScopeMode: z.enum(["ALL_COLLEGES", "SELECTED_COLLEGES"]).optional(),
  allowedCollegeIds: z.array(z.string().trim().min(1)).optional(),
  showInLoginDropdown: z.boolean().optional(),
  panNumber: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  bankName: z.string().trim().max(120).optional().or(z.literal("")),
  accountHolderName: z.string().trim().max(120).optional().or(z.literal("")),
  bankAccountNo: z.string().trim().max(40).optional().or(z.literal("")),
  ifscCode: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  upiId: z.string().trim().max(100).optional().or(z.literal("")),
  tdsApplicable: z.boolean().optional(),
  tdsRatePct: z.coerce.number().min(0).max(50).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:read");
    if (ctx.role === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const agent = await db.agentProfile.findUnique({
      where: { id },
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
            createdAt: true,
          },
        },
        leads: {
          orderBy: { createdAt: "desc" },
          take: 50,
          include: {
            college: { select: { name: true, code: true } },
            course: { select: { name: true, code: true } },
          },
        },
        students: {
          orderBy: { admittedAt: "desc" },
          include: {
            college: { select: { id: true, name: true, code: true } },
            course: { select: { id: true, name: true, code: true } },
            session: { select: { id: true, label: true } },
            studentFeeAssignments: {
              select: {
                netAmount: true,
                installments: {
                  select: { amountDue: true, lateFine: true, amountPaid: true },
                },
              },
            },
            agentCommissions: {
              where: { agentId: id },
              select: {
                id: true,
                status: true,
                netPayableInr: true,
                paidAmountInr: true,
                balancePayableInr: true,
              },
            },
          },
        },
        agentCommissions: {
          orderBy: { createdAt: "desc" },
          include: {
            student: { select: { fullName: true, enrollmentNo: true } },
            course: { select: { name: true, code: true } },
            college: { select: { code: true } },
          },
        },
        agentPayouts: {
          orderBy: { payoutDate: "desc" },
          include: {
            sourceAccount: { select: { name: true, bookType: true } },
          },
        },
      },
    });

    if (!agent) {
      return NextResponse.json({ error: "Agent not found." }, { status: 404 });
    }

    const appUrl =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      "https://amka-edulink-erp.vercel.app";
    const referralSlug = agent.referralSlug || agent.agentCode;
    const referralUrl = `${appUrl}/?ref=${encodeURIComponent(referralSlug)}#register`;
    const referralQrDataUrl = await QRCode.toDataURL(referralUrl, {
      margin: 2,
      width: 280,
      color: { dark: "#0f172a", light: "#ffffff" },
    }).catch(() => null);

    const students = agent.students.map((st) => {
      let billed = 0;
      let paid = 0;
      for (const a of st.studentFeeAssignments) {
        if (a.installments.length > 0) {
          for (const i of a.installments) {
            billed += Number(i.amountDue) + Number(i.lateFine);
            paid += Number(i.amountPaid);
          }
        } else {
          billed += Number(a.netAmount);
        }
      }
      const comm = st.agentCommissions[0] ?? null;
      return {
        id: st.id,
        enrollmentNo: st.enrollmentNo,
        fullName: st.fullName,
        phone: st.phone,
        status: st.status,
        admittedAt: st.admittedAt,
        college: st.college,
        course: st.course,
        session: st.session,
        feeBilled: round2(billed),
        feePaid: round2(paid),
        feePending: Math.max(0, round2(billed - paid)),
        commission: comm
          ? {
              id: comm.id,
              status: comm.status,
              netPayable: Number(comm.netPayableInr),
              paid: Number(comm.paidAmountInr),
              balance: Number(comm.balancePayableInr),
            }
          : null,
      };
    });

    return NextResponse.json(
      {
        data: {
          id: agent.id,
          userId: agent.userId,
          agentCode: agent.agentCode,
          referralSlug,
          referralUrl,
          referralQrDataUrl,
          agencyName: agent.agencyName,
          whatsappPhone: agent.whatsappPhone,
          address: agent.address,
          city: agent.city,
          state: agent.state,
          collegeScopeMode: agent.collegeScopeMode,
          allowedCollegeIds: parseAllowedCollegeIds(agent.allowedCollegeIds),
          panNumber: agent.panNumber,
          panMasked: agent.panMasked || maskPan(agent.panNumber),
          bankName: agent.bankName,
          accountHolderName: agent.accountHolderName,
          bankAccountNo: agent.bankAccountNo,
          bankAccountMasked: agent.bankAccountMasked || maskBankAcc(agent.bankAccountNo),
          ifscCode: agent.ifscCode,
          upiId: agent.upiId,
          tdsApplicable: agent.tdsApplicable,
          tdsRatePct: Number(agent.tdsRatePct || 0),
          status: agent.status,
          notes: agent.notes,
          user: agent.user,
          leads: agent.leads,
          students,
          commissions: agent.agentCommissions.map((c) => ({
            ...c,
            grossCommissionInr: Number(c.grossCommissionInr),
            tdsDeductedInr: Number(c.tdsDeductedInr),
            netPayableInr: Number(c.netPayableInr),
            paidAmountInr: Number(c.paidAmountInr),
            balancePayableInr: Number(c.balancePayableInr),
          })),
          payouts: agent.agentPayouts.map((p) => ({
            ...p,
            payoutDate: p.payoutDate.toISOString().slice(0, 10),
            grossAmount: Number(p.grossAmount),
            tdsAmount: Number(p.tdsAmount),
            netPaidAmount: Number(p.netPaidAmount),
          })),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const existing = await db.agentProfile.findUnique({
      where: { id },
      include: { user: { select: { id: true, email: true, showInLoginDropdown: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Agent not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateAgentSchema.parse(body);

    const nextScopeMode = parsed.collegeScopeMode ?? existing.collegeScopeMode;
    const nextAllowedIds =
      nextScopeMode === "ALL_COLLEGES"
        ? []
        : parsed.allowedCollegeIds ?? parseAllowedCollegeIds(existing.allowedCollegeIds);

    if (nextScopeMode === "SELECTED_COLLEGES" && nextAllowedIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one college when using Selected Colleges scope." },
        { status: 400 }
      );
    }

    const nextStatus = parsed.status ?? existing.status;
    const nextActive = nextStatus === "ACTIVE";
    const nextCode = parsed.agentCode ?? existing.agentCode;

    const updated = await db.$transaction(async (tx) => {
      const profile = await tx.agentProfile.update({
        where: { id },
        data: {
          ...(parsed.agencyName !== undefined ? { agencyName: parsed.agencyName } : {}),
          ...(parsed.agentCode !== undefined
            ? { agentCode: parsed.agentCode, referralSlug: parsed.agentCode }
            : {}),
          ...(parsed.whatsappPhone !== undefined
            ? { whatsappPhone: parsed.whatsappPhone || null }
            : {}),
          ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
          ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
          ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
          collegeScopeMode: nextScopeMode,
          allowedCollegeIds: nextAllowedIds,
          ...(parsed.panNumber !== undefined
            ? { panNumber: parsed.panNumber || null, panMasked: maskPan(parsed.panNumber) }
            : {}),
          ...(parsed.bankName !== undefined ? { bankName: parsed.bankName || null } : {}),
          ...(parsed.accountHolderName !== undefined
            ? { accountHolderName: parsed.accountHolderName || null }
            : {}),
          ...(parsed.bankAccountNo !== undefined
            ? {
                bankAccountNo: parsed.bankAccountNo || null,
                bankAccountMasked: maskBankAcc(parsed.bankAccountNo),
              }
            : {}),
          ...(parsed.ifscCode !== undefined ? { ifscCode: parsed.ifscCode || null } : {}),
          ...(parsed.upiId !== undefined ? { upiId: parsed.upiId || null } : {}),
          ...(parsed.tdsApplicable !== undefined ? { tdsApplicable: parsed.tdsApplicable } : {}),
          ...(parsed.tdsRatePct !== undefined
            ? {
                tdsRatePct:
                  (parsed.tdsApplicable ?? existing.tdsApplicable) ? parsed.tdsRatePct : 0,
              }
            : {}),
          status: nextStatus,
          isActive: nextActive,
          ...(parsed.notes !== undefined ? { notes: parsed.notes || null } : {}),
        },
      });

      await tx.user.update({
        where: { id: existing.userId },
        data: {
          ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone || null } : {}),
          ...(parsed.showInLoginDropdown !== undefined
            ? { showInLoginDropdown: parsed.showInLoginDropdown }
            : {}),
          isActive: nextActive,
          assignedCollegeIds: nextScopeMode === "ALL_COLLEGES" ? ["ALL"] : nextAllowedIds,
        },
      });

      if (parsed.collegeScopeMode !== undefined || parsed.allowedCollegeIds !== undefined) {
        await tx.agentCollege.deleteMany({ where: { agentUserId: existing.userId } });
        if (nextScopeMode === "SELECTED_COLLEGES" && nextAllowedIds.length > 0) {
          await tx.agentCollege.createMany({
            data: nextAllowedIds.map((collegeId) => ({
              agentUserId: existing.userId,
              collegeId,
              agentCode: nextCode,
            })),
            skipDuplicates: true,
          });
        }
      }

      return profile;
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "AGENTS",
      action: "UPDATE_AGENT",
      entityType: "AgentProfile",
      entityId: id,
      oldValue: {
        agencyName: existing.agencyName,
        status: existing.status,
        collegeScopeMode: existing.collegeScopeMode,
      },
      newValue: {
        agencyName: updated.agencyName,
        status: updated.status,
        collegeScopeMode: updated.collegeScopeMode,
        allowedCollegeIds: nextAllowedIds,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may delete an agent." },
        { status: 403 }
      );
    }
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const existing = await db.agentProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true } },
        _count: {
          select: {
            agentPayouts: true,
            students: true,
            agentCommissions: true,
          },
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Agent not found." }, { status: 404 });
    }

    if (existing._count.agentPayouts > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete an agent with disbursed payout vouchers. Suspend or deactivate this agent instead to preserve financial audit records.",
        },
        { status: 409 }
      );
    }

    await db.$transaction(async (tx) => {
      await tx.agentCommission.deleteMany({ where: { agentId: id } });
      await tx.agentCollege.deleteMany({ where: { agentUserId: existing.userId } });
      await tx.lead.updateMany({ where: { agentId: id }, data: { agentId: null } });
      await tx.application.updateMany({ where: { agentId: id }, data: { agentId: null } });
      await tx.student.updateMany({ where: { agentId: id }, data: { agentId: null } });
      await tx.agentProfile.delete({ where: { id } });
      await tx.user.delete({ where: { id: existing.userId } });
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "AGENTS",
      action: "DELETE_AGENT",
      entityType: "AgentProfile",
      entityId: id,
      oldValue: {
        agentCode: existing.agentCode,
        agencyName: existing.agencyName,
        email: existing.user.email,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, message: `Agent ${existing.agentCode} deleted.` });
  } catch (err) {
    return handleApiError(err);
  }
}
