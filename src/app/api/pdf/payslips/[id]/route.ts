import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generatePayslipPdf } from "@/lib/pdf/payslip";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("payroll:read");
    const { id } = await context.params;
    const slip = await db.payslip.findUnique({
      where: { id },
      include: {
        college: { select: { name: true, code: true } },
        payrollRun: true,
        staff: true,
      },
    });
    if (!slip) return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
    assertCollegeAccess(ctx, slip.collegeId);

    const isPriv =
      ctx.role === "SUPER_ADMIN" ||
      ctx.role === "COLLEGE_ADMIN" ||
      ctx.role === "ACCOUNTANT";
    if (!isPriv && slip.staff.userId !== ctx.userId) {
      throw new TenantAccessError("Forbidden: you can only view your own payslips", 403);
    }

    const monthYear = `${MONTHS[(slip.payrollRun.month - 1) % 12]} ${slip.payrollRun.year}`;
    const pdf = await generatePayslipPdf({
      collegeName: slip.college.name,
      collegeCode: slip.college.code,
      monthYear,
      employeeName: slip.staff.fullName,
      employeeCode: slip.staff.employeeCode,
      department: slip.staff.department,
      designation: slip.staff.designation,
      workingDays: slip.workingDays,
      unpaidLeaveDays: slip.unpaidLeaveDays,
      grossSalary: Number(slip.grossSalary),
      leaveDeduction: Number(slip.leaveDeduction),
      pfDeduction: Number(slip.pfDeduction),
      esiDeduction: Number(slip.esiDeduction),
      tdsDeduction: Number(slip.tdsDeduction),
      netSalary: Number(slip.netSalary),
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="payslip-${slip.staff.employeeCode}-${slip.payrollRun.month}-${slip.payrollRun.year}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
