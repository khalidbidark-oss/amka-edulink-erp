import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const enhancedStructSchema = z.object({
  staffId: z.string().min(1),
  basicPay: z.coerce.number().positive(),
  hra: z.coerce.number().min(0).default(0),
  da: z.coerce.number().min(0).default(0),
  conveyance: z.coerce.number().min(0).default(0),
  specialAllowance: z.coerce.number().min(0).default(0),
  allowances: z.coerce.number().min(0).default(0),
  pfEnabled: z.boolean().default(true),
  pfPercent: z.coerce.number().min(0).max(25).default(12),
  esiEnabled: z.boolean().default(false),
  esiPercent: z.coerce.number().min(0).max(10).default(0.75),
  ptEnabled: z.boolean().default(false),
  ptAmount: z.coerce.number().min(0).max(2500).default(200),
  tdsPercent: z.coerce.number().min(0).max(40).default(0),
  taxRegime: z.enum(["NEW", "OLD"]).default("NEW"),
  uanNumber: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  esiNumber: z.string().trim().max(40).optional().nullable().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const staff = await db.staffProfile.findMany({
      where: {
        isActive: true,
        ...(ctx.role !== "SUPER_ADMIN" && ctx.collegeId
          ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
          : where.collegeId
            ? { collegeId: where.collegeId }
            : {}),
      },
      orderBy: { fullName: "asc" },
      include: {
        college: { select: { name: true, code: true } },
        salaryStructure: true,
      },
    });
    return NextResponse.json(
      {
        data: staff.map((s) => ({
          staffId: s.id,
          employeeCode: s.employeeCode,
          fullName: s.fullName,
          department: s.department,
          designation: s.designation,
          facultyCategory: s.facultyCategory,
          bankName: s.bankName,
          bankAccountNo: s.bankAccountNo,
          bankIfsc: s.bankIfsc,
          panNumber: s.panNumber,
          collegeName: s.college?.name ?? "AMKA EduLink HQ",
          collegeCode: s.college?.code ?? "HQ",
          structure: s.salaryStructure
            ? {
                ...s.salaryStructure,
                basicPay: Number(s.salaryStructure.basicPay),
                hra: Number(s.salaryStructure.hra),
                da: Number(s.salaryStructure.da),
                conveyance: Number(s.salaryStructure.conveyance),
                specialAllowance: Number(s.salaryStructure.specialAllowance),
                allowances: Number(s.salaryStructure.allowances),
                pfPercent: Number(s.salaryStructure.pfPercent),
                esiPercent: Number(s.salaryStructure.esiPercent),
                ptAmount: Number(s.salaryStructure.ptAmount),
                tdsPercent: Number(s.salaryStructure.tdsPercent),
              }
            : null,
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
    const parsed = enhancedStructSchema.parse(await req.json());
    const staff = await db.staffProfile.findUnique({ where: { id: parsed.staffId } });
    if (!staff) return NextResponse.json({ error: "Staff member not found." }, { status: 404 });

    const collegeId =
      staff.collegeId ||
      (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
    if (!collegeId) return NextResponse.json({ error: "No active college found." }, { status: 400 });

    const saved = await db.salaryStructure.upsert({
      where: { staffId: staff.id },
      update: {
        basicPay: parsed.basicPay,
        hra: parsed.hra,
        da: parsed.da,
        conveyance: parsed.conveyance,
        specialAllowance: parsed.specialAllowance,
        allowances: parsed.allowances,
        pfEnabled: parsed.pfEnabled,
        pfPercent: parsed.pfPercent,
        esiEnabled: parsed.esiEnabled,
        esiPercent: parsed.esiPercent,
        ptEnabled: parsed.ptEnabled,
        ptAmount: parsed.ptAmount,
        tdsPercent: parsed.tdsPercent,
        taxRegime: parsed.taxRegime,
        uanNumber: parsed.uanNumber || null,
        esiNumber: parsed.esiNumber || null,
      },
      create: {
        collegeId,
        staffId: staff.id,
        basicPay: parsed.basicPay,
        hra: parsed.hra,
        da: parsed.da,
        conveyance: parsed.conveyance,
        specialAllowance: parsed.specialAllowance,
        allowances: parsed.allowances,
        pfEnabled: parsed.pfEnabled,
        pfPercent: parsed.pfPercent,
        esiEnabled: parsed.esiEnabled,
        esiPercent: parsed.esiPercent,
        ptEnabled: parsed.ptEnabled,
        ptAmount: parsed.ptAmount,
        tdsPercent: parsed.tdsPercent,
        taxRegime: parsed.taxRegime,
        uanNumber: parsed.uanNumber || null,
        esiNumber: parsed.esiNumber || null,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "PAYROLL",
      action: "UPSERT_SALARY_STRUCTURE",
      entityType: "SalaryStructure",
      entityId: saved.id,
      newValue: { staffName: staff.fullName, basicPay: parsed.basicPay, pfEnabled: parsed.pfEnabled, ptEnabled: parsed.ptEnabled },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, data: saved, message: `Salary structure saved for ${staff.fullName}.` });
  } catch (err) {
    return handleApiError(err);
  }
}
