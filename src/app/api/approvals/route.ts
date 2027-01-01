import { NextRequest, NextResponse } from "next/server";
import { AgentEnquiryStatus, LeadSource, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { detectProgramCategory, getProgramCategoryLabel } from "@/lib/registration-level";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.COLLEGE_ADMIN,
  UserRole.ADMISSION_STAFF,
];

function effectiveRef(lead: { id: string; referenceNo: string | null; createdAt: Date }): string {
  if (lead.referenceNo) return lead.referenceNo;
  const yr = lead.createdAt.getFullYear();
  return `AMKA-${yr}-${lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;
}

/**
 * GET /api/approvals
 * Live public Student & Agent registrations center for SUPER_ADMIN (unrestricted,
 * ignores sidebar college scope!) and authorized Admission Staff / College Admin.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("leads:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && !ALLOWED_ROLES.includes(ctx.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const statusFilter = (sp.get("status") ?? "ALL").trim().toUpperCase();
    const sourceFilter = (sp.get("source") ?? "ALL").trim().toUpperCase();
    const eligibilityFilter = (sp.get("eligibility") ?? "ALL").trim();
    const search = (sp.get("search") ?? "").trim();
    const dateFrom = (sp.get("from") ?? "").trim();
    const dateTo = (sp.get("to") ?? "").trim();

    let dateRange: { gte?: Date; lte?: Date } | undefined;
    if (dateFrom || dateTo) {
      dateRange = {};
      if (dateFrom) {
        const d = new Date(`${dateFrom}T00:00:00.000Z`);
        if (!Number.isNaN(d.getTime())) dateRange.gte = d;
      }
      if (dateTo) {
        const d = new Date(`${dateTo}T23:59:59.999Z`);
        if (!Number.isNaN(d.getTime())) dateRange.lte = d;
      }
    }

    // SUPER_ADMIN ALWAYS sees ALL website & central agent registrations regardless of sidebar DATA SCOPE.
    const studentWhere = {
      source:
        sourceFilter === "AGENT"
          ? LeadSource.AGENT
          : sourceFilter === "WEBSITE"
            ? LeadSource.WEBSITE
            : { in: [LeadSource.WEBSITE, LeadSource.AGENT] },
      ...(!isSuperAdmin && ctx.collegeId
        ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
        : {}),
      ...(statusFilter === "PENDING"
        ? { approvalStatus: { in: ["PENDING", "PENDING_ALLOCATION", "PENDING_COLLEGE_ASSIGNMENT"] } }
        : statusFilter !== "ALL" && ["APPROVED", "REJECTED"].includes(statusFilter)
          ? { approvalStatus: statusFilter }
          : {}),
      ...(eligibilityFilter === "Eligible" || eligibilityFilter === "Not Eligible"
        ? { eligibilityStatus: eligibilityFilter }
        : {}),
      ...(dateRange ? { createdAt: dateRange } : {}),
      ...(search
        ? {
            OR: [
              { referenceNo: { contains: search, mode: "insensitive" as const } },
              { id: { endsWith: search.split("-").pop() ?? search, mode: "insensitive" as const } },
              { fullName: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { course: { name: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const agentWhere = {
      ...(statusFilter !== "ALL" && statusFilter in AgentEnquiryStatus
        ? { status: statusFilter as AgentEnquiryStatus }
        : {}),
      ...(dateRange ? { createdAt: dateRange } : {}),
      ...(search
        ? {
            OR: [
              { referenceNo: { contains: search, mode: "insensitive" as const } },
              { fullName: { contains: search, mode: "insensitive" as const } },
              { agencyName: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { cityState: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [
      studentRows,
      agentRows,
      pendingStudentsCount,
      approvedStudentsCount,
      rejectedStudentsCount,
      pendingAgentsCount,
      approvedAgentsCount,
      rejectedAgentsCount,
    ] = await Promise.all([
      db.lead.findMany({
        where: studentWhere,
        orderBy: { createdAt: "desc" },
        take: 300,
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true, level: true } },
          agent: { select: { id: true, agentCode: true, agencyName: true } },
          application: { select: { id: true, applicationNo: true, status: true } },
        },
      }),
      db.agentEnquiry.findMany({
        where: agentWhere,
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      db.lead.count({
        where: {
          source: { in: [LeadSource.WEBSITE, LeadSource.AGENT] },
          approvalStatus: { in: ["PENDING", "PENDING_COLLEGE_ASSIGNMENT"] },
          ...(!isSuperAdmin && ctx.collegeId
            ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
            : {}),
        },
      }),
      db.lead.count({
        where: {
          source: { in: [LeadSource.WEBSITE, LeadSource.AGENT] },
          approvalStatus: "APPROVED",
          ...(!isSuperAdmin && ctx.collegeId ? { collegeId: ctx.collegeId } : {}),
        },
      }),
      db.lead.count({
        where: {
          source: { in: [LeadSource.WEBSITE, LeadSource.AGENT] },
          approvalStatus: "REJECTED",
          ...(!isSuperAdmin && ctx.collegeId
            ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
            : {}),
        },
      }),
      db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.PENDING } }),
      db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.APPROVED } }),
      db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.REJECTED } }),
    ]);

    const masterCourseIds = Array.from(
      new Set(studentRows.map((l) => l.masterCourseId).filter((id): id is string => Boolean(id)))
    );
    const masterCourses =
      masterCourseIds.length > 0
        ? await db.masterCourse.findMany({
            where: { id: { in: masterCourseIds } },
            select: { id: true, name: true, code: true, department: true, level: true },
          })
        : [];
    const mcMap = new Map(masterCourses.map((mc) => [mc.id, mc]));

    const students = studentRows.map((l) => {
      const mc = l.masterCourseId ? mcMap.get(l.masterCourseId) : null;
      const cat = detectProgramCategory(l.course?.name ?? mc?.name, l.course?.level ?? mc?.level);
      return {
        id: l.id,
        referenceNo: effectiveRef(l),
        source: l.source,
        fullName: l.fullName,
        fatherName: l.fatherName,
        motherName: l.motherName,
        dob: l.dob ? l.dob.toISOString().slice(0, 10) : null,
        phone: l.phone,
        email: l.email,
        tenthPercent: l.tenthPercent !== null ? Number(l.tenthPercent) : null,
        englishMarks: l.englishMarks !== null ? Number(l.englishMarks) : null,
        physicsMarks: l.physicsMarks !== null ? Number(l.physicsMarks) : null,
        chemistryMarks: l.chemistryMarks !== null ? Number(l.chemistryMarks) : null,
        biologyMarks: l.biologyMarks !== null ? Number(l.biologyMarks) : null,
        twelfthPercent: l.twelfthPercent !== null ? Number(l.twelfthPercent) : null,
        eligibilityStatus: l.eligibilityStatus,
        neetRank: l.neetRank,
        aadhaarMasked: maskAadhaar(l.aadhaarLast4),
        aadhaarAddress: l.aadhaarAddress,
        notes: l.notes,
        approvalStatus: l.approvalStatus,
        collegeAssigned: l.collegeAssigned,
        masterCourseId: l.masterCourseId,
        masterCourse: mc ?? null,
        department: l.department ?? mc?.department ?? null,
        admissionYear: l.admissionYear ?? 1,
        sessionId: l.sessionId,
        agent: l.agent,
        agentQuotedStudentFee:
          l.agentQuotedStudentFee !== null ? Number(l.agentQuotedStudentFee) : null,
        amkaFixedNetRate:
          l.amkaFixedNetRate !== null ? Number(l.amkaFixedNetRate) : null,
        agentFeePackageNotes: l.agentFeePackageNotes ?? null,
        rejectionReason: l.rejectionReason,
        assignedCollegeId: l.assignedCollegeId,
        approvedStudentId: l.approvedStudentId,
        reviewedAt: l.reviewedAt,
        createdAt: l.createdAt,
        college: l.college,
        course: l.course,
        programCategory: cat,
        programLevelLabel: getProgramCategoryLabel(cat),
        application: l.application,
      };
    });

    return NextResponse.json(
      {
        students,
        agents: agentRows,
        summary: {
          pendingStudents: pendingStudentsCount,
          approvedStudents: approvedStudentsCount,
          rejectedStudents: rejectedStudentsCount,
          pendingAgents: pendingAgentsCount,
          approvedAgents: approvedAgentsCount,
          rejectedAgents: rejectedAgentsCount,
          totalPending: pendingStudentsCount + pendingAgentsCount,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
