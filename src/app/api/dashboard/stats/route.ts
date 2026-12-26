import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentScopedWhere, buildCollegeWhere, buildSelfCollegeWhere } from "@/lib/tenant";
import { AgentEnquiryStatus, ApplicationStatus, CommissionStatus, LeadSource } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireAuth();
    const collegeWhere = buildCollegeWhere(ctx);
    const selfCollegeWhere = buildSelfCollegeWhere(ctx);
    const agentScoped = buildAgentScopedWhere(ctx);

    const [
      universitiesCount,
      collegesCount,
      coursesCount,
      activeSessionsCount,
      usersCount,
      seatAgg,
      leadsCount,
      pendingAppsCount,
      studentsCount,
      commissionAgg,
      recentAudit,
      collegeBreakdown,
      pendingStudentRegistrations,
      pendingAgentRegistrations,
    ] = await Promise.all([
      db.university.count({ where: { isActive: true } }),
      db.college.count({ where: { ...selfCollegeWhere, isActive: true } }),
      db.course.count({ where: { ...collegeWhere, isActive: true } }),
      db.academicSession.count({
        where: {
          isCurrent: true,
          ...(ctx.role !== "SUPER_ADMIN" && ctx.collegeId
            ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
            : {}),
        },
      }),
      ctx.role === "SUPER_ADMIN" || ctx.role === "COLLEGE_ADMIN"
        ? db.user.count({ where: { ...collegeWhere, isActive: true } })
        : Promise.resolve(0),
      db.course.aggregate({
        where: { ...collegeWhere, isActive: true },
        _sum: { totalSeats: true, filledSeats: true },
      }),
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "AGENT"].includes(ctx.role)
        ? db.lead.count({ where: agentScoped })
        : Promise.resolve(0),
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "AGENT"].includes(ctx.role)
        ? db.application.count({
            where: {
              ...agentScoped,
              status: { in: [ApplicationStatus.SUBMITTED, ApplicationStatus.UNDER_REVIEW] },
            },
          })
        : Promise.resolve(0),
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT", "AGENT"].includes(ctx.role)
        ? db.student.count({ where: agentScoped })
        : Promise.resolve(0),
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT", "AGENT"].includes(ctx.role)
        ? db.commissionLedger.aggregate({
            where: { ...agentScoped, status: CommissionStatus.PAYABLE },
            _sum: { amount: true },
          })
        : Promise.resolve({ _sum: { amount: null } }),
      ctx.role === "SUPER_ADMIN" || ctx.role === "COLLEGE_ADMIN"
        ? db.auditLog.findMany({
            where: collegeWhere,
            orderBy: { createdAt: "desc" },
            take: 8,
            include: { college: { select: { code: true } } },
          })
        : Promise.resolve([]),
      ctx.role === "SUPER_ADMIN"
        ? db.college.findMany({
            where: { isActive: true },
            orderBy: { name: "asc" },
            include: {
              university: { select: { code: true } },
              _count: { select: { courses: true, users: true, sessions: true, students: true } },
            },
          })
        : Promise.resolve([]),
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(ctx.role)
        ? db.lead.count({
            where: {
              source: LeadSource.WEBSITE,
              approvalStatus: "PENDING",
              ...(ctx.role !== "SUPER_ADMIN" && ctx.collegeId ? { collegeId: ctx.collegeId } : {}),
            },
          })
        : Promise.resolve(0),
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(ctx.role)
        ? db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.PENDING } })
        : Promise.resolve(0),
    ]);

    return NextResponse.json(
      {
        role: ctx.role,
        collegeId: ctx.collegeId,
        collegeName: ctx.collegeName,
        metrics: {
          universitiesCount,
          collegesCount,
          coursesCount,
          activeSessionsCount,
          usersCount,
          totalSeats: seatAgg._sum.totalSeats ?? 0,
          filledSeats: seatAgg._sum.filledSeats ?? 0,
          leadsCount,
          pendingAppsCount,
          studentsCount,
          payableCommission: Number(commissionAgg._sum.amount ?? 0),
          pendingStudentRegistrations,
          pendingAgentRegistrations,
        },
        recentAudit,
        collegeBreakdown,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
