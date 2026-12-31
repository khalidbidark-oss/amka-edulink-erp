import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agent } = await requireAgentSession();

    const [leads, students, commissions, payouts] = await Promise.all([
      db.lead.findMany({
        where: { agentId: agent.id },
        select: { id: true, status: true, approvalStatus: true },
      }),
      db.student.findMany({
        where: { agentId: agent.id },
        orderBy: { admittedAt: "desc" },
        include: {
          college: { select: { name: true, code: true } },
          course: { select: { name: true, code: true } },
          documents: { select: { verificationStatus: true } },
          studentFeeAssignments: {
            select: {
              netAmount: true,
              installments: {
                select: { amountDue: true, lateFine: true, amountPaid: true },
              },
            },
          },
        },
      }),
      db.agentCommission.findMany({
        where: { agentId: agent.id },
        select: { status: true, netPayableInr: true, paidAmountInr: true, balancePayableInr: true },
      }),
      db.agentPayout.aggregate({
        where: { agentId: agent.id, status: "POSTED" },
        _sum: { netPaidAmount: true },
      }),
    ]);

    let totalFeePaid = 0;
    let totalFeePending = 0;
    const courseCounts = new Map<string, number>();
    const attentionStudents: Array<{
      id: string;
      fullName: string;
      enrollmentNo: string;
      phone: string;
      courseName: string;
      collegeCode: string;
      feePending: number;
      docsPending: number;
    }> = [];

    for (const st of students) {
      courseCounts.set(st.course.name, (courseCounts.get(st.course.name) ?? 0) + 1);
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
      const pending = Math.max(0, round2(billed - paid));
      totalFeePaid += paid;
      totalFeePending += pending;

      const docsPending = st.documents.filter((d) => d.verificationStatus === "PENDING").length;
      if (pending > 0.01 || docsPending > 0 || st.documents.length === 0) {
        attentionStudents.push({
          id: st.id,
          fullName: st.fullName,
          enrollmentNo: st.enrollmentNo,
          phone: st.phone,
          courseName: st.course.name,
          collegeCode: st.college.code,
          feePending: pending,
          docsPending: st.documents.length === 0 ? 1 : docsPending,
        });
      }
    }

    let payableCommission = 0;
    let lockedCommission = 0;
    for (const c of commissions) {
      if (c.status === "PAYABLE" || c.status === "PARTIALLY_PAID") {
        payableCommission += Number(c.balancePayableInr);
      } else if (c.status === "LOCKED_WAITING_FEE") {
        lockedCommission += Number(c.netPayableInr);
      }
    }

    const appUrl =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      "https://amka-edulink-erp.vercel.app";
    const referralSlug = agent.referralSlug || agent.agentCode;
    const referralUrl = `${appUrl}/?ref=${encodeURIComponent(referralSlug)}#register`;
    const referralQrDataUrl = await QRCode.toDataURL(referralUrl, {
      margin: 2,
      width: 260,
      color: { dark: "#0f172a", light: "#ffffff" },
    }).catch(() => null);

    return NextResponse.json(
      {
        agent: {
          agentCode: agent.agentCode,
          agencyName: agent.agencyName,
          referralSlug,
          referralUrl,
          referralQrDataUrl,
        },
        kpis: {
          totalLeads: leads.length,
          pendingLeads: leads.filter((l) => l.approvalStatus === "PENDING" || l.status === "NEW").length,
          approvedLeads: leads.filter((l) => l.approvalStatus === "APPROVED" || l.status === "CONVERTED").length,
          confirmedAdmissions: students.length,
          courseBreakdown: Array.from(courseCounts.entries()).map(([courseName, count]) => ({
            courseName,
            count,
          })),
          totalFeePaid: round2(totalFeePaid),
          totalFeePending: round2(totalFeePending),
          payableCommission: round2(payableCommission),
          lockedCommission: round2(lockedCommission),
          totalCommissionReceived: round2(Number(payouts._sum.netPaidAmount || 0)),
        },
        attentionStudents: attentionStudents.slice(0, 12),
        subAgents: await db.agentProfile.findMany({
          where: { parentAgentId: agent.id },
          select: {
            id: true,
            agentCode: true,
            agencyName: true,
            status: true,
            _count: { select: { students: true, leads: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
