import {
  AgentEnquiryStatus,
  ApplicationStatus,
  AttendanceStatus,
  CommissionStatus,
  LeadSource,
  LeadStatus,
  PaymentMethod,
  PaymentStatus,
  StudentStatus,
  VerificationStatus,
} from "@prisma/client";
import { db } from "@/lib/db";
import type { AuthContext } from "@/lib/tenant";
import {
  getIstDateKey,
  getIstDayBounds,
  getIstLastMonths,
  getIstMonthBounds,
  isValidDateKey,
} from "@/lib/ist-date";

export type DashboardPeriod = "TODAY" | "MONTH" | "SESSION";

export interface DashboardQueryParams {
  collegeId?: string | null;
  sessionId?: string | null;
  period?: string | null;
  date?: string | null;
}

const METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
  RAZORPAY: "Razorpay Online",
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normPeriod(p?: string | null): DashboardPeriod {
  const up = String(p ?? "SESSION").trim().toUpperCase();
  if (up === "TODAY" || up === "MONTH" || up === "SESSION") return up;
  return "SESSION";
}

function isEffectivePresent(s: AttendanceStatus): number {
  if (s === AttendanceStatus.PRESENT || s === AttendanceStatus.LATE) return 1;
  if (s === AttendanceStatus.HALF_DAY) return 0.5;
  return 0;
}

