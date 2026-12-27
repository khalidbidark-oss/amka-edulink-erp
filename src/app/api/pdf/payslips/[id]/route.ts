import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generatePayslipPdf } from "@/lib/pdf/payslip";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getPublicSiteSettings } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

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
        staff: { include: { salaryStructure: true } },
      },
    });
    if (!slip) return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
    assertCollegeAccess(ctx, slip.collegeId);

    const isPriv =
      String(ctx.role).toUpperCase() === "SUPER_ADMIN" ||
      ctx.role === "COLLEGE_ADMIN" ||
      ctx.role === "ACCOUNTANT";
    if (!isPriv && slip.staff.userId !== ctx.userId) {
      throw new TenantAccessError("Forbidden: you can only view your own payslips", 403);
    }

    const [site, logoSetting] = await Promise.all([
      getPublicSiteSettings(),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
    ]);
    const logoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting ? { driver: logoSetting.driver || "blob", storageKey: logoSetting.value, mimeType: logoSetting.mimeType || "image/png" } : null
    );

    const monthYear = `${MONTHS[(slip.payrollRun.month - 1) % 12]} ${slip.payrollRun.year}`;
    const pdf = await generatePayslipPdf({
      brandName: site.brandName,
      collegeName: slip.college.name,
      collegeCode: slip.college.code,
      monthYear,
      runStatus: slip.payrollRun.status,
      employeeName: slip.staff.fullName,
      employeeCode: slip.staff.employeeCode,
      department: slip.staff.department,
      designation: slip.staff.designation,
      bankName: slip.staff.bankName,
      bankAccountNo: slip.staff.bankAccountNo,
      bankIfsc: slip.staff.bankIfsc,
      panNumber: slip.staff.panNumber,
      uanNumber: slip.staff.salaryStructure?.uanNumber,
      esiNumber: slip.staff.salaryStructure?.esiNumber,
      workingDays: slip.workingDays,
      presentDays: Number(slip.presentDays),
      paidLeaveDays: Number(slip.paidLeaveDays),
      halfDays: slip.halfDays,
      payableDays: Number(slip.payableDays),
      unpaidLeaveDays: slip.unpaidLeaveDays,
      basicPay: Number(slip.basicPay),
      hra: Number(slip.hra),
      da: Number(slip.da),
      conveyance: Number(slip.conveyance),
      specialAllowance: Number(slip.specialAllowance),
      bonus: Number(slip.bonus),
      grossSalary: Number(slip.grossSalary),
      leaveDeduction: Number(slip.leaveDeduction),
      pfDeduction: Number(slip.pfDeduction),
      esiDeduction: Number(slip.esiDeduction),
      ptDeduction: Number(slip.ptDeduction),
      tdsDeduction: Number(slip.tdsDeduction),
      advanceEmi: Number(slip.advanceEmi),
      employerPf: Number(slip.employerPf),
      employerEsi: Number(slip.employerEsi),
      netSalary: Number(slip.netSalary),
      remarks: slip.remarks,
      logoBuffer,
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
