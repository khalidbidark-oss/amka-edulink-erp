import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { resolveWriteCollegeId } from "@/lib/tenant";
import { computePayrollBreakdown, runPayrollSchema } from "@/lib/validators/phase6";
import { AttendanceStatus, LeaveStatus, PayrollStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const body = await req.json();
    const parsed = runPayrollSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const monthStart = new Date(Date.UTC(parsed.year, parsed.month - 1, 1));
    const monthEnd = new Date(Date.UTC(parsed.year, parsed.month, 0));

    const structures = await db.salaryStructure.findMany({
      where: { collegeId },
      include: { staff: true },
    });

    if (structures.length === 0) {
      return NextResponse.json(
        { error: "Configure at least one staff salary structure before running payroll." },
        { status: 400 }
      );
    }

    const result = await db.$transaction(async (tx) => {
      const run = await tx.payrollRun.upsert({
        where: { collegeId_month_year: { collegeId, month: parsed.month, year: parsed.year } },
        update: { status: PayrollStatus.FINALIZED },
        create: { collegeId, month: parsed.month, year: parsed.year, status: PayrollStatus.FINALIZED },
      });

      const payslips = [];
      for (const s of structures) {
        // Count attendance-linked ABSENT days + approved unpaid leave days
        const absentDays = await tx.staffAttendance.count({
          where: {
            staffId: s.staffId,
            date: { gte: monthStart, lte: monthEnd },
            status: AttendanceStatus.ABSENT,
          },
        });
        const unpaidLeaves = await tx.leaveRequest.aggregate({
          where: {
            staffId: s.staffId,
            status: LeaveStatus.APPROVED,
            startDate: { lte: monthEnd },
            endDate: { gte: monthStart },
            leaveType: { isPaid: false },
          },
          _sum: { totalDays: true },
        });
        const unpaidLeaveDays = Math.max(absentDays, unpaidLeaves._sum.totalDays ?? 0);

        const calc = computePayrollBreakdown({
          basicPay: Number(s.basicPay),
          hra: Number(s.hra),
          allowances: Number(s.allowances),
          pfEnabled: s.pfEnabled,
          pfPercent: Number(s.pfPercent),
          esiEnabled: s.esiEnabled,
          esiPercent: Number(s.esiPercent),
          tdsPercent: Number(s.tdsPercent),
          workingDays: parsed.workingDays,
          unpaidLeaveDays,
        });

        const slip = await tx.payslip.upsert({
          where: { payrollRunId_staffId: { payrollRunId: run.id, staffId: s.staffId } },
          update: { workingDays: parsed.workingDays, unpaidLeaveDays, ...calc },
          create: {
            collegeId,
            payrollRunId: run.id,
            staffId: s.staffId,
            workingDays: parsed.workingDays,
            unpaidLeaveDays,
            ...calc,
          },
        });
        payslips.push(slip);
      }
      return { run, count: payslips.length };
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "PAYROLL",
      action: "RUN_MONTHLY_PAYROLL",
      entityType: "PayrollRun",
      entityId: result.run.id,
      newValue: { month: parsed.month, year: parsed.year, payslipsGenerated: result.count },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
