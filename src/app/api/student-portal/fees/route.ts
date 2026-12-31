import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireStudentPortalContext } from "@/lib/student-portal-auth";
import { toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sp = await requireStudentPortalContext();
    if (sp.subscriptionLocked) {
      return NextResponse.json(
        { error: sp.lockReason || "College subscription is currently suspended.", locked: true },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [feeAssignments, payments] = await Promise.all([
      db.studentFeeAssignment.findMany({
        where: { studentId: sp.studentId },
        include: {
          feeHead: { select: { name: true, code: true } },
          session: { select: { label: true } },
          installments: { orderBy: { installmentNo: "asc" } },
        },
        orderBy: { createdAt: "asc" },
      }),
      db.payment.findMany({
        where: { studentId: sp.studentId, status: { not: "VOIDED" } },
        include: {
          receipt: { select: { id: true, receiptNo: true, issuedAt: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json(
      {
        feeAssignments: feeAssignments.map((fa) => {
          const totalFee = toNum(fa.netAmount);
          const paidAmount = fa.installments.reduce((s, i) => s + toNum(i.amountPaid), 0);
          return {
            id: fa.id,
            feeHeadName: fa.feeHead?.name ?? fa.title,
            sessionLabel: fa.session?.label ?? "",
            totalFee,
            paidAmount,
            balanceAmount: Math.max(0, totalFee - paidAmount),
            installments: fa.installments.map((inst) => ({
              id: inst.id,
              installmentNo: inst.installmentNo,
              dueDate: inst.dueDate.toISOString().slice(0, 10),
              amount: toNum(inst.amountDue),
              paidAmount: toNum(inst.amountPaid),
              status: inst.status,
            })),
          };
        }),
        payments: payments.map((p) => ({
          id: p.id,
          amount: toNum(p.amount),
          paymentMethod: p.method,
          referenceNo: p.referenceNo,
          status: p.status,
          paidAt: (p.paidAt ?? p.createdAt).toISOString().slice(0, 10),
          receiptId: p.receipt?.id ?? null,
          receiptNo: p.receipt?.receiptNo ?? null,
        })),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
