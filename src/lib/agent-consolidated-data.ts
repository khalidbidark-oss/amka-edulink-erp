import { db } from "@/lib/db";
import { ensureThreeLedgerAgent2026Schema, toNum } from "@/lib/agent-fixed-rates";

export interface ConsolidatedStudentRow {
  id: string;
  kind: "STUDENT" | "PENDING_LEAD";
  studentId: string | null;
  leadId: string | null;
  studentName: string;
  enrollmentOrRef: string;
  phone: string;
  agentId: string;
  agentCode: string;
  agencyName: string;
  collegeId: string | null;
  collegeName: string;
  courseName: string;
  sessionLabel: string;
  approvalStatus: string;
  // Ledger 1: Student -> Agent
  studentQuotedFee: number;
  studentCollected: number;
  studentPending: number;
  // Ledger 2: Agent -> AMKA
  agreedAmkaRate: number;
  amkaReceived: number;
  amkaDue: number;
  // Ledger 3: AMKA -> College
  agreedCollegeRate: number;
  collegePaid: number;
  collegePending: number;
  // Gross Margin
  amkaGrossMargin: number;
}

export interface ConsolidatedReportResult {
  kpis: {
    studentFeeQuoted: number;
    collectedFromStudents: number;
    studentPendingBalance: number;
    totalAgreedAmkaRate: number;
    agentPaidToAmka: number;
    agentPayableBalanceToAmka: number;
    totalAgreedCollegeRate: number;
    amkaPaidToColleges: number;
    collegePendingBalance: number;
    amkaGrossMargin: number;
  };
  rows: ConsolidatedStudentRow[];
}