function effectiveLeadRef(lead: { id: string; referenceNo: string | null; createdAt: Date }): string {
  if (lead.referenceNo) return lead.referenceNo;
  const yr = lead.createdAt.getFullYear();
  return `AMKA-${yr}-${lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;
}

export async function loadDashboardSummary(
  ctx: AuthContext,
  params: DashboardQueryParams
) {
  const role = String(ctx.role).toUpperCase();
  const isSuperAdmin = role === "SUPER_ADMIN";
  const isCollegeAdmin = role === "COLLEGE_ADMIN";
  const isAccountant = role === "ACCOUNTANT";
  const isAdmission = role === "ADMISSION_STAFF";
  const isAgent = role === "AGENT";
  const isStudent = role === "STUDENT";
  const isStaff =
    role === "TEACHER_STAFF" ||
    role === "LIBRARIAN" ||
    role === "HOSTEL_TRANSPORT_MANAGER";

  const canSeeFinance = isSuperAdmin || isCollegeAdmin || isAccountant;
  const canSeeAdmissions = isSuperAdmin || isCollegeAdmin || isAdmission;
  const canSeeApprovals = isSuperAdmin || isCollegeAdmin || isAdmission;
  const canSeeAttendance = isSuperAdmin || isCollegeAdmin;
  const canSeeAudit = isSuperAdmin;
  const canSeeNetwork = isSuperAdmin || isCollegeAdmin;

  const period = normPeriod(params.period);
  const reportDateKey = isValidDateKey(params.date) ? params.date : getIstDateKey();
  const dayBounds = getIstDayBounds(reportDateKey);
  const monthBounds = getIstMonthBounds(reportDateKey);
  const monthBuckets = getIstLastMonths(12, reportDateKey);

  // Strict server-side college scope resolution
  const requestedCollegeId = params.collegeId?.trim() || null;
  const scopedCollegeId: string | null = isSuperAdmin
    ? requestedCollegeId && requestedCollegeId !== "ALL"
      ? requestedCollegeId
      : null
    : ctx.collegeId;

  const collegeFilter = scopedCollegeId ? { collegeId: scopedCollegeId } : {};

  // 1. Load filter options (colleges + sessions) in parallel
  const [accessibleColleges, sessions] = await Promise.all([
    isSuperAdmin
      ? db.college.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            code: true,
            city: true,
            state: true,
            university: { select: { code: true } },
          },
        })
      : ctx.collegeId
        ? db.college.findMany({
            where: { id: ctx.collegeId, isActive: true },
            select: {
              id: true,
              name: true,
              code: true,
              city: true,
              state: true,
              university: { select: { code: true } },
            },
          })
        : Promise.resolve([]),
    db.academicSession.findMany({
      where: {
        isActive: true,
        ...(scopedCollegeId
          ? { OR: [{ collegeId: scopedCollegeId }, { collegeId: null }] }
          : {}),
      },
      orderBy: [{ isCurrent: "desc" }, { status: "asc" }, { startDate: "desc" }],
      select: {
        id: true,
        label: true,
        status: true,
        isCurrent: true,
        collegeId: true,
        startDate: true,
        endDate: true,
      },
    }),
  ]);

  const selectedSession =
    (params.sessionId && params.sessionId !== "ALL"
      ? sessions.find((s) => s.id === params.sessionId)
      : null) ??
    sessions.find((s) => s.isCurrent) ??
    sessions[0] ??
    null;

  const sessionFilterId =
    params.sessionId === "ALL" ? null : selectedSession?.id ?? null;

  const selectedCollege =
    scopedCollegeId ? accessibleColleges.find((c) => c.id === scopedCollegeId) ?? null : null;

  const baseMeta = {
    role: ctx.role,
    period,
    reportDate: reportDateKey,
    generatedAt: new Date().toISOString(),
    scope: {
      collegeId: scopedCollegeId,
      collegeName: selectedCollege?.name ?? (isSuperAdmin ? "All Affiliated Colleges" : ctx.collegeName ?? "AMKA EduLink"),
      collegeCode: selectedCollege?.code ?? null,
      sessionId: sessionFilterId,
      sessionLabel: sessionFilterId ? selectedSession?.label ?? "Current" : "All Sessions",
    },
    filters: {
      colleges: accessibleColleges,
      sessions: sessions.map((s) => ({
        id: s.id,
        label: s.label,
        isCurrent: s.isCurrent,
        status: s.status,
        isGlobal: s.collegeId === null,
      })),
    },
    permissions: {
      canSeeFinance,
      canSeeAdmissions,
      canSeeApprovals,
      canSeeAttendance,
      canSeeAudit,
      canSeeNetwork,
      canDownloadDailyPdf: isSuperAdmin || isAccountant,
    },
  };

  // =========================================================================
  // AGENT Portal (strictly own agentProfileId records only)
  // =========================================================================
  if (isAgent) {
    const agentId = ctx.agentProfileId ?? "__none__";
    const [
      myLeads,
      myApps,
      myStudents,
      earnedAgg,
      payableAgg,
      paidAgg,
      recentLeads,
    ] = await Promise.all([
      db.lead.count({ where: { agentId } }),
      db.application.groupBy({
        by: ["status"],
        where: { agentId },
        _count: { _all: true },
      }),
      db.student.count({ where: { agentId } }),
      db.commissionLedger.aggregate({
        where: { agentId, entryType: "EARNED" },
        _sum: { amount: true },
      }),
      db.commissionLedger.aggregate({
        where: { agentId, status: CommissionStatus.PAYABLE },
        _sum: { amount: true },
      }),
      db.commissionLedger.aggregate({
        where: { agentId, status: CommissionStatus.PAID },
        _sum: { amount: true },
      }),
      db.lead.findMany({
        where: { agentId },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: {
          id: true,
          fullName: true,
          phone: true,
          status: true,
          createdAt: true,
          course: { select: { name: true, code: true } },
          college: { select: { code: true } },
        },
      }),
    ]);

    const appStatusBreakdown = myApps.map((g) => ({
      status: g.status,
      count: g._count._all,
    }));

    return {
      ...baseMeta,
      agentPortal: {
        myLeads,
        myStudents,
        myApplicationsTotal: appStatusBreakdown.reduce((a, b) => a + b.count, 0),
        appStatusBreakdown,
        commissionEarned: round2(Number(earnedAgg._sum.amount ?? 0)),
        commissionPayable: round2(Number(payableAgg._sum.amount ?? 0)),
        commissionPaid: round2(Number(paidAgg._sum.amount ?? 0)),
        recentLeads: recentLeads.map((l) => ({
          id: l.id,
          fullName: l.fullName,
          phone: l.phone,
          status: l.status,
          courseName: l.course?.name ?? "—",
          collegeCode: l.college?.code ?? "AMKA HQ",
          createdAt: l.createdAt.toISOString(),
        })),
      },
    };
  }

  // =========================================================================
  // FACULTY / STAFF Personal Workspace (no admin/financial data)
  // =========================================================================
  if (isStaff) {
    const staffProfile = await db.staffProfile.findFirst({
      where: { userId: ctx.userId },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        department: true,
        designation: true,
      },
    });
    const staffId = staffProfile?.id ?? "__none__";
    const [
      assignedSubjects,
      todaySlots,
      monthlyStaffAtt,
      leaveRequests,
      leaveTypes,
    ] = await Promise.all([
      db.subject.findMany({
        where: { teacherId: staffId, isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          semester: true,
          course: { select: { name: true, code: true } },
        },
      }),
      db.timetableSlot.findMany({
        where: { teacherId: staffId },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        take: 12,
        include: {
          subject: { select: { code: true, name: true } },
          course: { select: { code: true, name: true } },
        },
      }),
      db.staffAttendance.findMany({
        where: {
          staffId,
          date: { gte: monthBounds.startDbDate, lte: monthBounds.endDbDate },
        },
        select: { status: true, date: true, checkInTime: true, checkOutTime: true },
      }),
      db.leaveRequest.findMany({
        where: { staffId },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { leaveType: { select: { name: true, annualQuota: true } } },
      }),
      ctx.collegeId
        ? db.leaveType.findMany({
            where: { collegeId: ctx.collegeId },
            select: { id: true, name: true, annualQuota: true },
          })
        : Promise.resolve([]),
    ]);

    const presentDays = monthlyStaffAtt.reduce(
      (sum, r) => sum + isEffectivePresent(r.status),
      0
    );
    const totalMarkedDays = monthlyStaffAtt.filter(
      (r) => r.status !== AttendanceStatus.HOLIDAY
    ).length;
    const totalQuota = leaveTypes.reduce((s, lt) => s + lt.annualQuota, 0);
    const usedLeaves = leaveRequests
      .filter((r) => r.status === "APPROVED")
      .reduce((s, r) => s + r.totalDays, 0);

    const todayRec = monthlyStaffAtt.find(
      (r) => r.date.toISOString().slice(0, 10) === reportDateKey
    );

    return {
      ...baseMeta,
      staffPortal: {
        profile: staffProfile,
        assignedSubjects,
        todaySlots: todaySlots.map((t) => ({
          id: t.id,
          dayOfWeek: t.dayOfWeek,
          startTime: t.startTime,
          endTime: t.endTime,
          roomNo: t.roomNo,
          subjectName: `${t.subject.code} — ${t.subject.name}`,
          courseCode: t.course.code,
        })),
        monthAttendance: {
          label: monthBounds.label,
          presentDays,
          totalMarkedDays,
          percent:
            totalMarkedDays > 0
              ? Math.round((presentDays / totalMarkedDays) * 1000) / 10
              : 100,
          todayStatus: todayRec?.status ?? null,
          todayCheckIn: todayRec?.checkInTime ?? null,
        },
        leaveBalance: {
          totalQuota,
          usedLeaves,
          remaining: Math.max(0, totalQuota - usedLeaves),
          pendingCount: leaveRequests.filter((l) => l.status === "PENDING").length,
          recentRequests: leaveRequests.map((l) => ({
            id: l.id,
            leaveType: l.leaveType.name,
            startDate: l.startDate.toISOString().slice(0, 10),
            endDate: l.endDate.toISOString().slice(0, 10),
            totalDays: l.totalDays,
            status: l.status,
          })),
        },
      },
    };
  }

  // =========================================================================
  // STUDENT Personal Workspace
  // =========================================================================
  if (isStudent) {
    const stuId = ctx.studentProfileId ?? "__none__";
    const [attRecords, installments, studentInfo] = await Promise.all([
      db.attendanceRecord.findMany({
        where: { studentId: stuId },
        select: { status: true },
      }),
      db.feeInstallment.findMany({
        where: { assignment: { studentId: stuId } },
        select: { amountDue: true, lateFine: true, amountPaid: true },
      }),
      db.student.findUnique({
        where: { id: stuId },
        select: {
          fullName: true,
          enrollmentNo: true,
          currentYear: true,
          course: { select: { name: true, code: true } },
          session: { select: { label: true } },
        },
      }),
    ]);

    const effAtt = attRecords.filter((r) => r.status !== AttendanceStatus.HOLIDAY);
    const attPresent = effAtt.reduce((s, r) => s + isEffectivePresent(r.status), 0);
    const billed = installments.reduce(
      (s, i) => s + Number(i.amountDue) + Number(i.lateFine),
      0
    );
    const paid = installments.reduce((s, i) => s + Number(i.amountPaid), 0);

    return {
      ...baseMeta,
      studentPortal: {
        student: studentInfo,
        attendancePercent:
          effAtt.length > 0 ? Math.round((attPresent / effAtt.length) * 1000) / 10 : 100,
        attendanceTotal: effAtt.length,
        attendancePresent: attPresent,
        feesPaid: round2(paid),
        feesPending: round2(Math.max(0, billed - paid)),
      },
    };
  }

  // =========================================================================
  // EXECUTIVE / ADMIN / ACCOUNTANT / ADMISSION_HANDLER Parallel Aggregation
  // =========================================================================
  const studentSessionWhere = sessionFilterId ? { sessionId: sessionFilterId } : {};
  const studentBaseWhere = {
    ...collegeFilter,
    ...studentSessionWhere,
    status: StudentStatus.ACTIVE,
  };

  const periodRange =
    period === "TODAY"
      ? { gte: dayBounds.startUtc, lte: dayBounds.endUtc }
      : period === "MONTH"
        ? { gte: monthBounds.startUtc, lte: monthBounds.endUtc }
        : selectedSession
          ? {
              gte: new Date(selectedSession.startDate.getTime() - 5.5 * 3600 * 1000),
              lte: new Date(selectedSession.endDate.getTime() + 18.5 * 3600 * 1000),
            }
          : undefined;

  const firstBucket = monthBuckets[0];
  const lastBucket = monthBuckets[monthBuckets.length - 1];

  const [
    // Students & seats
    enrolledStudentsCount,
    newStudentsThisMonth,
    seatCourses,
    // Network counts
    collegesCount,
    coursesCount,
    facultyCount,
    agentsCount,
    // Finance
    todayPaymentsRaw,
    monthToDatePaymentsAgg,
    periodPaymentsRaw,
    allInstallmentsRaw,
    trendPaymentsRaw,
    trendInstallmentsRaw,
    recentReceiptsRaw,
    // Approvals & Admissions & CRM
    pendingStudentLeadsRaw,
    pendingStudentLeadsCount,
    pendingAgentEnquiriesRaw,
    pendingAgentEnquiriesCount,
    totalLeadsCount,
    websiteLeadsCount,
    applicationsCount,
    confirmedAppsCount,
    todayNewLeadsCount,
    todayWebsiteRegsCount,
    todayConfirmedAppsCount,
    todayFollowUpsCount,
    pendingDocsStudentsCount,
    // Attendance
    todayStudentAttRaw,
    todayStaffAttRaw,
    allStudentAttRaw,
    // Audit (SUPER_ADMIN only)
    recentAuditRaw,
    // Colleges breakdown (for SUPER_ADMIN & network roles)
    collegesBreakdownRaw,
    pendingDayBookCount,
    pendingLeavesCount,
  ] = await Promise.all([
    db.student.count({ where: studentBaseWhere }),
    db.student.count({
      where: {
        ...collegeFilter,
        createdAt: { gte: monthBounds.startUtc, lte: monthBounds.endUtc },
      },
    }),
    db.course.findMany({
      where: { ...collegeFilter, isActive: true },
      select: { id: true, collegeId: true, totalSeats: true, filledSeats: true },
    }),
    canSeeNetwork || isAdmission || isAccountant
      ? db.college.count({
          where: {
            isActive: true,
            ...(scopedCollegeId ? { id: scopedCollegeId } : {}),
          },
        })
      : Promise.resolve(0),
    db.course.count({ where: { ...collegeFilter, isActive: true } }),
    canSeeNetwork || isAdmission
      ? db.staffProfile.count({
          where: {
            isActive: true,
            ...(scopedCollegeId
              ? { OR: [{ collegeId: scopedCollegeId }, { collegeId: null }] }
              : {}),
          },
        })
      : Promise.resolve(0),
    canSeeNetwork || isAdmission
      ? db.agentProfile.count({ where: { isActive: true } })
      : Promise.resolve(0),

    // Finance queries (ONLY if canSeeFinance)
    canSeeFinance
      ? db.payment.findMany({
          where: {
            ...collegeFilter,
            status: PaymentStatus.CAPTURED,
            OR: [
              { paidAt: { gte: dayBounds.startUtc, lte: dayBounds.endUtc } },
              {
                paidAt: null,
                createdAt: { gte: dayBounds.startUtc, lte: dayBounds.endUtc },
              },
            ],
          },
          select: { amount: true, method: true, collegeId: true },
        })
      : Promise.resolve([]),
    canSeeFinance
      ? db.payment.aggregate({
          where: {
            ...collegeFilter,
            status: PaymentStatus.CAPTURED,
            OR: [
              { paidAt: { gte: monthBounds.startUtc, lte: monthBounds.endUtc } },
              {
                paidAt: null,
                createdAt: { gte: monthBounds.startUtc, lte: monthBounds.endUtc },
              },
            ],
          },
          _sum: { amount: true },
        })
      : Promise.resolve({ _sum: { amount: null } }),
    canSeeFinance
      ? db.payment.findMany({
          where: {
            ...collegeFilter,
            status: PaymentStatus.CAPTURED,
            ...(periodRange
              ? {
                  OR: [
                    { paidAt: periodRange },
                    { paidAt: null, createdAt: periodRange },
                  ],
                }
              : {}),
          },
          select: { amount: true, method: true },
        })
      : Promise.resolve([]),
    canSeeFinance
      ? db.feeInstallment.findMany({
          where: {
            ...collegeFilter,
            ...(sessionFilterId
              ? {
                  assignment: {
                    OR: [{ sessionId: sessionFilterId }, { sessionId: null }],
                  },
                }
              : {}),
          },
          select: {
            collegeId: true,
            amountDue: true,
            lateFine: true,
            amountPaid: true,
          },
        })
      : Promise.resolve([]),
    canSeeFinance
      ? db.payment.findMany({
          where: {
            ...collegeFilter,
            status: PaymentStatus.CAPTURED,
            OR: [
              { paidAt: { gte: firstBucket.startUtc, lte: lastBucket.endUtc } },
              {
                paidAt: null,
                createdAt: { gte: firstBucket.startUtc, lte: lastBucket.endUtc },
              },
            ],
          },
          select: { amount: true, paidAt: true, createdAt: true },
        })
      : Promise.resolve([]),
    canSeeFinance
      ? db.feeInstallment.findMany({
          where: {
            ...collegeFilter,
            dueDate: { gte: firstBucket.startDbDate, lte: lastBucket.endDbDate },
          },
          select: { amountDue: true, lateFine: true, dueDate: true },
        })
      : Promise.resolve([]),
    canSeeFinance
      ? db.receipt.findMany({
          where: {
            ...collegeFilter,
            payment: { status: PaymentStatus.CAPTURED },
          },
          orderBy: { issuedAt: "desc" },
          take: 6,
          include: {
            college: { select: { code: true } },
            payment: {
              select: {
                id: true,
                amount: true,
                method: true,
                paidAt: true,
                createdAt: true,
                student: {
                  select: {
                    fullName: true,
                    enrollmentNo: true,
                    course: { select: { code: true } },
                  },
                },
              },
            },
          },
        })
      : Promise.resolve([]),

    // Approvals & Admissions & CRM (ONLY if canSeeAdmissions)
    canSeeApprovals
      ? db.lead.findMany({
          where: {
            source: LeadSource.WEBSITE,
            approvalStatus: "PENDING",
            ...(!isSuperAdmin && scopedCollegeId ? { collegeId: scopedCollegeId } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            referenceNo: true,
            fullName: true,
            phone: true,
            twelfthPercent: true,
            eligibilityStatus: true,
            createdAt: true,
            course: { select: { name: true, code: true } },
          },
        })
      : Promise.resolve([]),
    canSeeApprovals
      ? db.lead.count({
          where: {
            source: LeadSource.WEBSITE,
            approvalStatus: "PENDING",
            ...(!isSuperAdmin && scopedCollegeId ? { collegeId: scopedCollegeId } : {}),
          },
        })
      : Promise.resolve(0),
    canSeeApprovals
      ? db.agentEnquiry.findMany({
          where: { status: AgentEnquiryStatus.PENDING },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            referenceNo: true,
            fullName: true,
            agencyName: true,
            phone: true,
            courseNames: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    canSeeApprovals
      ? db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.PENDING } })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.lead.count({
          where: {
            ...collegeFilter,
            ...(periodRange ? { createdAt: periodRange } : {}),
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.lead.count({
          where: {
            source: LeadSource.WEBSITE,
            ...(!isSuperAdmin && scopedCollegeId ? { collegeId: scopedCollegeId } : {}),
            ...(periodRange ? { createdAt: periodRange } : {}),
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.application.count({
          where: {
            ...collegeFilter,
            ...(sessionFilterId ? { sessionId: sessionFilterId } : {}),
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.application.count({
          where: {
            ...collegeFilter,
            ...(sessionFilterId ? { sessionId: sessionFilterId } : {}),
            status: ApplicationStatus.CONFIRMED,
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.lead.count({
          where: {
            ...collegeFilter,
            createdAt: { gte: dayBounds.startUtc, lte: dayBounds.endUtc },
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.lead.count({
          where: {
            source: LeadSource.WEBSITE,
            ...(!isSuperAdmin && scopedCollegeId ? { collegeId: scopedCollegeId } : {}),
            createdAt: { gte: dayBounds.startUtc, lte: dayBounds.endUtc },
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.application.count({
          where: {
            ...collegeFilter,
            status: ApplicationStatus.CONFIRMED,
            confirmedAt: { gte: dayBounds.startUtc, lte: dayBounds.endUtc },
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.lead.count({
          where: {
            ...collegeFilter,
            status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] },
            nextFollowUpAt: { lte: dayBounds.endUtc },
          },
        })
      : Promise.resolve(0),
    canSeeAdmissions
      ? db.document.count({
          where: {
            ...collegeFilter,
            studentId: { not: null },
            verificationStatus: VerificationStatus.PENDING,
          },
        })
      : Promise.resolve(0),

    // Attendance queries
    canSeeAttendance
      ? db.attendanceRecord.findMany({
          where: {
            ...collegeFilter,
            session: { date: dayBounds.dbDateUtc },
          },
          select: { collegeId: true, status: true, source: true },
        })
      : Promise.resolve([]),
    canSeeAttendance
      ? db.staffAttendance.findMany({
          where: {
            ...collegeFilter,
            date: dayBounds.dbDateUtc,
          },
          select: { collegeId: true, status: true, source: true },
        })
      : Promise.resolve([]),
    canSeeAttendance
      ? db.attendanceRecord.findMany({
          where: { ...collegeFilter },
          select: { studentId: true, status: true },
        })
      : Promise.resolve([]),

    // Audit Logs (SUPER_ADMIN only)
    canSeeAudit
      ? db.auditLog.findMany({
          where: { ...collegeFilter },
          orderBy: { createdAt: "desc" },
          take: 6,
          include: { college: { select: { code: true } } },
        })
      : Promise.resolve([]),

    // College Performance Table (SUPER_ADMIN / COLLEGE_ADMIN / ACCOUNTANT / ADMISSION)
    db.college.findMany({
      where: {
        isActive: true,
        ...(scopedCollegeId ? { id: scopedCollegeId } : {}),
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        code: true,
        city: true,
        state: true,
        university: { select: { code: true } },
        _count: {
          select: {
            courses: { where: { isActive: true } },
            students: { where: { status: StudentStatus.ACTIVE } },
            staffProfiles: { where: { isActive: true } },
          },
        },
      },
    }),
    canSeeFinance
      ? db.dayBookClosing.count({ where: { status: "SUBMITTED" } }).catch(() => 0)
      : Promise.resolve(0),
    canSeeFinance || canSeeAttendance
      ? db.leaveRequest.count({ where: { status: "PENDING" } }).catch(() => 0)
      : Promise.resolve(0),
  ]);

  // --- Aggregate Finance ---
  let todayCollection = 0;
  let todayCash = 0;
  let todayUpiBank = 0;
  const todayModeMap = new Map<string, number>();
  const todayCollegeColMap = new Map<string, number>();
  for (const p of todayPaymentsRaw) {
    const amt = Number(p.amount);
    todayCollection += amt;
    if (p.method === PaymentMethod.CASH) todayCash += amt;
    else todayUpiBank += amt;
    todayModeMap.set(p.method, (todayModeMap.get(p.method) ?? 0) + amt);
    todayCollegeColMap.set(p.collegeId, (todayCollegeColMap.get(p.collegeId) ?? 0) + amt);
  }

  let totalBilled = 0;
  let totalCollected = 0;
  let totalPendingDues = 0;
  const collegePaidMap = new Map<string, number>();
  const collegeDueMap = new Map<string, number>();
  for (const inst of allInstallmentsRaw) {
    const due = Number(inst.amountDue) + Number(inst.lateFine);
    const paid = Number(inst.amountPaid);
    const bal = Math.max(0, due - paid);
    totalBilled += due;
    totalCollected += paid;
    totalPendingDues += bal;
    collegePaidMap.set(inst.collegeId, (collegePaidMap.get(inst.collegeId) ?? 0) + paid);
    collegeDueMap.set(inst.collegeId, (collegeDueMap.get(inst.collegeId) ?? 0) + bal);
  }
  const collectionRecoveryPct =
    totalBilled > 0 ? Math.min(100, Math.round((totalCollected / totalBilled) * 1000) / 10) : 0;

  // Monthly Trend (12 buckets)
  const monthlyTrend = monthBuckets.map((b) => {
    let collected = 0;
    let billed = 0;
    for (const p of trendPaymentsRaw) {
      const dt = p.paidAt ?? p.createdAt;
      if (dt >= b.startUtc && dt <= b.endUtc) collected += Number(p.amount);
    }
    for (const i of trendInstallmentsRaw) {
      if (i.dueDate >= b.startDbDate && i.dueDate <= b.endDbDate) {
        billed += Number(i.amountDue) + Number(i.lateFine);
      }
    }
    return {
      key: b.key,
      label: b.label,
      collected: round2(collected),
      billed: round2(billed),
    };
  });

  // Payment Mode Split (for selected period)
  const periodModeTotals = new Map<string, { amount: number; count: number }>();
  let periodTotalAmount = 0;
  for (const p of periodPaymentsRaw) {
    const amt = Number(p.amount);
    periodTotalAmount += amt;
    const prev = periodModeTotals.get(p.method) ?? { amount: 0, count: 0 };
    prev.amount += amt;
    prev.count += 1;
    periodModeTotals.set(p.method, prev);
  }
  const paymentModeSplit = Array.from(periodModeTotals.entries())
    .map(([method, stats]) => ({
      method,
      label: METHOD_LABELS[method] ?? method,
      amount: round2(stats.amount),
      count: stats.count,
      percent:
        periodTotalAmount > 0 ? Math.round((stats.amount / periodTotalAmount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // --- Aggregate Attendance ---
  const effTodayStu = todayStudentAttRaw.filter((r) => r.status !== AttendanceStatus.HOLIDAY);
  const todayStuPresent = effTodayStu.reduce((s, r) => s + isEffectivePresent(r.status), 0);
  const todayStuPercent =
    effTodayStu.length > 0 ? Math.round((todayStuPresent / effTodayStu.length) * 1000) / 10 : 0;
  const stuManualCount = todayStudentAttRaw.filter((r) => r.source !== "BIOMETRIC").length;
  const stuBioCount = todayStudentAttRaw.filter((r) => r.source === "BIOMETRIC").length;

  let staffPresent = 0;
  let staffLate = 0;
  let staffAbsent = 0;
  let staffLeave = 0;
  let staffHalfDay = 0;
  let staffManualCount = 0;
  let staffBioCount = 0;
  for (const r of todayStaffAttRaw) {
    if (r.status === AttendanceStatus.PRESENT) staffPresent += 1;
    else if (r.status === AttendanceStatus.LATE) staffLate += 1;
    else if (r.status === AttendanceStatus.ABSENT) staffAbsent += 1;
    else if (r.status === AttendanceStatus.LEAVE) staffLeave += 1;
    else if (r.status === AttendanceStatus.HALF_DAY) staffHalfDay += 1;
    if (r.source === "BIOMETRIC") staffBioCount += 1;
    else staffManualCount += 1;
  }

  // Low Attendance (<75%) count across students
  const stuAttMap = new Map<string, { present: number; total: number }>();
  for (const r of allStudentAttRaw) {
    if (r.status === AttendanceStatus.HOLIDAY) continue;
    const prev = stuAttMap.get(r.studentId) ?? { present: 0, total: 0 };
    prev.total += 1;
    prev.present += isEffectivePresent(r.status);
    stuAttMap.set(r.studentId, prev);
  }
  let lowAttendanceCount = 0;
  for (const v of stuAttMap.values()) {
    if (v.total > 0 && (v.present / v.total) * 100 < 75) lowAttendanceCount += 1;
  }

  // Seat totals & per-college seat map
  let totalSeats = 0;
  let filledSeats = 0;
  const collegeSeatMap = new Map<string, { total: number; filled: number }>();
  for (const c of seatCourses) {
    totalSeats += c.totalSeats;
    filledSeats += c.filledSeats;
    const prev = collegeSeatMap.get(c.collegeId) ?? { total: 0, filled: 0 };
    prev.total += c.totalSeats;
    prev.filled += c.filledSeats;
    collegeSeatMap.set(c.collegeId, prev);
  }

  // Pending Approvals merged queue (latest 5)
  const mergedApprovals = [
    ...pendingStudentLeadsRaw.map((l) => ({
      id: l.id,
      kind: "STUDENT" as const,
      refNo: effectiveLeadRef(l),
      name: l.fullName,
      subtitle: l.course?.name ?? "Course Pending",
      phone: l.phone,
      eligibilityStatus: l.eligibilityStatus,
      twelfthPercent: l.twelfthPercent !== null ? Number(l.twelfthPercent) : null,
      createdAt: l.createdAt.toISOString(),
      href: "/approvals?tab=students&status=PENDING",
    })),
    ...pendingAgentEnquiriesRaw.map((a) => ({
      id: a.id,
      kind: "AGENT" as const,
      refNo: a.referenceNo,
      name: a.fullName,
      subtitle: a.agencyName,
      phone: a.phone,
      eligibilityStatus: null as string | null,
      twelfthPercent: null as number | null,
      createdAt: a.createdAt.toISOString(),
      href: "/approvals?tab=agents&status=PENDING",
    })),
  ]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 5);

  // College Performance Table rows
  const collegePerformance = collegesBreakdownRaw.map((c) => {
    const seats = collegeSeatMap.get(c.id) ?? { total: 0, filled: 0 };
    const colStuAtt = todayStudentAttRaw.filter(
      (r) => r.collegeId === c.id && r.status !== AttendanceStatus.HOLIDAY
    );
    const colStuPresent = colStuAtt.reduce((s, r) => s + isEffectivePresent(r.status), 0);
    const colStaffToday = todayStaffAttRaw.filter(
      (r) =>
        r.collegeId === c.id &&
        (r.status === AttendanceStatus.PRESENT ||
          r.status === AttendanceStatus.LATE ||
          r.status === AttendanceStatus.HALF_DAY)
    ).length;

    return {
      id: c.id,
      name: c.name,
      code: c.code,
      city: c.city,
      state: c.state,
      universityCode: c.university.code,
      coursesCount: c._count.courses,
      studentsCount: c._count.students,
      totalSeats: seats.total,
      filledSeats: seats.filled,
      facultyCount: c._count.staffProfiles,
      todayCollected: canSeeFinance ? round2(todayCollegeColMap.get(c.id) ?? 0) : 0,
      collected: canSeeFinance ? round2(collegePaidMap.get(c.id) ?? 0) : 0,
      pendingDues: canSeeFinance ? round2(collegeDueMap.get(c.id) ?? 0) : 0,
      todayStudentPct:
        colStuAtt.length > 0 ? Math.round((colStuPresent / colStuAtt.length) * 1000) / 10 : null,
      todayStaffPresent: colStaffToday,
      todayStaffTotal: c._count.staffProfiles,
    };
  });

  // College seat availability summary for Admission Handler
  const seatsByCollege = collegesBreakdownRaw.map((c) => {
    const s = collegeSeatMap.get(c.id) ?? { total: 0, filled: 0 };
    return {
      collegeId: c.id,
      collegeName: c.name,
      collegeCode: c.code,
      filledSeats: s.filled,
      totalSeats: s.total,
      availableSeats: Math.max(0, s.total - s.filled),
    };
  });

  return {
    ...baseMeta,
    kpis: {
      enrolledStudents: enrolledStudentsCount,
      newStudentsThisMonth,
      totalSeats,
      filledSeats: Math.max(filledSeats, enrolledStudentsCount),
      seatFillPct: totalSeats > 0 ? Math.min(100, Math.round((Math.max(filledSeats, enrolledStudentsCount) / totalSeats) * 100)) : 0,
      todayCollection: round2(todayCollection),
      todayReceiptsCount: todayPaymentsRaw.length,
      todayCash: round2(todayCash),
      todayUpiBank: round2(todayUpiBank),
      todayModeBreakdown: Object.fromEntries(todayModeMap.entries()),
      monthToDateCollection: round2(Number(monthToDatePaymentsAgg._sum.amount ?? 0)),
      totalBilled: round2(totalBilled),
      totalCollected: round2(totalCollected),
      totalPendingDues: round2(totalPendingDues),
      collectionRecoveryPct,
      pendingStudentRegistrations: pendingStudentLeadsCount,
      pendingAgentRegistrations: pendingAgentEnquiriesCount,
      pendingApprovalsTotal: pendingStudentLeadsCount + pendingAgentEnquiriesCount,
      todayStudentAttendance: {
        marked: effTodayStu.length,
        present: round2(todayStuPresent),
        percent: todayStuPercent,
        manualCount: stuManualCount,
        biometricCount: stuBioCount,
      },
      todayStaffAttendance: {
        activeTotal: facultyCount,
        marked: todayStaffAttRaw.length,
        present: staffPresent,
        late: staffLate,
        absent: staffAbsent,
        leave: staffLeave,
        halfDay: staffHalfDay,
        effectivePresent: staffPresent + staffLate + staffHalfDay * 0.5,
        manualCount: staffManualCount,
        biometricCount: staffBioCount,
      },
      network: {
        collegesCount,
        coursesCount,
        facultyCount,
        agentsCount,
      },
    },
    dailyActivity: {
      newLeadsToday: todayNewLeadsCount,
      websiteRegistrationsToday: todayWebsiteRegsCount,
      confirmedAdmissionsToday: todayConfirmedAppsCount,
    },
    pendingApprovalsQueue: mergedApprovals,
    alerts: {
      lowAttendanceCount,
      pendingDocsCount: pendingDocsStudentsCount,
      todayFollowUpsCount,
      pendingDayBookCount,
      pendingLeavesCount,
      biometricStatus: {
        configured: false,
        manualToday: stuManualCount + staffManualCount,
        biometricToday: stuBioCount + staffBioCount,
        unmappedCount: 0,
      },
    },
    analytics: {
      monthlyTrend,
      paymentModeSplit,
      periodTotalAmount: round2(periodTotalAmount),
      admissionsFunnel: {
        totalLeads: totalLeadsCount,
        websiteRegistrations: websiteLeadsCount,
        onlineApplications: applicationsCount,
        confirmedStudents: confirmedAppsCount,
      },
    },
    collegePerformance,
    seatsByCollege,
    recentReceipts: recentReceiptsRaw.map((r) => ({
      id: r.id,
      receiptNo: r.receiptNo,
      issuedAt: r.issuedAt.toISOString(),
      collegeCode: r.college.code,
      studentName: r.payment.student.fullName,
      enrollmentNo: r.payment.student.enrollmentNo,
      courseCode: r.payment.student.course.code,
      amount: round2(Number(r.payment.amount)),
      method: r.payment.method,
      methodLabel: METHOD_LABELS[r.payment.method] ?? r.payment.method,
    })),
    recentAudit: recentAuditRaw.map((a) => ({
      id: a.id,
      module: a.module,
      action: a.action,
      entityType: a.entityType,
      actorEmail: a.actorEmail ?? "System",
      actorRole: a.actorRole ?? null,
      collegeCode: a.college?.code ?? "Global",
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export type DashboardSummaryPayload = Awaited<ReturnType<typeof loadDashboardSummary>>;
