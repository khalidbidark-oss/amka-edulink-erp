import { db } from "@/lib/db";
import { ensureAgentFixedRates2026Schema, toNum } from "@/lib/agent-fixed-rates";

export interface CourseWiseReportRow {
  masterCourseId: string;
  courseName: string;
  courseCode: string;
  department: string;
  studentCount: number;
  pendingCollegeCount: number;
  approvedCollegeCount: number;
  totalStudentFee: number;
  totalFixedPayable: number;
  totalAgentPaid: number;
  balanceDue: number;
}

export interface CollegeWiseReportRow {
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  studentCount: number;
  totalStudentFee: number;
  totalFixedPayable: number;
  totalAgentPaid: number;
  balanceDue: number;
}

export interface AgentReportResult {
  courseWise: CourseWiseReportRow[];
  collegeWise: CollegeWiseReportRow[];
  totals: {
    studentCount: number;
    pendingCollegeCount: number;
    approvedCollegeCount: number;
    totalStudentFee: number;
    totalFixedPayable: number;
    totalAgentPaid: number;
    balanceDue: number;
  };
}

export async function buildAgentReportData(params: {
  agentId?: string;
  sessionId?: string;
  department?: string;
}): Promise<AgentReportResult> {
  await ensureAgentFixedRates2026Schema();

  const agentFilter = params.agentId ? { agentId: params.agentId } : { agentId: { not: null } };

  const [leads, students, payments, fixedRates] = await Promise.all([
    db.lead.findMany({
      where: {
        ...agentFilter,
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
        ...(params.department ? { department: params.department } : {}),
        approvalStatus: { not: "REJECTED" },
      },
      select: {
        id: true,
        agentId: true,
        masterCourseId: true,
        department: true,
        collegeAssigned: true,
        approvalStatus: true,
        approvedStudentId: true,
        agentQuotedStudentFee: true,
        amkaFixedNetRate: true,
        sessionId: true,
        course: {
          select: {
            masterCourseId: true,
            masterCourse: { select: { id: true, name: true, code: true, department: true } },
          },
        },
      },
    }),
    db.student.findMany({
      where: {
        ...agentFilter,
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      },
      select: {
        id: true,
        agentId: true,
        collegeId: true,
        sessionId: true,
        agentQuotedStudentFee: true,
        amkaFixedNetRate: true,
        college: { select: { id: true, name: true, code: true } },
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            department: true,
            masterCourseId: true,
            masterCourse: { select: { id: true, name: true, code: true, department: true } },
          },
        },
      },
    }),
    db.agentAmkaPayment.findMany({
      where: {
        ...(params.agentId ? { agentId: params.agentId } : {}),
        status: "POSTED",
      },
      select: {
        id: true,
        studentId: true,
        collegeId: true,
        masterCourseId: true,
        amountInr: true,
      },
    }),
    db.agentCourseFixedRate.findMany({
      where: {
        isActive: true,
        ...(params.agentId
          ? { OR: [{ agentId: params.agentId }, { agentId: null }] }
          : {}),
      },
      select: {
        agentId: true,
        academicSessionId: true,
        masterCourseId: true,
        year1FixedRateInr: true,
      },
    }),
  ]);

  // Master course metadata lookup
  const masterCourses = await db.masterCourse.findMany({
    select: { id: true, name: true, code: true, department: true },
  });
  const mcMap = new Map(masterCourses.map((m) => [m.id, m]));

  // Payments indexed by studentId, masterCourseId, collegeId
  const paidByStudent = new Map<string, number>();
  const paidByCourseUnlinked = new Map<string, number>();
  const paidByCollege = new Map<string, number>();
  let totalUnallocatedPaid = 0;

  for (const p of payments) {
    const amt = toNum(p.amountInr);
    if (p.studentId) {
      paidByStudent.set(p.studentId, (paidByStudent.get(p.studentId) ?? 0) + amt);
    } else if (p.masterCourseId) {
      paidByCourseUnlinked.set(
        p.masterCourseId,
        (paidByCourseUnlinked.get(p.masterCourseId) ?? 0) + amt
      );
    } else {
      totalUnallocatedPaid += amt;
    }
    if (p.collegeId) {
      paidByCollege.set(p.collegeId, (paidByCollege.get(p.collegeId) ?? 0) + amt);
    }
  }

  const lookupFixedRate = (
    agentId: string | null,
    mcId: string | null,
    sessionId: string | null
  ): number => {
    if (!mcId) return 0;
    const matches = fixedRates.filter((r) => r.masterCourseId === mcId);
    if (matches.length === 0) return 0;
    matches.sort((a, b) => {
      const sa =
        (agentId && a.agentId === agentId ? 10 : a.agentId === null ? 1 : 0) +
        (sessionId && a.academicSessionId === sessionId ? 5 : a.academicSessionId === null ? 1 : 0);
      const sb =
        (agentId && b.agentId === agentId ? 10 : b.agentId === null ? 1 : 0) +
        (sessionId && b.academicSessionId === sessionId ? 5 : b.academicSessionId === null ? 1 : 0);
      return sb - sa;
    });
    return toNum(matches[0]?.year1FixedRateInr);
  };

  // Track approvedStudentIds so we don't double count a lead + its enrolled student
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const countedStudentIds = new Set<string>();

  const courseBuckets = new Map<string, CourseWiseReportRow>();
  const ensureCourseBucket = (mcId: string, fallbackDept?: string | null) => {
    const existing = courseBuckets.get(mcId);
    if (existing) return existing;
    const mc = mcMap.get(mcId);
    const row: CourseWiseReportRow = {
      masterCourseId: mcId,
      courseName: mc?.name ?? "Unassigned Course",
      courseCode: mc?.code ?? "—",
      department: mc?.department ?? fallbackDept ?? "General",
      studentCount: 0,
      pendingCollegeCount: 0,
      approvedCollegeCount: 0,
      totalStudentFee: 0,
      totalFixedPayable: 0,
      totalAgentPaid: 0,
      balanceDue: 0,
    };
    courseBuckets.set(mcId, row);
    return row;
  };

  // 1. Enrolled Students (guaranteed approved & college assigned)
  const collegeBuckets = new Map<string, CollegeWiseReportRow>();
  for (const s of students) {
    if (params.department && s.course.department !== params.department) continue;
    countedStudentIds.add(s.id);

    const mcId = s.course.masterCourseId || s.course.id;
    const studentFee = toNum(s.agentQuotedStudentFee);
    const fixedRate =
      s.amkaFixedNetRate !== null
        ? toNum(s.amkaFixedNetRate)
        : lookupFixedRate(s.agentId, s.course.masterCourseId, s.sessionId);
    const paid = paidByStudent.get(s.id) ?? 0;

    // Course bucket
    const cb = ensureCourseBucket(mcId, s.course.department);
    if (!mcMap.has(mcId)) {
      cb.courseName = s.course.name;
      cb.courseCode = s.course.code;
      cb.department = s.course.department;
    }
    cb.studentCount += 1;
    cb.approvedCollegeCount += 1;
    cb.totalStudentFee += studentFee;
    cb.totalFixedPayable += fixedRate;
    cb.totalAgentPaid += paid;

    // STRICT APPROVAL GATE for College-Wise Report:
    // Only students with an assigned, approved College appear here.
    if (s.collegeId && s.college) {
      let colRow = collegeBuckets.get(s.collegeId);
      if (!colRow) {
        colRow = {
          collegeId: s.collegeId,
          collegeName: s.college.name,
          collegeCode: s.college.code,
          studentCount: 0,
          totalStudentFee: 0,
          totalFixedPayable: 0,
          totalAgentPaid: 0,
          balanceDue: 0,
        };
        collegeBuckets.set(s.collegeId, colRow);
      }
      colRow.studentCount += 1;
      colRow.totalStudentFee += studentFee;
      colRow.totalFixedPayable += fixedRate;
      colRow.totalAgentPaid += paid;
    }
  }

  // 2. Pending / Unapproved Leads (Course-Wise ONLY — NEVER College-Wise!)
  for (const l of leads) {
    if (l.approvedStudentId && countedStudentIds.has(l.approvedStudentId)) continue;
    const mcId = l.masterCourseId || l.course?.masterCourseId || "UNSPECIFIED";
    const cb = ensureCourseBucket(mcId, l.department);
    const studentFee = toNum(l.agentQuotedStudentFee);
    const fixedRate =
      l.amkaFixedNetRate !== null
        ? toNum(l.amkaFixedNetRate)
        : lookupFixedRate(l.agentId, l.masterCourseId || l.course?.masterCourseId || null, l.sessionId);

    cb.studentCount += 1;
    if (l.approvalStatus === "APPROVED" && l.collegeAssigned) {
      cb.approvedCollegeCount += 1;
    } else {
      cb.pendingCollegeCount += 1;
    }
    cb.totalStudentFee += studentFee;
    cb.totalFixedPayable += fixedRate;
  }

  // Add unlinked course payments
  for (const [mcId, amt] of paidByCourseUnlinked.entries()) {
    const cb = ensureCourseBucket(mcId);
    cb.totalAgentPaid += amt;
  }

  const courseWise = Array.from(courseBuckets.values())
    .map((r) => ({
      ...r,
      balanceDue: Math.max(0, r.totalFixedPayable - r.totalAgentPaid),
    }))
    .sort((a, b) => b.studentCount - a.studentCount || a.courseName.localeCompare(b.courseName));

  const collegeWise = Array.from(collegeBuckets.values())
    .map((r) => ({
      ...r,
      balanceDue: Math.max(0, r.totalFixedPayable - r.totalAgentPaid),
    }))
    .sort((a, b) => b.studentCount - a.studentCount || a.collegeName.localeCompare(b.collegeName));

  const totals = courseWise.reduce(
    (acc, r) => {
      acc.studentCount += r.studentCount;
      acc.pendingCollegeCount += r.pendingCollegeCount;
      acc.approvedCollegeCount += r.approvedCollegeCount;
      acc.totalStudentFee += r.totalStudentFee;
      acc.totalFixedPayable += r.totalFixedPayable;
      acc.totalAgentPaid += r.totalAgentPaid;
      return acc;
    },
    {
      studentCount: 0,
      pendingCollegeCount: 0,
      approvedCollegeCount: 0,
      totalStudentFee: 0,
      totalFixedPayable: 0,
      totalAgentPaid: totalUnallocatedPaid,
      balanceDue: 0,
    }
  );
  totals.balanceDue = Math.max(0, totals.totalFixedPayable - totals.totalAgentPaid);

  // Unused studentMap suppressed cleanly
  void studentMap;
  void paidByCollege;

  return { courseWise, collegeWise, totals };
}
