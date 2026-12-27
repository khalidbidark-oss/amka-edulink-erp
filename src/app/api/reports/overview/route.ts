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
    const isSingleCollege = Boolean(collegeId && collegeId !== "ALL");
    const baseWhere = buildCollegeWhere(ctx, isSingleCollege ? collegeId : null);

    const [
      colleges,
      allCourses,
      allStudents,
      allFaculty,
      leadsCount,
      pendingStudentRegs,
      pendingAgentRegs,
      allCopies,
      hostelCount,
      pendingLeavesCount,
      allInstallments,
      allBooks,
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
      db.course.findMany({ where: { isActive: true }, select: { id: true, collegeId: true } }),
      db.student.findMany({ where: { status: StudentStatus.ACTIVE }, select: { id: true, collegeId: true } }),
      db.staffProfile.findMany({ where: { isActive: true }, select: { id: true, collegeId: true } }),
      db.lead.count({ where: baseWhere }),
      db.lead.count({
        where: {
          source: LeadSource.WEBSITE,
          status: "NEW",
          ...(isSingleCollege && collegeId
            ? { OR: [{ assignedCollegeId: collegeId }, { collegeId }] }
            : {}),
        },
      }),
      db.agentEnquiry.count({ where: { status: AgentEnquiryStatus.PENDING } }),
      db.bookCopy.findMany({ select: { id: true, collegeId: true } }),
      db.hostelAllocation.count({ where: { isActive: true, ...baseWhere } }),
      db.leaveRequest.count({ where: { status: LeaveStatus.PENDING, ...baseWhere } }),
      db.feeInstallment.findMany({
        where: { status: { in: ["PENDING", "PARTIAL", "OVERDUE"] } },
        select: { collegeId: true, amountDue: true, amountPaid: true, lateFine: true },
      }),
      db.accountBook.findMany({
        where: { isActive: true },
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
        where: { isActive: true, ...(isSingleCollege ? { OR: [{ collegeId }, { collegeId: null }] } : {}) },
        orderBy: { routeName: "asc" },
        select: { id: true, routeName: true },
      }),
    ]);

    const mappedAllBooks = allBooks.map((b) => ({
      id: b.id,
      collegeId: b.collegeId,
      name: b.name,
      bookType: b.bookType,
      isTrustHq: b.isTrustHq,
      label: b.isTrustHq ? `${b.name} (HQ)` : `${b.name} (${b.college.code})`,
      balance: computeBookBalance(
        Number(b.openingBalance),
        b.transactions.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
      ),
    }));

    const visibleCollegeIds = new Set(colleges.map((c) => c.id));
    const collegeBreakdown = colleges.map((c) => ({
      collegeId: c.id,
      collegeName: c.name,
      collegeCode: c.code,
      coursesCount: allCourses.filter((x) => x.collegeId === c.id).length,
      studentsCount: allStudents.filter((x) => x.collegeId === c.id).length,
      facultyCount: allFaculty.filter((x) => x.collegeId === c.id).length,
      volumesCount: allCopies.filter((x) => x.collegeId === c.id).length,
      pendingFeeDues: Math.round(
        allInstallments
          .filter((i) => i.collegeId === c.id)
          .reduce((s, i) => s + Math.max(0, Number(i.amountDue) + Number(i.lateFine) - Number(i.amountPaid)), 0)
      ),
      liquidity: Math.round(
        mappedAllBooks
          .filter((b) => !b.isTrustHq && b.collegeId === c.id)
          .reduce((s, b) => s + b.balance, 0)
      ),
    }));

    const scopedIds = isSingleCollege ? new Set([collegeId!]) : visibleCollegeIds;
    const scopedBooks = isSingleCollege
      ? mappedAllBooks.filter((b) => !b.isTrustHq && b.collegeId === collegeId)
      : mappedAllBooks.filter((b) => b.isTrustHq || visibleCollegeIds.has(b.collegeId));

    const kpis = {
      collegesCount: isSingleCollege ? 1 : colleges.length,
      coursesCount: allCourses.filter((x) => scopedIds.has(x.collegeId)).length,
      studentsCount: allStudents.filter((x) => scopedIds.has(x.collegeId)).length,
      facultyCount: allFaculty.filter((x) => x.collegeId && scopedIds.has(x.collegeId)).length,
      leadsCount,
      pendingApprovals: isSingleCollege ? pendingStudentRegs : pendingStudentRegs + pendingAgentRegs,
      volumesCount: allCopies.filter((x) => scopedIds.has(x.collegeId)).length,
      hostelCount,
      pendingLeavesCount,
      pendingFeeDues: Math.round(
        allInstallments
          .filter((i) => scopedIds.has(i.collegeId))
          .reduce((s, i) => s + Math.max(0, Number(i.amountDue) + Number(i.lateFine) - Number(i.amountPaid)), 0)
      ),
      totalLiquidity: Math.round(scopedBooks.reduce((s, b) => s + b.balance, 0)),
    };

    const selectedCollege = isSingleCollege ? colleges.find((c) => c.id === collegeId) ?? null : null;

    return NextResponse.json(
      {
        isSuperAdmin,
        role: ctx.role,
        effectiveModules: ctx.effectiveModules ?? [],
        selectedCollege,
        activeFy: getFinancialYearForDate(),
        financialYears: listFinancialYears(),
        colleges,
        collegeBreakdown,
        kpis,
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
        accountBooks: scopedBooks,
        routes: routes.map((r) => ({ id: r.id, label: r.routeName })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
