import { NextRequest, NextResponse } from "next/server";
import { PayrollStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const patchPayslipSchema = z.object({
  bonus: z.coerce.number().min(0).max(500000).optional(),
  tdsDeduction: z.coerce.number().min(0).max(500000).optional(),
  leaveDeduction: z.coerce.number().min(0).max(500000).optional(),
  remarks: z.string().trim().max(240).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const slip = await db.payslip.findUnique({
      where: { id },
      include: { payrollRun: true, staff: { select: { fullName: true } } },
    });
    if (!slip) return NextResponse.json({ error: "Payslip not found." }, { status: 404 });
    if (slip.payrollRun.status !== PayrollStatus.DRAFT && !isSuper) {
      return NextResponse.json(
        { error: "Only DRAFT payslips can be edited. Unlock the run first (Super Admin)." },
        { status: 403 }
      );
    }

    const parsed = patchPayslipSchema.parse(await req.json());
    const r2 = (n: number) => Math.round(n * 100) / 100;

    const bonus = parsed.bonus !== undefined ? parsed.bonus : Number(slip.bonus);
    const tds = parsed.tdsDeduction !== undefined ? parsed.tdsDeduction : Number(slip.tdsDeduction);
    const lop = parsed.leaveDeduction !== undefined ? parsed.leaveDeduction : Number(slip.leaveDeduction);

    const fixedGross =
      Number(slip.basicPay) +
      Number(slip.hra) +
      Number(slip.da) +
      Number(slip.conveyance) +
      Number(slip.specialAllowance);
    const grossSalary = r2(fixedGross + bonus);
    const totalDed = r2(
      lop +
        Number(slip.pfDeduction) +
        Number(slip.esiDeduction) +
        Number(slip.ptDeduction) +
        tds +
        Number(slip.advanceEmi)
    );
    const netSalary = Math.max(0, r2(grossSalary - totalDed));

    const updated = await db.payslip.update({
      where: { id },
      data: {
        bonus,
        grossSalary,
        leaveDeduction: lop,
        tdsDeduction: tds,
        netSalary,
        ...(parsed.remarks !== undefined ? { remarks: parsed.remarks || null } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: slip.collegeId,
      module: "PAYROLL",
      action: "ADJUST_PAYSLIP",
      entityType: "Payslip",
      entityId: id,
      newValue: { staff: slip.staff.fullName, bonus, tds, lop, netSalary },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: `Updated payslip for ${slip.staff.fullName}.` });
  } catch (err) {
    return handleApiError(err);
  }
}
