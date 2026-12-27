import { NextRequest, NextResponse } from "next/server";
import { AdvanceStatus, AttendanceStatus, LeaveStatus, PayrollStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { runPayrollSchema } from "@/lib/validators/phase6";
import { computeEnhancedPayroll } from "@/lib/finance-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const runs = await db.payrollRun.findMany({
      where,
      orderBy: [{ year: "desc" }, { month: "desc" }],
      include: {
        college: { select: { name: true, code: true } },
        payslips: { select: { netSalary: true, grossSalary: true } },
      },
    });
    return NextResponse.json(
      {
        data: runs.map((r) => ({
          id: r.id,
          collegeId: r.collegeId,
          collegeName: r.college.name,
          collegeCode: r.college.code,
          month: r.month,
          year: r.year,
          status: r.status,
          payoutDate: r.payoutDate ? r.payoutDate.toISOString().slice(0, 10) : null,
          batchUtr: r.batchUtr,
          payslipsCount: r.payslips.length,
          totalGross: Math.round(r.payslips.reduce((s, p) => s + Number(p.grossSalary), 0) * 100) / 100,
          totalNet: Math.round(r.payslips.reduce((s, p) => s + Number(p.netSalary), 0) * 100) / 100,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const body = await req.json();
    const parsed = runPayrollSchema.parse(body);
    let collegeId = parsed.collegeId?.trim() || "";
    if (!collegeId && isSuper) {
      const first = await db.college.findFirst({ where: { isActive: true }, select: { id: true } });
      collegeId = first?.id ?? "";
    } else {
      collegeId = resolveWriteCollegeId(ctx, collegeId || undefined);
    }

    const existingRun = await db.payrollRun.findUnique({
      where: { collegeId_month_year: { collegeId, month: parsed.month, year: parsed.year } },
    });
    if (
      existingRun &&
      (existingRun.status === PayrollStatus.APPROVED_LOCKED || existingRun.status === PayrollStatus.PAID) &&
      !isSuper
    ) {
      return NextResponse.json(
        { error: "This payroll run is Approved & Locked / Paid. Only Super Admin can unlock it." },
        { status: 403 }
      );
    }

    const monthStart = new Date(Date.UTC(parsed.year, parsed.month - 1, 1));
    const monthEnd = new Date(Date.UTC(parsed.year, parsed.month, 0));
    const daysInMonth = monthEnd.getUTCDate();
    const wd = parsed.workingDays || daysInMonth;

    const structures = await db.salaryStructure.findMany({
      where: { collegeId },
      include: { staff: true },
    });
    if (structures.length === 0) {
      return NextResponse.json(
        { error: "Configure at least one staff Salary Structure in Tab 2 before running payroll." },
        { status: 400 }
      );
    }

    const result = await db.$transaction(
      async (tx) => {
        const run = await tx.payrollRun.upsert({
          where: { collegeId_month_year: { collegeId, month: parsed.month, year: parsed.year } },
          update: { status: PayrollStatus.DRAFT },
          create: { collegeId, month: parsed.month, year: parsed.year, status: PayrollStatus.DRAFT },
        });

        const bonusMap: Record<string, number> =
          body.bonuses && typeof body.bonuses === "object" ? body.bonuses : {};

        let count = 0;
        for (const s of structures) {
          const [attRows, paidLeavesAgg, unpaidLeavesAgg, activeAdvances] = await Promise.all([
            tx.staffAttendance.findMany({
              where: { staffId: s.staffId, date: { gte: monthStart, lte: monthEnd } },
              select: { status: true },
            }),
            tx.leaveRequest.aggregate({
              where: {
                staffId: s.staffId,
                status: LeaveStatus.APPROVED,
                startDate: { lte: monthEnd },
                endDate: { gte: monthStart },
                leaveType: { isPaid: true },
              },
              _sum: { totalDays: true },
            }),
            tx.leaveRequest.aggregate({
              where: {
                staffId: s.staffId,
                status: LeaveStatus.APPROVED,
                startDate: { lte: monthEnd },
                endDate: { gte: monthStart },
                leaveType: { isPaid: false },
              },
              _sum: { totalDays: true },
            }),
            tx.staffAdvance.findMany({
              where: {
                staffId: s.staffId,
                status: AdvanceStatus.ACTIVE,
                OR: [
                  { startYear: { lt: parsed.year } },
                  { startYear: parsed.year, startMonth: { lte: parsed.month } },
                ],
              },
              select: { monthlyEmi: true, remainingBalance: true },
            }),
          ]);

          const presentDays = attRows.filter(
            (r) => r.status === AttendanceStatus.PRESENT || r.status === AttendanceStatus.LATE
          ).length;
          const halfDays = attRows.filter((r) => r.status === AttendanceStatus.HALF_DAY).length;
          const absentDays = attRows.filter((r) => r.status === AttendanceStatus.ABSENT).length;
          const paidLeaveDays = paidLeavesAgg._sum.totalDays ?? 0;
          const unpaidLeaveDays = Math.max(
            absentDays + halfDays * 0.5,
            unpaidLeavesAgg._sum.totalDays ?? 0
          );
          const lopDays = Math.ceil(unpaidLeaveDays);
          const payableDays = Math.max(0, wd - unpaidLeaveDays);

          const advanceEmi = activeAdvances.reduce(
            (sum, adv) => sum + Math.min(Number(adv.monthlyEmi), Number(adv.remainingBalance)),
            0
          );

          const calc = computeEnhancedPayroll({
            basicPay: Number(s.basicPay),
            hra: Number(s.hra),
            da: Number(s.da),
            conveyance: Number(s.conveyance),
            specialAllowance: Number(s.specialAllowance) + Number(s.allowances),
            bonus: Number(bonusMap[s.staffId] ?? 0),
            pfEnabled: s.pfEnabled,
            pfPercent: Number(s.pfPercent),
            esiEnabled: s.esiEnabled,
            esiPercent: Number(s.esiPercent),
            ptEnabled: s.ptEnabled,
            ptAmount: Number(s.ptAmount),
            tdsPercent: Number(s.tdsPercent),
            workingDays: wd,
            lopDays: unpaidLeaveDays,
            advanceEmi,
          });

          await tx.payslip.upsert({
            where: { payrollRunId_staffId: { payrollRunId: run.id, staffId: s.staffId } },
            update: {
              workingDays: wd,
              presentDays,
              paidLeaveDays,
              halfDays,
              unpaidLeaveDays: lopDays,
              payableDays,
              basicPay: s.basicPay,
              hra: s.hra,
              da: s.da,
              conveyance: s.conveyance,
              specialAllowance: Number(s.specialAllowance) + Number(s.allowances),
              bonus: Number(bonusMap[s.staffId] ?? 0),
              grossSalary: calc.grossSalary,
              leaveDeduction: calc.leaveDeduction,
              pfDeduction: calc.pfDeduction,
              esiDeduction: calc.esiDeduction,
              ptDeduction: calc.ptDeduction,
              tdsDeduction: calc.tdsDeduction,
              advanceEmi: calc.advanceEmi,
              employerPf: calc.employerPf,
              employerEsi: calc.employerEsi,
              netSalary: calc.netSalary,
            },
            create: {
              collegeId,
              payrollRunId: run.id,
              staffId: s.staffId,
              workingDays: wd,
              presentDays,
              paidLeaveDays,
              halfDays,
              unpaidLeaveDays: lopDays,
              payableDays,
              basicPay: s.basicPay,
              hra: s.hra,
              da: s.da,
              conveyance: s.conveyance,
              specialAllowance: Number(s.specialAllowance) + Number(s.allowances),
              bonus: Number(bonusMap[s.staffId] ?? 0),
              grossSalary: calc.grossSalary,
              leaveDeduction: calc.leaveDeduction,
              pfDeduction: calc.pfDeduction,
              esiDeduction: calc.esiDeduction,
              ptDeduction: calc.ptDeduction,
              tdsDeduction: calc.tdsDeduction,
              advanceEmi: calc.advanceEmi,
              employerPf: calc.employerPf,
              employerEsi: calc.employerEsi,
              netSalary: calc.netSalary,
            },
          });
          count += 1;
        }
        return { run, count };
      },
      { maxWait: 10000, timeout: 30000 }
    );

    await writeAuditLog({
      ctx,
      collegeId,
      module: "PAYROLL",
      action: "GENERATE_DRAFT_PAYROLL",
      entityType: "PayrollRun",
      entityId: result.run.id,
      newValue: { month: parsed.month, year: parsed.year, payslipsGenerated: result.count },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        ...result,
        message: `Generated Draft Payroll for ${parsed.month}/${parsed.year} (${result.count} payslip(s)).`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
