import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { lateFineSchema } from "@/lib/validators/phase3";
import { InstallmentStatus } from "@prisma/client";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    const { id } = await context.params;
    const inst = await db.feeInstallment.findUnique({ where: { id } });
    if (!inst) return NextResponse.json({ error: "Installment not found" }, { status: 404 });
    assertCollegeAccess(ctx, inst.collegeId);

    const body = await req.json();
    const parsed = lateFineSchema.parse(body);

    const totalRequired = Number(inst.amountDue) + parsed.lateFine;
    const paid = Number(inst.amountPaid);
    const nextStatus =
      paid >= totalRequired - 0.01
        ? InstallmentStatus.PAID
        : paid > 0
          ? InstallmentStatus.PARTIAL
          : InstallmentStatus.OVERDUE;

    const updated = await db.feeInstallment.update({
      where: { id },
      data: { lateFine: parsed.lateFine, status: nextStatus },
    });

    await writeAuditLog({
      ctx,
      collegeId: inst.collegeId,
      module: "FEES",
      action: "UPDATE_LATE_FINE",
      entityType: "FeeInstallment",
      entityId: id,
      oldValue: { lateFine: Number(inst.lateFine), status: inst.status },
      newValue: { lateFine: parsed.lateFine, status: nextStatus, reason: parsed.reason },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
