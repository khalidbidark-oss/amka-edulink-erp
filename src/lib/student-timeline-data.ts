import { db } from "@/lib/db";
import { ensureAgentFixedRates2026Schema, toNum } from "@/lib/agent-fixed-rates";

export interface StudentTimelinePaymentRow {
  slNo: number;
  paymentId: string;
  paymentDateIso: string;
  paymentDateIst: string;
  receiptId: string | null;
  receiptNo: string;
  feeHead: string;
  paymentMode: string;
  referenceNo: string;
  accountName: string;
  amountPaid: number;
  runningBalance: number;
  collectedBy: string;
}

export interface StudentPaymentTimelineResult {
  studentId: string;
  studentName: string;
  enrollmentNo: string;
  collegeId: string;
  collegeName: string;
  courseName: string;
  currentYear: number;
  sessionLabel: string;
  agentId: string | null;
  sourceLabel: string;
  totalFee: number;
  totalPaid: number;
  balanceDue: number;
  internalAgentSummary: {
    agentQuotedStudentFee: number | null;
    amkaFixedNetRate: number | null;
    agentPaidToAmka: number;
  } | null;
  payments: StudentTimelinePaymentRow[];
}

function formatIstDateTime(d: Date): string {
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export async function buildStudentPaymentTimeline(params: {
  studentId: string;
  includeInternalAgentFinancials: boolean;
}): Promise<StudentPaymentTimelineResult | null> {
  await ensureAgentFixedRates2026Schema();

  const student = await db.student.findUnique({
    where: { id: params.studentId },
    include: {
      college: { select: { id: true, name: true } },
      course: { select: { id: true, name: true } },
      session: { select: { id: true, label: true } },
      agent: { select: { id: true, agentCode: true, agencyName: true } },
      studentFeeAssignments: {
        select: {
          id: true,
          netAmount: true,
          installments: {
            select: { amountPaid: true },
          },
        },
      },
      payments: {
        where: {
          voidedAt: null,
          status: { in: ["CAPTURED", "SUCCESS"] as never },
        },
        include: {
          receipt: { select: { id: true, receiptNo: true } },
          allocations: {
            include: {
              installment: {
                select: {
                  label: true,
                  assignment: { select: { yearNumber: true, title: true } },
                },
              },
            },
          },
        },
        orderBy: [{ paidAt: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!student) return null;

  const totalFee = student.studentFeeAssignments.reduce(
    (s, a) => s + toNum(a.netAmount),
    0
  );
  const totalPaidFromAssignments = student.studentFeeAssignments.reduce(
    (s, a) =>
      s + a.installments.reduce((isum, inst) => isum + toNum(inst.amountPaid), 0),
    0
  );

  // Build chronological timeline with running balance
  let runningPaid = 0;
  const rows: StudentTimelinePaymentRow[] = student.payments.map((p, idx) => {
    const amt = toNum(p.amount);
    runningPaid += amt;
    const feeHeads = Array.from(
      new Set(
        p.allocations.map(
          (al) =>
            `${al.installment.assignment.yearNumber ? `Yr ${al.installment.assignment.yearNumber}: ` : ""}${al.installment.assignment.title || al.installment.label}`
        )
      )
    );
    const dt = p.paidAt ?? p.createdAt;
    return {
      slNo: idx + 1,
      paymentId: p.id,
      paymentDateIso: dt.toISOString(),
      paymentDateIst: formatIstDateTime(dt),
      receiptId: p.receipt?.id ?? null,
      receiptNo: p.receipt?.receiptNo ?? `PAY-${p.id.slice(-6).toUpperCase()}`,
      feeHead: feeHeads.length > 0 ? feeHeads.join(", ") : p.notes || "Tuition / General Fee",
      paymentMode: p.method,
      referenceNo: p.referenceNo || "",
      accountName: p.method === "CASH" ? "Cash Book" : "Bank / UPI",
      amountPaid: amt,
      runningBalance: Math.max(0, totalFee - runningPaid),
      collectedBy: p.receivedByName || "Accounts Desk",
    };
  });

  let internalAgentSummary: StudentPaymentTimelineResult["internalAgentSummary"] = null;
  if (params.includeInternalAgentFinancials && student.agentId) {
    const amkaPayments = await db.agentAmkaPayment.aggregate({
      where: { studentId: student.id, status: "POSTED" },
      _sum: { amountInr: true },
    });
    internalAgentSummary = {
      agentQuotedStudentFee:
        student.agentQuotedStudentFee !== null
          ? toNum(student.agentQuotedStudentFee)
          : null,
      amkaFixedNetRate:
        student.amkaFixedNetRate !== null ? toNum(student.amkaFixedNetRate) : null,
      agentPaidToAmka: toNum(amkaPayments._sum.amountInr),
    };
  }

  return {
    studentId: student.id,
    studentName: student.fullName,
    enrollmentNo: student.enrollmentNo,
    collegeId: student.college.id,
    collegeName: student.college.name,
    courseName: student.course.name,
    currentYear: student.currentYear,
    sessionLabel: student.session.label,
    agentId: student.agentId,
    sourceLabel: student.agent
      ? `Agent: ${student.agent.agencyName} (${student.agent.agentCode})`
      : "Direct Office",
    totalFee,
    totalPaid: Math.max(totalPaidFromAssignments, runningPaid),
    balanceDue: Math.max(0, totalFee - Math.max(totalPaidFromAssignments, runningPaid)),
    internalAgentSummary,
    payments: rows,
  };
}
