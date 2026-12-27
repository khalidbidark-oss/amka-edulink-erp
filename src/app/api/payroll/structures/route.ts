import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, buildCollegeWhere } from "@/lib/tenant";
import { salaryStructureSchema } from "@/lib/validators/phase6";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.salaryStructure.findMany({
      where: {
        ...where,
        ...(ctx.role !== "SUPER_ADMIN" && ctx.role !== "COLLEGE_ADMIN" && ctx.role !== "ACCOUNTANT"
          ? { staff: { userId: ctx.userId } }
          : {}),
      },
      include: { staff: { select: { id: true, employeeCode: true, fullName: true, department: true } } },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const body = await req.json();
    const parsed = salaryStructureSchema.parse(body);

    const staff = await db.staffProfile.findUnique({ where: { id: parsed.staffId } });
    if (!staff) return NextResponse.json({ error: "Staff profile not found" }, { status: 404 });
    if (staff.collegeId) assertCollegeAccess(ctx, staff.collegeId);
    const resolvedColId =
      staff.collegeId ??
      ctx.collegeId ??
      (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
    if (!resolvedColId) return NextResponse.json({ error: "No active college found." }, { status: 400 });

    const upserted = await db.salaryStructure.upsert({
      where: { staffId: staff.id },
      update: {
        basicPay: parsed.basicPay,
        hra: parsed.hra,
        allowances: parsed.allowances,
        pfEnabled: parsed.pfEnabled,
        pfPercent: parsed.pfPercent,
        esiEnabled: parsed.esiEnabled,
        esiPercent: parsed.esiPercent,
        tdsPercent: parsed.tdsPercent,
      },
      create: {
        collegeId: resolvedColId,
        staffId: staff.id,
        basicPay: parsed.basicPay,
        hra: parsed.hra,
        allowances: parsed.allowances,
        pfEnabled: parsed.pfEnabled,
        pfPercent: parsed.pfPercent,
        esiEnabled: parsed.esiEnabled,
        esiPercent: parsed.esiPercent,
        tdsPercent: parsed.tdsPercent,
      },
    });
    return NextResponse.json({ data: upserted }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