export async function buildConsolidatedThreeLedgerReport(params: {
  sessionId?: string;
  agentId?: string;
  collegeId?: string;
  masterCourseId?: string;
  approvalStatus?: string;
  search?: string;
}): Promise<ConsolidatedReportResult> {
  await ensureThreeLedgerAgent2026Schema();

  const [students, pendingLeads, l1Collections, l2Payments, l3Payments] = await Promise.all([
    db.student.findMany({
      where: {
        agentId: params.agentId ? params.agentId : { not: null },
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
        ...(params.collegeId ? { collegeId: params.collegeId } : {}),
      },
      include: {
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true, masterCourseId: true } },
        session: { select: { id: true, label: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.lead.findMany({
      where: {
        agentId: params.agentId ? params.agentId : { not: null },
        approvedStudentId: null,
        approvalStatus: { not: "REJECTED" },
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      },
      include: {
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        college: { select: { id: true, name: true } },
        course: { select: { id: true, name: true, masterCourseId: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.agentStudentCollection.findMany({
      where: { status: "POSTED", ...(params.agentId ? { agentId: params.agentId } : {}) },
      select: { studentId: true, leadId: true, amountInr: true },
    }),
    db.agentAmkaPayment.findMany({
      where: { status: "POSTED", ...(params.agentId ? { agentId: params.agentId } : {}) },
      select: { studentId: true, amountInr: true },
    }),
    db.amkaCollegePayment.findMany({
      where: { status: "POSTED", ...(params.collegeId ? { collegeId: params.collegeId } : {}) },
      select: { studentId: true, amountInr: true },
    }),
  ]);

  const l1ByStudent = new Map<string, number>();
  const l1ByLead = new Map<string, number>();
  for (const c of l1Collections) {
    const amt = toNum(c.amountInr);
    if (c.studentId) l1ByStudent.set(c.studentId, (l1ByStudent.get(c.studentId) ?? 0) + amt);
    else if (c.leadId) l1ByLead.set(c.leadId, (l1ByLead.get(c.leadId) ?? 0) + amt);
  }

  const l2ByStudent = new Map<string, number>();
  for (const p of l2Payments) {
    if (p.studentId) l2ByStudent.set(p.studentId, (l2ByStudent.get(p.studentId) ?? 0) + toNum(p.amountInr));
  }

  const l3ByStudent = new Map<string, number>();
  for (const p of l3Payments) {
    if (p.studentId) l3ByStudent.set(p.studentId, (l3ByStudent.get(p.studentId) ?? 0) + toNum(p.amountInr));
  }

  const rows: ConsolidatedStudentRow[] = [];

  for (const s of students) {
    if (!s.agent) continue;
    if (params.masterCourseId && s.course.masterCourseId !== params.masterCourseId) continue;
    const quoted = toNum(s.agentQuotedStudentFee);
    const collected = l1ByStudent.get(s.id) ?? 0;
    const agreedAmka = toNum(s.lockedAmkaRateInr ?? s.amkaFixedNetRate);
    const amkaRec = l2ByStudent.get(s.id) ?? 0;
    const agreedCol = toNum(s.lockedCollegeRateInr);
    const colPaid = l3ByStudent.get(s.id) ?? 0;

    rows.push({
      id: `st_${s.id}`,
      kind: "STUDENT",
      studentId: s.id,
      leadId: null,
      studentName: s.fullName,
      enrollmentOrRef: s.enrollmentNo,
      phone: s.phone,
      agentId: s.agent.id,
      agentCode: s.agent.agentCode,
      agencyName: s.agent.agencyName,
      collegeId: s.college.id,
      collegeName: s.college.name,
      courseName: s.course.name,
      sessionLabel: s.session.label,
      approvalStatus: "APPROVED",
      studentQuotedFee: quoted,
      studentCollected: collected,
      studentPending: Math.max(0, quoted - collected),
      agreedAmkaRate: agreedAmka,
      amkaReceived: amkaRec,
      amkaDue: Math.max(0, agreedAmka - amkaRec),
      agreedCollegeRate: agreedCol,
      collegePaid: colPaid,
      collegePending: Math.max(0, agreedCol - colPaid),
      amkaGrossMargin: agreedAmka - agreedCol,
    });
  }

  if (!params.collegeId && params.approvalStatus !== "APPROVED") {
    const mcMap = new Map(
      (await db.masterCourse.findMany({ select: { id: true, name: true } })).map((m) => [m.id, m.name])
    );
    for (const l of pendingLeads) {
      if (!l.agent) continue;
      if (params.masterCourseId && l.masterCourseId !== params.masterCourseId) continue;
      const quoted = toNum(l.agentQuotedStudentFee);
      const collected = l1ByLead.get(l.id) ?? 0;
      const agreedAmka = toNum(l.amkaFixedNetRate);

      rows.push({
        id: `ld_${l.id}`,
        kind: "PENDING_LEAD",
        studentId: null,
        leadId: l.id,
        studentName: l.fullName,
        enrollmentOrRef: l.referenceNo || "PENDING",
        phone: l.phone,
        agentId: l.agent.id,
        agentCode: l.agent.agentCode,
        agencyName: l.agent.agencyName,
        collegeId: null,
        collegeName: "Pending College Assignment",
        courseName:
          (l.masterCourseId ? mcMap.get(l.masterCourseId) : null) ||
          l.course?.name ||
          l.department ||
          "—",
        sessionLabel: "—",
        approvalStatus: l.approvalStatus,
        studentQuotedFee: quoted,
        studentCollected: collected,
        studentPending: Math.max(0, quoted - collected),
        agreedAmkaRate: agreedAmka,
        amkaReceived: 0,
        amkaDue: agreedAmka,
        agreedCollegeRate: 0,
        collegePaid: 0,
        collegePending: 0,
        amkaGrossMargin: 0,
      });
    }
  }

  const filtered = rows.filter((r) => {
    if (params.approvalStatus === "APPROVED" && r.approvalStatus !== "APPROVED") return false;
    if (params.approvalStatus === "PENDING" && r.approvalStatus === "APPROVED") return false;
    if (params.search) {
      const q = params.search.toLowerCase();
      const hay = `${r.studentName} ${r.enrollmentOrRef} ${r.phone} ${r.agencyName} ${r.agentCode} ${r.collegeName} ${r.courseName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const kpis = filtered.reduce(
    (acc, r) => {
      acc.studentFeeQuoted += r.studentQuotedFee;
      acc.collectedFromStudents += r.studentCollected;
      acc.studentPendingBalance += r.studentPending;
      acc.totalAgreedAmkaRate += r.agreedAmkaRate;
      acc.agentPaidToAmka += r.amkaReceived;
      acc.agentPayableBalanceToAmka += r.amkaDue;
      acc.totalAgreedCollegeRate += r.agreedCollegeRate;
      acc.amkaPaidToColleges += r.collegePaid;
      acc.collegePendingBalance += r.collegePending;
      acc.amkaGrossMargin += r.amkaGrossMargin;
      return acc;
    },
    {
      studentFeeQuoted: 0,
      collectedFromStudents: 0,
      studentPendingBalance: 0,
      totalAgreedAmkaRate: 0,
      agentPaidToAmka: 0,
      agentPayableBalanceToAmka: 0,
      totalAgreedCollegeRate: 0,
      amkaPaidToColleges: 0,
      collegePendingBalance: 0,
      amkaGrossMargin: 0,
    }
  );

  return { kpis, rows: filtered };
}
