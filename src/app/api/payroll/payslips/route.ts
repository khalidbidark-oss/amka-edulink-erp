import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const isAdminOrAcct =
      ctx.role === "SUPER_ADMIN" ||
      ctx.role === "COLLEGE_ADMIN" ||
      ctx.role === "ACCOUNTANT";

    const data = await db.payslip.findMany({
      where: {
        ...where,
        ...(!isAdminOrAcct ? { staff: { userId: ctx.userId } } : {}),
      },
      orderBy: [{ payrollRun: { year: "desc" } }, { payrollRun: { month: "desc" } }, { issuedAt: "desc" }],
      include: {
        payrollRun: { select: { id: true, month: true, year: true, status: true, payoutDate: true } },
        staff: { select: { employeeCode: true, fullName: true, department: true, designation: true, phone: true } },
        college: { select: { name: true, code: true } },
      },
    });
    return NextResponse.json(
      {
        data: data.map((p) => ({
          ...p,
          presentDays: String(p.presentDays),
          paidLeaveDays: String(p.paidLeaveDays),
          payableDays: String(p.payableDays),
          basicPay: String(p.basicPay),
          hra: String(p.hra),
          da: String(p.da),
          conveyance: String(p.conveyance),
          specialAllowance: String(p.specialAllowance),
          bonus: String(p.bonus),
          grossSalary: String(p.grossSalary),
          leaveDeduction: String(p.leaveDeduction),
          pfDeduction: String(p.pfDeduction),
          esiDeduction: String(p.esiDeduction),
          ptDeduction: String(p.ptDeduction),
          tdsDeduction: String(p.tdsDeduction),
          advanceEmi: String(p.advanceEmi),
          employerPf: String(p.employerPf),
          employerEsi: String(p.employerEsi),
          netSalary: String(p.netSalary),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
