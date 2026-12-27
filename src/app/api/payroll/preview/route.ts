import { NextRequest, NextResponse } from "next/server";
import { AdvanceStatus, AttendanceStatus, LeaveStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { computeEnhancedPayroll } from "@/lib/finance-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("payroll:manage");
    const sp = req.nextUrl.searchParams;
    const collegeId = sp.get("collegeId")?.trim() || "";
    const month = Math.min(12, Math.max(1, Number(sp.get("month")) || new Date().getMonth() + 1));
    const year = Math.min(2050, Math.max(2020, Number(sp.get("year")) || new Date().getFullYear()));
    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month, 0));
    const wd = Math.min(31, Math.max(1, Number(sp.get("workingDays")) || monthEnd.getUTCDate()));

    const targetCollegeId =
      collegeId ||
      (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id ||
      "";
    if (!targetCollegeId) return NextResponse.json({ data: [] });

    const structures = await db.salaryStructure.findMany({
      where: { collegeId: targetCollegeId },
      include: { staff: { select: { id: true, fullName: true, employeeCode: true, designation: true } } },
      orderBy: { staff: { fullName: "asc" } },
    });

    const rows = await Promise.all(
      structures.map(async (s) => {
        const [attRows, paidAgg, unpaidAgg, advs] = await Promise.all([
          db.staffAttendance.findMany({
            where: { staffId: s.staffId, date: { gte: monthStart, lte: monthEnd } },
            select: { status: true },
          }),
          db.leaveRequest.aggregate({
            where: {
              staffId: s.staffId,
              status: LeaveStatus.APPROVED,
              startDate: { lte: monthEnd },
              endDate: { gte: monthStart },
              leaveType: { isPaid: true },
            },
            _sum: { totalDays: true },
          }),
          db.leaveRequest.aggregate({
            where: {
              staffId: s.staffId,
              status: LeaveStatus.APPROVED,
              startDate: { lte: monthEnd },
              endDate: { gte: monthStart },
              leaveType: { isPaid: false },
            },
            _sum: { totalDays: true },
          }),
          db.staffAdvance.findMany({
            where: {
              staffId: s.staffId,
              status: AdvanceStatus.ACTIVE,
              OR: [{ startYear: { lt: year } }, { startYear: year, startMonth: { lte: month } }],
            },
            select: { monthlyEmi: true, remainingBalance: true },
          }),
        ]);
        const presentDays = attRows.filter((r) => r.status === AttendanceStatus.PRESENT || r.status === AttendanceStatus.LATE).length;
        const halfDays = attRows.filter((r) => r.status === AttendanceStatus.HALF_DAY).length;
        const absentDays = attRows.filter((r) => r.status === AttendanceStatus.ABSENT).length;
        const paidLeaveDays = paidAgg._sum.totalDays ?? 0;
        const lopDays = Math.max(absentDays + halfDays * 0.5, unpaidAgg._sum.totalDays ?? 0);
        const advanceEmi = advs.reduce((sum, a) => sum + Math.min(Number(a.monthlyEmi), Number(a.remainingBalance)), 0);

        const calc = computeEnhancedPayroll({
          basicPay: Number(s.basicPay),
          hra: Number(s.hra),
          da: Number(s.da),
          conveyance: Number(s.conveyance),
          specialAllowance: Number(s.specialAllowance) + Number(s.allowances),
          pfEnabled: s.pfEnabled,
          pfPercent: Number(s.pfPercent),
          esiEnabled: s.esiEnabled,
          esiPercent: Number(s.esiPercent),
          ptEnabled: s.ptEnabled,
          ptAmount: Number(s.ptAmount),
          tdsPercent: Number(s.tdsPercent),
          workingDays: wd,
          lopDays,
          advanceEmi,
        });
        return {
          staffId: s.staffId,
          fullName: s.staff.fullName,
          employeeCode: s.staff.employeeCode,
          designation: s.staff.designation,
          presentDays,
          halfDays,
          paidLeaveDays,
          absentDays,
          lopDays: Math.ceil(lopDays),
          advanceEmi,
          estGross: calc.grossSalary,
          estNet: calc.netSalary,
        };
      })
    );

    return NextResponse.json({ month, year, workingDays: wd, data: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
