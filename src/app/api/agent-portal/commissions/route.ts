import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agent } = await requireAgentSession();

    const [commissions, payouts] = await Promise.all([
      db.agentCommission.findMany({
        where: { agentId: agent.id },
        orderBy: { createdAt: "desc" },
        include: {
          student: { select: { fullName: true, enrollmentNo: true } },
          college: { select: { name: true, code: true } },
          course: { select: { name: true, code: true } },
          academicSession: { select: { label: true } },
          rule: { select: { label: true } },
        },
      }),
      db.agentPayout.findMany({
        where: { agentId: agent.id },
        orderBy: [{ payoutDate: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          payoutVoucherNo: true,
          payoutDate: true,
          paymentMode: true,
          referenceUtr: true,
          grossAmount: true,
          tdsAmount: true,
          netPaidAmount: true,
          status: true,
          remarks: true,
        },
      }),
    ]);

    const summary = {
      locked: round2(
        commissions
          .filter((c) => c.status === "LOCKED_WAITING_FEE")
          .reduce((s, c) => s + Number(c.netPayableInr), 0)
      ),
      payable: round2(
        commissions
          .filter((c) => c.status === "PAYABLE" || c.status === "PARTIALLY_PAID")
          .reduce((s, c) => s + Number(c.balancePayableInr), 0)
      ),
      paid: round2(
        payouts
          .filter((p) => p.status === "POSTED")
          .reduce((s, p) => s + Number(p.netPaidAmount), 0)
      ),
    };

    return NextResponse.json(
      {
        summary,
        commissions: commissions.map((c) => ({
          id: c.id,
          status: c.status,
          unlockTrigger: c.unlockTrigger,
          minFeeThresholdInr: Number(c.minFeeThresholdInr),
          grossCommissionInr: Number(c.grossCommissionInr),
          tdsDeductedInr: Number(c.tdsDeductedInr),
          netPayableInr: Number(c.netPayableInr),
          paidAmountInr: Number(c.paidAmountInr),
          balancePayableInr: Number(c.balancePayableInr),
          unlockedAt: c.unlockedAt,
          remarks: c.remarks,
          createdAt: c.createdAt,
          student: c.student,
          college: c.college,
          course: c.course,
          academicSession: c.academicSession,
          rule: c.rule,
        })),
        payouts: payouts.map((p) => ({
          ...p,
          payoutDate: p.payoutDate.toISOString().slice(0, 10),
          grossAmount: Number(p.grossAmount),
          tdsAmount: Number(p.tdsAmount),
          netPaidAmount: Number(p.netPaidAmount),
          pdfUrl: `/api/pdf/agent-payouts/${p.id}`,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
