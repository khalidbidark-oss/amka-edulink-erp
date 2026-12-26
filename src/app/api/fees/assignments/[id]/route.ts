import { NextRequest, NextResponse } from "next/server";
import { InstallmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { parseFlexibleDate, updateAssignmentSchema } from "@/lib/validators/phase3";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can edit assigned fees." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.studentFeeAssignment.findUnique({
      where: { id },
      include: { installments: { orderBy: { installmentNo: "asc" } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Fee assignment not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateAssignmentSchema.parse(body);

    const nextGross = parsed.grossAmount ?? Number(existing.grossAmount);
    const nextDiscount = parsed.discountAmount ?? Number(existing.discountAmount);
    if (nextDiscount > nextGross) {
      return NextResponse.json(
        { error: "Discount cannot exceed gross amount." },
        { status: 400 }
      );
    }
    const nextNet = Math.max(0, Math.round((nextGross - nextDiscount) * 100) / 100);
    const totalPaid = existing.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
    const totalFine = existing.installments.reduce((s, i) => s + Number(i.lateFine), 0);

    if (nextNet + totalFine + 0.01 < totalPaid) {
      return NextResponse.json(
        {
          error: `Net fee (₹${nextNet.toFixed(2)}) cannot be less than already-paid amount (₹${totalPaid.toFixed(2)}). Void excess payment first.`,
        },
        { status: 400 }
      );
    }

    const nextDue = parsed.dueDate ? parseFlexibleDate(parsed.dueDate) : undefined;

    await db.$transaction(
      async (tx) => {
        await tx.studentFeeAssignment.update({
          where: { id },
          data: {
            ...(parsed.title !== undefined ? { title: parsed.title } : {}),
            grossAmount: nextGross,
            discountAmount: nextDiscount,
            ...(parsed.discountReason !== undefined
              ? { discountReason: parsed.discountReason || null }
              : {}),
            netAmount: nextNet,
          },
        });

        // For flexible single-installment fees, update amountDue & status directly
        if (existing.installments.length === 1) {
          const inst = existing.installments[0];
          const paid = Number(inst.amountPaid);
          const fine = Number(inst.lateFine);
          const newStatus =
            paid >= nextNet + fine - 0.01
              ? InstallmentStatus.PAID
              : paid > 0.009
                ? InstallmentStatus.PARTIAL
                : InstallmentStatus.PENDING;
          await tx.feeInstallment.update({
            where: { id: inst.id },
            data: {
              amountDue: nextNet,
              status: newStatus,
              ...(nextDue ? { dueDate: nextDue } : {}),
            },
          });
        } else if (nextDue && existing.installments[0]) {
          await tx.feeInstallment.update({
            where: { id: existing.installments[0].id },
            data: { dueDate: nextDue },
          });
        }
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEES",
      action: "EDIT_ASSIGNED_FEE",
      entityType: "StudentFeeAssignment",
      entityId: id,
      oldValue: {
        title: existing.title,
        grossAmount: Number(existing.grossAmount),
        discountAmount: Number(existing.discountAmount),
        netAmount: Number(existing.netAmount),
      },
      newValue: {
        title: parsed.title ?? existing.title,
        grossAmount: nextGross,
        discountAmount: nextDiscount,
        netAmount: nextNet,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete unpaid fee rows." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.studentFeeAssignment.findUnique({
      where: { id },
      include: {
        installments: {
          include: {
            allocations: {
              include: { payment: { select: { status: true } } },
            },
          },
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Fee assignment not found." }, { status: 404 });
    }

    const totalPaid = existing.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
    const hasCapturedPayment = existing.installments.some((i) =>
      i.allocations.some((a) => a.payment.status === "CAPTURED")
    );

    if (totalPaid > 0.009 || hasCapturedPayment) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.title}" because payments (₹${totalPaid.toFixed(2)}) have already been recorded. Void/reverse those payments first.`,
        },
        { status: 409 }
      );
    }

    await db.studentFeeAssignment.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEES",
      action: "DELETE_UNPAID_FEE",
      entityType: "StudentFeeAssignment",
      entityId: id,
      oldValue: {
        title: existing.title,
        netAmount: Number(existing.netAmount),
        studentId: existing.studentId,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
