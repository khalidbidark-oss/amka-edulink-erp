import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { ensureAgentFixedRates2026Schema, toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agent } = await requireAgentSession();
    await ensureAgentFixedRates2026Schema();

    const [payments, students] = await Promise.all([
      db.agentAmkaPayment.findMany({
        where: { agentId: agent.id },
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              course: { select: { name: true } },
              college: { select: { name: true } },
            },
          },
          depositAccount: { select: { name: true, bookType: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      }),
      db.student.findMany({
        where: { agentId: agent.id },
        select: { id: true, amkaFixedNetRate: true },
      }),
    ]);

    const totalObligation = students.reduce((s, x) => s + toNum(x.amkaFixedNetRate), 0);
    const totalPaid = payments
      .filter((p) => p.status === "POSTED")
      .reduce((s, p) => s + toNum(p.amountInr), 0);

    return NextResponse.json(
      {
        summary: {
          totalObligation,
          totalPaid,
          pendingBalance: Math.max(0, totalObligation - totalPaid),
        },
        payments: payments.map((p) => ({
          id: p.id,
          voucherNo: p.voucherNo,
          paymentDate: p.paymentDate.toISOString().slice(0, 10),
          studentName: p.student?.fullName ?? null,
          enrollmentNo: p.student?.enrollmentNo ?? null,
          courseName: p.student?.course?.name ?? null,
          collegeName: p.student?.college?.name ?? null,
          amountInr: toNum(p.amountInr),
          paymentMode: p.paymentMode,
          referenceUtr: p.referenceUtr,
          depositAccountName: p.depositAccount.name,
          remarks: p.remarks,
          status: p.status,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
