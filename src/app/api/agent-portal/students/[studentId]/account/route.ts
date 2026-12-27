import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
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
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        session: { select: { id: true, label: true } },
        documents: {
          select: { id: true, docType: true, originalName: true, verificationStatus: true },
        },
        studentFeeAssignments: {
          orderBy: [{ yearNumber: "asc" }, { createdAt: "asc" }],
          include: {
            installments: {
              orderBy: { installmentNo: "asc" },
              select: {
                id: true,
                label: true,
                dueDate: true,
                amountDue: true,
                lateFine: true,
                amountPaid: true,
                status: true,
              },
            },
          },
        },
        payments: {
          where: { status: "CAPTURED" },
          orderBy: { paidAt: "desc" },
          include: { receipt: { select: { id: true, receiptNo: true, issuedAt: true } } },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }

    // STRICT ISOLATION: Return 403 Forbidden if student is NOT referred by this agent!
    if (student.agentId !== agent.id) {
      return NextResponse.json(
        { error: "Forbidden: you may only view fee accounts for your own referred students." },
        { status: 403 }
      );
    }

    let totalBilled = 0;
    let totalPaid = 0;
    const yearMap = new Map<
      number,
      {
        yearNumber: number;
        totalBilled: number;
        totalPaid: number;
        pending: number;
        heads: Array<{
          id: string;
          title: string;
          grossAmount: number;
          discountAmount: number;
          netAmount: number;
          paidAmount: number;
          pendingAmount: number;
          isArrear: boolean;
        }>;
      }
    >();

    for (const a of student.studentFeeAssignments) {
      const yr = a.yearNumber ?? 1;
      const headBilled =
        a.installments.length > 0
          ? a.installments.reduce((s, i) => s + Number(i.amountDue) + Number(i.lateFine), 0)
          : Number(a.netAmount);
      const headPaid =
        a.installments.length > 0
          ? a.installments.reduce((s, i) => s + Number(i.amountPaid), 0)
          : 0;
      const headPending = Math.max(0, round2(headBilled - headPaid));

      totalBilled += headBilled;
      totalPaid += headPaid;

      const cur = yearMap.get(yr) ?? {
        yearNumber: yr,
        totalBilled: 0,
        totalPaid: 0,
        pending: 0,
        heads: [],
      };
      cur.totalBilled = round2(cur.totalBilled + headBilled);
      cur.totalPaid = round2(cur.totalPaid + headPaid);
      cur.pending = Math.max(0, round2(cur.totalBilled - cur.totalPaid));
      cur.heads.push({
        id: a.id,
        title: a.title,
        grossAmount: Number(a.grossAmount),
        discountAmount: Number(a.discountAmount),
        netAmount: Number(a.netAmount),
        paidAmount: round2(headPaid),
        pendingAmount: headPending,
        isArrear: Boolean(a.title.toLowerCase().includes("arrear")),
      });
      yearMap.set(yr, cur);
    }

    const totalPending = Math.max(0, round2(totalBilled - totalPaid));
    const reminderMessage = `Hello ${student.fullName}, this is a polite reminder from ${agent.agencyName} (${agent.agentCode}) regarding your fee account at ${student.college.name} (${student.course.name}).\nTotal Fee: ₹${round2(totalBilled).toLocaleString("en-IN")}\nPaid: ₹${round2(totalPaid).toLocaleString("en-IN")}\nPending Balance: ₹${totalPending.toLocaleString("en-IN")}\nPlease contact the college accounts desk for payment. Thank you!`;

    return NextResponse.json(
      {
        readOnly: true,
        student: {
          id: student.id,
          enrollmentNo: student.enrollmentNo,
          fullName: student.fullName,
          guardianName: student.guardianName,
          phone: student.phone,
          currentYear: student.currentYear,
          currentSemester: student.currentSemester,
          status: student.status,
          college: student.college,
          course: student.course,
          session: student.session,
          documents: student.documents,
        },
        summary: {
          totalBilled: round2(totalBilled),
          totalPaid: round2(totalPaid),
          totalPending,
        },
        yearWiseBreakdown: Array.from(yearMap.values()).sort((a, b) => a.yearNumber - b.yearNumber),
        receipts: student.payments.map((p) => ({
          paymentId: p.id,
          receiptId: p.receipt?.id ?? null,
          receiptNo: p.receipt?.receiptNo ?? p.referenceNo ?? "RCP",
          paidAt: p.paidAt ?? p.createdAt,
          amount: Number(p.amount),
          method: p.method,
          referenceNo: p.referenceNo,
        })),
        statementPdfUrl: `/api/agent-portal/students/${student.id}/statement-pdf`,
        whatsappReminderMessage: reminderMessage,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
