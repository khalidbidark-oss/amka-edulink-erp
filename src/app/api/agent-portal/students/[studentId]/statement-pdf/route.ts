import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { generateStudentStatementPdf, type StatementEntry } from "@/lib/pdf/student-statement";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  try {
    const { agent } = await requireAgentSession();
    const { studentId } = await context.params;

    const student = await db.student.findUnique({
      where: { id: studentId },
      include: {
        college: { select: { name: true, code: true } },
        course: { select: { name: true } },
        session: { select: { label: true } },
        studentFeeAssignments: {
          orderBy: [{ yearNumber: "asc" }, { createdAt: "asc" }],
          include: { installments: { select: { amountDue: true, lateFine: true } } },
        },
        payments: {
          where: { status: "CAPTURED" },
          orderBy: { paidAt: "asc" },
          include: { receipt: { select: { receiptNo: true } } },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (student.agentId !== agent.id) {
      return NextResponse.json(
        { error: "Forbidden: you may only download statements for your own students." },
        { status: 403 }
      );
    }

    const rawEvents: Array<{ date: Date; description: string; debit: number; credit: number; ref?: string }> = [];
    for (const a of student.studentFeeAssignments) {
      const debit =
        a.installments.length > 0
          ? a.installments.reduce((s, i) => s + Number(i.amountDue) + Number(i.lateFine), 0)
          : Number(a.netAmount);
      rawEvents.push({
        date: a.createdAt,
        description: `Year ${a.yearNumber ?? 1} — ${a.title}`,
        debit: round2(debit),
        credit: 0,
      });
    }
    for (const p of student.payments) {
      rawEvents.push({
        date: p.paidAt ?? p.createdAt,
        description: `Payment Received (${p.method})`,
        debit: 0,
        credit: round2(Number(p.amount)),
        ref: p.receipt?.receiptNo ?? p.referenceNo ?? undefined,
      });
    }
    rawEvents.sort((a, b) => a.date.getTime() - b.date.getTime());

    let running = 0;
    let totalBilled = 0;
    let totalPaid = 0;
    const entries: StatementEntry[] = rawEvents.map((e) => {
      totalBilled += e.debit;
      totalPaid += e.credit;
      running = round2(running + e.debit - e.credit);
      return { ...e, balance: running };
    });

    const pdf = await generateStudentStatementPdf({
      studentName: student.fullName,
      fatherName: student.guardianName,
      enrollmentNo: student.enrollmentNo,
      collegeName: student.college.name,
      collegeCode: student.college.code,
      courseName: student.course.name,
      sessionLabel: student.session.label,
      totalBilled: round2(totalBilled),
      totalPaid: round2(totalPaid),
      totalPending: Math.max(0, round2(totalBilled - totalPaid)),
      entries,
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${student.enrollmentNo}_Fee_Statement.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[Agent Student Statement PDF]", err);
    return NextResponse.json({ error: "Could not generate statement PDF." }, { status: 500 });
  }
}
