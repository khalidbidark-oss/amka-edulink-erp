import { NextRequest, NextResponse } from "next/server";
import { AgentEnquiryStatus, LeadSource, LeaveStatus, StudentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, buildSelfCollegeWhere } from "@/lib/tenant";
import { computeBookBalance } from "@/lib/validators/phase3";
import { getFinancialYearForDate, listFinancialYears } from "@/lib/accounts-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const baseWhere = buildCollegeWhere(ctx, collegeId && collegeId !== "ALL" ? collegeId : null);

    const [
      colleges,
      coursesCount,
      studentsCount,
      facultyCount,
      leadsCount,
      pendingStudentRegs,
      pendingAgentRegs,
      volumesCount,
      hostelCount,
      pendingLeavesCount,
      installments,
      books,
      examCycles,
      assignments,
      payrollRuns,
      routes,
    ] = await Promise.all([
      db.college.findMany({
        where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
      db.course.count({ where: { isActive: true, ...baseWhere } }),
      db.student.count({ where: { status: StudentStatus.ACTIVE, ...baseWhere } }),
      db.staffProfile.count({
        where: {
          isActive: true,
          ...(collegeId && collegeId !== "ALL" ? { collegeId } : {}),
        },
      }),
      db.lead.count({ where: baseWhere }),
      db.lead.count({ where: { source: LeadSource.WEBSITE, status: "NEW" } }),
      db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.PENDING } }),
      db.bookCopy.count({ where: baseWhere }),
      db.hostelAllocation.count({ where: { isActive: true, ...baseWhere } }),
      db.leaveRequest.count({ where: { status: LeaveStatus.PENDING, ...baseWhere } }),
      db.feeInstallment.findMany({
        where: {
          status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
          ...baseWhere,
        },
        select: { amountDue: true, amountPaid: true, lateFine: true },
      }),
      db.accountBook.findMany({
        where: { isActive: true, ...baseWhere },
        orderBy: [{ isTrustHq: "desc" }, { name: "asc" }],
        include: {
          college: { select: { name: true, code: true } },
          transactions: { select: { direction: true, amount: true } },
        },
      }),
      db.exam.findMany({
        where: baseWhere,
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          id: true,
          name: true,
          examType: true,
          academicYear: true,
          status: true,
          college: { select: { code: true } },
          course: { select: { name: true, code: true } },
        },
      }),
      db.assignment.findMany({
        where: baseWhere,
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          id: true,
          title: true,
          academicYear: true,
        },
      }),
      db.payrollRun.findMany({
        where: baseWhere,
        orderBy: [{ year: "desc" }, { month: "desc" }],
        take: 30,
        include: {
          college: { select: { code: true, name: true } },
          payslips: { select: { netSalary: true } },
        },
      }),
      db.transportRoute.findMany({
        where: { isActive: true, ...(collegeId && collegeId !== "ALL" ? { OR: [{ collegeId }, { collegeId: null }] } : {}) },
        orderBy: { routeName: "asc" },
        select: { id: true, routeName: true },
      }),
    ]);

    const pendingFeeDues = Math.round(
      installments.reduce(
        (s, i) => s + Math.max(0, Number(i.amountDue) + Number(i.lateFine) - Number(i.amountPaid)),
        0
      )
    );

    const mappedBooks = books.map((b) => ({
      id: b.id,
      name: b.name,
      bookType: b.bookType,
      isTrustHq: b.isTrustHq,
      label: b.isTrustHq ? `${b.name} (HQ)` : `${b.name} (${b.college.code})`,
      balance: computeBookBalance(
        Number(b.openingBalance),
        b.transactions.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
      ),
    }));
    const totalLiquidity = Math.round(mappedBooks.reduce((s, b) => s + b.balance, 0));

    return NextResponse.json(
      {
        isSuperAdmin,
        role: ctx.role,
        effectiveModules: ctx.effectiveModules ?? [],
        activeFy: getFinancialYearForDate(),
        financialYears: listFinancialYears(),
        colleges,
        kpis: {
          collegesCount: colleges.length,
          coursesCount,
          studentsCount,
          facultyCount,
          leadsCount,
          pendingApprovals: pendingStudentRegs + pendingAgentRegs,
          volumesCount,
          hostelCount,
          pendingLeavesCount,
          pendingFeeDues,
          totalLiquidity,
        },
        examCycles: examCycles.map((e) => ({
          id: e.id,
          label: `${e.name} — ${e.college.code} · ${e.course.code} Y${e.academicYear} (${e.status})`,
        })),
        assignments: assignments.map((a) => ({
          id: a.id,
          label: `${a.title}${a.academicYear ? ` (Y${a.academicYear})` : ""}`,
        })),
        payrollRuns: payrollRuns.map((r) => ({
          id: r.id,
          label: `${r.month}/${r.year} — ${r.college.code} (${r.status})`,
          netTotal: Math.round(r.payslips.reduce((s, p) => s + Number(p.netSalary), 0)),
        })),
        accountBooks: mappedBooks,
        routes: routes.map((r) => ({ id: r.id, label: r.routeName })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
