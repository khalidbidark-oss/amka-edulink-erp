import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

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
      orderBy: { issuedAt: "desc" },
      include: {
        payrollRun: { select: { month: true, year: true, status: true } },
        staff: { select: { employeeCode: true, fullName: true, department: true, designation: true } },
        college: { select: { code: true } },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}
