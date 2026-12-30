import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { ensureThreeLedgerAgent2026Schema, toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agent } = await requireAgentSession();
    await ensureThreeLedgerAgent2026Schema();

    const [studentReceipts, amkaReceipts] = await Promise.all([
      db.agentStudentCollection.findMany({
        where: { agentId: agent.id },
        include: {
          student: { select: { fullName: true, enrollmentNo: true } },
          lead: { select: { fullName: true, referenceNo: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      }),
      db.agentAmkaPayment.findMany({
        where: { agentId: agent.id },
        include: {
          student: { select: { fullName: true, enrollmentNo: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      }),
    ]);

    return NextResponse.json(
      {
        studentReceipts: studentReceipts.map((r) => ({
          id: r.id,
          receiptNo: r.receiptNo,
          paymentDate: r.paymentDate.toISOString().slice(0, 10),
          studentName: r.student?.fullName ?? r.lead?.fullName ?? "Student",
          refNo: r.student?.enrollmentNo ?? r.lead?.referenceNo ?? "—",
          amountInr: toNum(r.amountInr),
          paymentMode: r.paymentMode,
          referenceUtr: r.referenceUtr,
          status: r.status,
          pdfUrl: `/api/pdf/agent-student-receipts/${r.id}`,
        })),
        amkaReceipts: amkaReceipts.map((p) => ({
          id: p.id,
          voucherNo: p.voucherNo,
          paymentDate: p.paymentDate.toISOString().slice(0, 10),
          studentName: p.student?.fullName ?? "On-Account Settlement",
          refNo: p.student?.enrollmentNo ?? "—",
          amountInr: toNum(p.amountInr),
          paymentMode: p.paymentMode,
          referenceUtr: p.referenceUtr,
          status: p.status,
          pdfUrl: `/api/pdf/agent-amka-payments/${p.id}`,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
