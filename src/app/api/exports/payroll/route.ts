import { NextRequest, NextResponse } from "next/server";
import { LeaveStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildExcelBuffer } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("payroll:manage");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "register").toLowerCase();
    const runId = sp.get("runId")?.trim() || null;
    const collegeId = sp.get("collegeId")?.trim() || null;

    if (type === "leave-balances") {
      const year = Number(sp.get("year")) || new Date().getFullYear();
      const [staff, types, approved] = await Promise.all([
        db.staffProfile.findMany({ where: { isActive: true, ...(collegeId ? { collegeId } : {}) }, orderBy: { fullName: "asc" }, include: { college: { select: { code: true } } } }),
        db.leaveType.findMany({ where: collegeId ? { collegeId } : {} }),
        db.leaveRequest.findMany({ where: { status: LeaveStatus.APPROVED, startDate: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) } } }),
      ]);
      const rows = staff.map((s) => {
        const row: Record<string, string | number> = { code: s.employeeCode, name: s.fullName, col: s.college?.code ?? "HQ", dept: s.department };
        types.filter((t) => t.collegeId === s.collegeId).forEach((t) => {
          const used = approved.filter((a) => a.staffId === s.id && a.leaveTypeId === t.id).reduce((sum, a) => sum + (a.isHalfDay ? 0.5 : a.totalDays), 0);
          row[`${t.code || t.name}_rem`] = Math.max(0, t.annualQuota - used);
        });
        return row;
      });
      const buf = await buildExcelBuffer(
        `Leave Balances ${year}`,
        [
          { header: "Emp Code", key: "code", width: 14 },
          { header: "Employee Name", key: "name", width: 26 },
          { header: "College", key: "col", width: 12 },
          { header: "Department", key: "dept", width: 18 },
          ...Array.from(new Set(types.map((t) => t.code || t.name))).map((c) => ({ header: `${c} Remaining`, key: `${c}_rem`, width: 14 })),
        ],
        rows
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="AMKA_Leave_Balances_${year}.xlsx"`, "Cache-Control": "private, no-store" },
      });
    }

    const slips = await db.payslip.findMany({
      where: runId ? { payrollRunId: runId } : collegeId ? { collegeId } : {},
      orderBy: [{ payrollRun: { year: "desc" } }, { payrollRun: { month: "desc" } }, { staff: { fullName: "asc" } }],
      include: { payrollRun: true, staff: { include: { salaryStructure: true } }, college: { select: { code: true } } },
    });

    if (type === "epf") {
      const buf = await buildExcelBuffer(
        "EPF ECR Report",
        [
          { header: "UAN", key: "uan", width: 16 },
          { header: "Member Name", key: "name", width: 26 },
          { header: "Period", key: "period", width: 12 },
          { header: "Gross Wages", key: "gross", width: 14 },
          { header: "EPF Wages", key: "epfWages", width: 14 },
          { header: "EE Share (12%)", key: "ee", width: 14 },
          { header: "ER EPS (8.33%)", key: "eps", width: 14 },
          { header: "ER EPF (3.67%)", key: "er", width: 14 },
        ],
        slips.filter((s) => Number(s.pfDeduction) > 0 || Number(s.employerPf) > 0).map((s) => {
          const erTotal = Number(s.employerPf);
          const eps = Math.round(erTotal * (8.33 / 12));
          return {
            uan: s.staff.salaryStructure?.uanNumber || "PENDING",
            name: s.staff.fullName,
            period: `${s.payrollRun.month}/${s.payrollRun.year}`,
            gross: Number(s.grossSalary),
            epfWages: Number(s.basicPay),
            ee: Number(s.pfDeduction),
            eps,
            er: Math.max(0, Math.round(erTotal - eps)),
          };
        })
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="AMKA_EPF_ECR_Report.xlsx"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "esi") {
      const buf = await buildExcelBuffer(
        "ESI Monthly Return",
        [
          { header: "ESI IP No.", key: "esi", width: 16 },
          { header: "Employee Name", key: "name", width: 26 },
          { header: "Period", key: "period", width: 12 },
          { header: "Days Paid", key: "days", width: 12 },
          { header: "Gross Wages", key: "gross", width: 14 },
          { header: "EE ESI (0.75%)", key: "ee", width: 14 },
          { header: "ER ESI (3.25%)", key: "er", width: 14 },
        ],
        slips.filter((s) => Number(s.esiDeduction) > 0 || Number(s.employerEsi) > 0).map((s) => ({
          esi: s.staff.salaryStructure?.esiNumber || "PENDING",
          name: s.staff.fullName,
          period: `${s.payrollRun.month}/${s.payrollRun.year}`,
          days: Number(s.payableDays),
          gross: Number(s.grossSalary),
          ee: Number(s.esiDeduction),
          er: Number(s.employerEsi),
        }))
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="AMKA_ESI_Monthly_Return.xlsx"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "pt-tds") {
      const buf = await buildExcelBuffer(
        "PT & TDS Summary",
        [
          { header: "Emp Code", key: "code", width: 14 },
          { header: "Employee Name", key: "name", width: 26 },
          { header: "PAN", key: "pan", width: 16 },
          { header: "Period", key: "period", width: 12 },
          { header: "Gross Salary", key: "gross", width: 14 },
          { header: "Karnataka PT", key: "pt", width: 14 },
          { header: "TDS Deducted", key: "tds", width: 14 },
        ],
        slips.map((s) => ({
          code: s.staff.employeeCode,
          name: s.staff.fullName,
          pan: s.staff.panNumber || "—",
          period: `${s.payrollRun.month}/${s.payrollRun.year}`,
          gross: Number(s.grossSalary),
          pt: Number(s.ptDeduction),
          tds: Number(s.tdsDeduction),
        }))
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="AMKA_PT_TDS_Summary.xlsx"`, "Cache-Control": "private, no-store" },
      });
    }

    // Default: Full Salary Register
    const buf = await buildExcelBuffer(
      "Salary Register",
      [
        { header: "College", key: "col", width: 12 },
        { header: "Period", key: "period", width: 11 },
        { header: "Emp Code", key: "code", width: 13 },
        { header: "Name", key: "name", width: 24 },
        { header: "Payable Days", key: "days", width: 12 },
        { header: "Basic", key: "basic", width: 12 },
        { header: "HRA", key: "hra", width: 11 },
        { header: "DA", key: "da", width: 10 },
        { header: "Conveyance", key: "conv", width: 12 },
        { header: "Special", key: "spec", width: 12 },
        { header: "Bonus", key: "bonus", width: 11 },
        { header: "Gross", key: "gross", width: 13 },
        { header: "LOP", key: "lop", width: 10 },
        { header: "EPF", key: "pf", width: 10 },
        { header: "ESI", key: "esi", width: 10 },
        { header: "PT", key: "pt", width: 9 },
        { header: "TDS", key: "tds", width: 10 },
        { header: "Adv EMI", key: "emi", width: 11 },
        { header: "Net Payable", key: "net", width: 14 },
        { header: "ER EPF", key: "erPf", width: 10 },
        { header: "ER ESI", key: "erEsi", width: 10 },
      ],
      slips.map((s) => ({
        col: s.college.code,
        period: `${s.payrollRun.month}/${s.payrollRun.year}`,
        code: s.staff.employeeCode,
        name: s.staff.fullName,
        days: Number(s.payableDays),
        basic: Number(s.basicPay),
        hra: Number(s.hra),
        da: Number(s.da),
        conv: Number(s.conveyance),
        spec: Number(s.specialAllowance),
        bonus: Number(s.bonus),
        gross: Number(s.grossSalary),
        lop: Number(s.leaveDeduction),
        pf: Number(s.pfDeduction),
        esi: Number(s.esiDeduction),
        pt: Number(s.ptDeduction),
        tds: Number(s.tdsDeduction),
        emi: Number(s.advanceEmi),
        net: Number(s.netSalary),
        erPf: Number(s.employerPf),
        erEsi: Number(s.employerEsi),
      }))
    );
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="AMKA_Salary_Register_2026.xlsx"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
