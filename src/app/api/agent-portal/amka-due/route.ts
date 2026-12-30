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

    const [students, payments] = await Promise.all([
      db.student.findMany({
        where: { agentId: agent.id },
        select: {
          id: true,
          fullName: true,
          enrollmentNo: true,
          lockedAmkaRateInr: true,
          amkaFixedNetRate: true,
          agentQuotedStudentFee: true,
          course: { select: { name: true } },
          college: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.agentAmkaPayment.findMany({
        where: { agentId: agent.id, status: "POSTED" },
        select: { studentId: true, amountInr: true },
      }),
    ]);

    const paidByStudent = new Map<string, number>();
    let onAccountPaid = 0;
    for (const p of payments) {
      const amt = toNum(p.amountInr);
      if (p.studentId) paidByStudent.set(p.studentId, (paidByStudent.get(p.studentId) ?? 0) + amt);
      else onAccountPaid += amt;
    }

    const rows = students.map((s) => {
      const lockedAmkaRate = toNum(s.lockedAmkaRateInr ?? s.amkaFixedNetRate);
      const paidToAmka = paidByStudent.get(s.id) ?? 0;
      return {
        studentId: s.id,
        studentName: s.fullName,
        enrollmentNo: s.enrollmentNo,
        collegeName: s.college.name,
        courseName: s.course.name,
        quotedStudentFee: toNum(s.agentQuotedStudentFee),
        lockedAmkaRate,
        paidToAmka,
        balancePayable: Math.max(0, lockedAmkaRate - paidToAmka),
      };
    });

    const totalLockedAmkaRate = rows.reduce((s, r) => s + r.lockedAmkaRate, 0);
    const totalPaidToAmka = payments.reduce((s, p) => s + toNum(p.amountInr), 0);

    return NextResponse.json(
      {
        summary: {
          totalLockedAmkaRate,
          totalPaidToAmka,
          onAccountPaid,
          balancePayableToAmka: Math.max(0, totalLockedAmkaRate - totalPaidToAmka),
        },
        rows,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
