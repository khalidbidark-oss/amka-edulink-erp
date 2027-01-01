import { NextRequest, NextResponse } from "next/server";
import { InstallmentStatus, LedgerDirection, PaymentStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureAccountBook, TX_OPTIONS } from "@/lib/fees-ledger";
import {
  deletePaymentSchema,
  parseFlexibleDate,
  updatePaymentSchema,
} from "@/lib/validators/phase3";

export const dynamic = "force-dynamic";

function isStrictSuperAdmin(role: string | null | undefined): boolean {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeInstallmentStatus(amountPaid: number, totalDue: number): InstallmentStatus {
  if (amountPaid <= 0.009) return InstallmentStatus.PENDING;
  if (amountPaid >= totalDue - 0.01) return InstallmentStatus.PAID;
  return InstallmentStatus.PARTIAL;
}

function formatInrPlain(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amount)}`;
}

/**
 * GET /api/fees/payments/[paymentId]
 * SUPER_ADMIN only — fetches full fresh payment details + per-head maxAllowed limits
 * for the Edit / Delete Paid Fee Entry modals.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (!isStrictSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can inspect payment correction details." },
        { status: 403 }
      );
    }

    const { paymentId } = await context.params;
    const payment = await db.payment.findUnique({
      where: { id: paymentId },
      include: {
        college: { select: { id: true, code: true, name: true } },
        student: {
          select: {
            id: true,
            fullName: true,
            enrollmentNo: true,
            course: { select: { code: true, name: true } },
          },
        },
        receipt: { select: { id: true, receiptNo: true, issuedAt: true } },
        allocations: {
          orderBy: { id: "asc" },
          include: {
            installment: {
              include: {
                assignment: { select: { id: true, title: true, netAmount: true } },
              },
            },
          },
        },
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
    }

    const allocations = payment.allocations.map((al) => {
      const totalDue = roundMoney(Number(al.installment.amountDue) + Number(al.installment.lateFine));
      const currentPaid = Number(al.installment.amountPaid);
      const oldAmount = Number(al.amount);
      const otherPaid = Math.max(0, roundMoney(currentPaid - oldAmount));
      const maxAllowed = Math.max(0, roundMoney(totalDue - otherPaid));
      return {
        allocationId: al.id,
        installmentId: al.installmentId,
        assignmentId: al.installment.assignment.id,
        assignmentTitle: al.installment.assignment.title,
        installmentLabel: al.installment.label,
        amount: oldAmount,
        totalDue,
        otherPaid,
        maxAllowed,
      };
    });

    return NextResponse.json(
      {
        data: {
          id: payment.id,
          receiptId: payment.receipt?.id ?? null,
          receiptNo: payment.receipt?.receiptNo ?? null,
          status: payment.status,
          amount: Number(payment.amount),
          method: payment.method,
          paidAt: (payment.paidAt ?? payment.createdAt).toISOString().slice(0, 10),
          referenceNo: payment.referenceNo ?? "",
          notes: payment.notes ?? "",
          receivedByName: payment.receivedByName ?? "Accounts Desk",
          student: payment.student,
          college: payment.college,
          allocations,
          totalMaxAllowed: roundMoney(allocations.reduce((s, a) => s + a.maxAllowed, 0)),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * PATCH /api/fees/payments/[paymentId]
 * SUPER_ADMIN only — atomically edits a recorded paid fee entry, recalculates
 * parent installment/fee balances & status, syncs linked Accounts & Ledgers row,
 * and writes an Audit Log entry with old/new values + correctionReason.
 */
export async function PATCH(
  _req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    await requirePermission("fees:manage");
    const { paymentId } = await context.params;
    return NextResponse.json(
      {
        error:
          "Posted fee payments are immutable and cannot be edited silently. Use Reversal Voucher (POST /api/fees/payments/[paymentId]/reverse) instead.",
        reverseUrl: `/api/fees/payments/${paymentId}/reverse`,
      },
      { status: 400 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  return PATCH(req, context);
}

async function _legacyPatchUnused(
  req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (!isStrictSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can edit recorded payment entries." },
        { status: 403 }
      );
    }

    const { paymentId } = await context.params;
    const body = await req.json();
    const parsed = updatePaymentSchema.parse(body);
    const paidAt = parseFlexibleDate(parsed.paidAt);
    const requestedTotal = roundMoney(parsed.amount);
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          college: { select: { id: true, code: true, name: true } },
          student: { select: { id: true, fullName: true, enrollmentNo: true } },
          receipt: { select: { id: true, receiptNo: true } },
          allocations: {
            orderBy: { id: "asc" },
            include: {
              installment: {
                include: {
                  assignment: { select: { id: true, title: true } },
                },
              },
            },
          },
        },
      });

      if (!existing) {
        return { error: "Payment record not found.", status: 404 as const };
      }
      if (existing.status !== PaymentStatus.CAPTURED) {
        return {
          error: `Cannot edit a payment marked ${existing.status}. Only active CAPTURED payments can be edited.`,
          status: 409 as const,
        };
      }
      if (existing.allocations.length === 0) {
        return {
          error: "This payment has no linked fee allocations and cannot be recalculated safely.",
          status: 400 as const,
        };
      }

      // Build target allocation amounts (single-head, explicit multi-head, or proportional fallback)
      const allocUpdates: Array<{
        allocationId: string;
        installmentId: string;
        title: string;
        oldAmount: number;
        newAmount: number;
        newInstPaid: number;
        totalDue: number;
        newInstStatus: InstallmentStatus;
      }> = [];

      if (parsed.allocations && parsed.allocations.length > 0) {
        const byId = new Map(existing.allocations.map((a) => [a.id, a]));
        if (parsed.allocations.length !== existing.allocations.length) {
          return {
            error: "Allocation breakdown must include every fee head linked to this receipt.",
            status: 400 as const,
          };
        }
        let sum = 0;
        for (const item of parsed.allocations) {
          const matched = byId.get(item.allocationId);
          if (!matched) {
            return { error: "Invalid allocation ID for this payment.", status: 400 as const };
          }
          const newAmt = roundMoney(item.amount);
          sum = roundMoney(sum + newAmt);
          const oldAmt = Number(matched.amount);
          const totalDue = roundMoney(
            Number(matched.installment.amountDue) + Number(matched.installment.lateFine)
          );
          const otherPaid = Math.max(0, roundMoney(Number(matched.installment.amountPaid) - oldAmt));
          const maxAllowed = Math.max(0, roundMoney(totalDue - otherPaid));
          if (newAmt > maxAllowed + 0.01) {
            return {
              error: `Amount ${formatInrPlain(newAmt)} for "${matched.installment.assignment.title}" exceeds remaining fee limit (${formatInrPlain(maxAllowed)}).`,
              status: 400 as const,
            };
          }
          const newInstPaid = roundMoney(otherPaid + newAmt);
          allocUpdates.push({
            allocationId: matched.id,
            installmentId: matched.installmentId,
            title: matched.installment.assignment.title,
            oldAmount: oldAmt,
            newAmount: newAmt,
            newInstPaid,
            totalDue,
            newInstStatus: computeInstallmentStatus(newInstPaid, totalDue),
          });
        }
        if (Math.abs(sum - requestedTotal) > 0.01) {
          return {
            error: `Per-head amounts (${formatInrPlain(sum)}) must equal total amount paid (${formatInrPlain(requestedTotal)}).`,
            status: 400 as const,
          };
        }
      } else if (existing.allocations.length === 1) {
        const only = existing.allocations[0];
        const oldAmt = Number(only.amount);
        const totalDue = roundMoney(
          Number(only.installment.amountDue) + Number(only.installment.lateFine)
        );
        const otherPaid = Math.max(0, roundMoney(Number(only.installment.amountPaid) - oldAmt));
        const maxAllowed = Math.max(0, roundMoney(totalDue - otherPaid));
        if (requestedTotal > maxAllowed + 0.01) {
          return {
            error: `Amount ${formatInrPlain(requestedTotal)} exceeds net payable limit. Maximum allowed for "${only.installment.assignment.title}" is ${formatInrPlain(maxAllowed)}.`,
            status: 400 as const,
          };
        }
        const newInstPaid = roundMoney(otherPaid + requestedTotal);
        allocUpdates.push({
          allocationId: only.id,
          installmentId: only.installmentId,
          title: only.installment.assignment.title,
          oldAmount: oldAmt,
          newAmount: requestedTotal,
          newInstPaid,
          totalDue,
          newInstStatus: computeInstallmentStatus(newInstPaid, totalDue),
        });
      } else {
        // Multi-head receipt without explicit breakdown -> proportional scaling
        const oldTotal = existing.allocations.reduce((s, a) => s + Number(a.amount), 0);
        if (oldTotal <= 0) {
          return { error: "Invalid existing allocation totals.", status: 400 as const };
        }
        let assigned = 0;
        for (let i = 0; i < existing.allocations.length; i++) {
          const al = existing.allocations[i];
          const oldAmt = Number(al.amount);
          const newAmt =
            i === existing.allocations.length - 1
              ? roundMoney(requestedTotal - assigned)
              : roundMoney((oldAmt / oldTotal) * requestedTotal);
          assigned = roundMoney(assigned + newAmt);
          const totalDue = roundMoney(
            Number(al.installment.amountDue) + Number(al.installment.lateFine)
          );
          const otherPaid = Math.max(0, roundMoney(Number(al.installment.amountPaid) - oldAmt));
          const maxAllowed = Math.max(0, roundMoney(totalDue - otherPaid));
          if (newAmt <= 0 || newAmt > maxAllowed + 0.01) {
            return {
              error: `Cannot proportionally adjust "${al.installment.assignment.title}" to ${formatInrPlain(newAmt)} (allowed: up to ${formatInrPlain(maxAllowed)}). Please adjust each fee head individually.`,
              status: 400 as const,
            };
          }
          const newInstPaid = roundMoney(otherPaid + newAmt);
          allocUpdates.push({
            allocationId: al.id,
            installmentId: al.installmentId,
            title: al.installment.assignment.title,
            oldAmount: oldAmt,
            newAmount: newAmt,
            newInstPaid,
            totalDue,
            newInstStatus: computeInstallmentStatus(newInstPaid, totalDue),
          });
        }
      }

      const oldSnapshot = {
        receiptNo: existing.receipt?.receiptNo ?? null,
        amount: Number(existing.amount),
        method: existing.method,
        paidAt: (existing.paidAt ?? existing.createdAt).toISOString().slice(0, 10),
        referenceNo: existing.referenceNo ?? null,
        notes: existing.notes ?? null,
        allocations: allocUpdates.map((u) => ({
          allocationId: u.allocationId,
          feeHead: u.title,
          amount: u.oldAmount,
        })),
      };

      const [updatedPayment, targetBook, existingLedger] = await Promise.all([
        tx.payment.update({
          where: { id: paymentId },
          data: {
            amount: requestedTotal,
            method: parsed.method,
            paidAt,
            referenceNo: parsed.referenceNo ? parsed.referenceNo.trim() : null,
            notes: parsed.notes ? parsed.notes.trim() : null,
          },
        }),
        ensureAccountBook(tx, existing.collegeId, parsed.method),
        tx.ledgerTransaction.findFirst({
          where: { referenceType: "PAYMENT", referenceId: paymentId },
        }),
      ]);

      await Promise.all([
        ...allocUpdates.map((u) =>
          tx.paymentAllocation.update({
            where: { id: u.allocationId },
            data: { amount: u.newAmount },
          })
        ),
        ...allocUpdates.map((u) =>
          tx.feeInstallment.update({
            where: { id: u.installmentId },
            data: { amountPaid: u.newInstPaid, status: u.newInstStatus },
          })
        ),
      ]);

      const ledgerDescription = `Fee Receipt ${existing.receipt?.receiptNo ?? paymentId.slice(-8).toUpperCase()} — ${existing.student.fullName} (${existing.student.enrollmentNo}) [${parsed.method}]`;
      if (existingLedger) {
        await tx.ledgerTransaction.update({
          where: { id: existingLedger.id },
          data: {
            accountBookId: targetBook.id,
            amount: requestedTotal,
            txnDate: paidAt,
            description: ledgerDescription,
          },
        });
      } else {
        await tx.ledgerTransaction.create({
          data: {
            collegeId: existing.collegeId,
            accountBookId: targetBook.id,
            direction: LedgerDirection.INCOME,
            amount: requestedTotal,
            referenceType: "PAYMENT",
            referenceId: paymentId,
            description: ledgerDescription,
            txnDate: paidAt,
            createdById: ctx.userId,
          },
        });
      }

      const newSnapshot = {
        receiptNo: existing.receipt?.receiptNo ?? null,
        amount: requestedTotal,
        method: parsed.method,
        paidAt: paidAt.toISOString().slice(0, 10),
        referenceNo: parsed.referenceNo ? parsed.referenceNo.trim() : null,
        notes: parsed.notes ? parsed.notes.trim() : null,
        correctionReason: parsed.correctionReason,
        accountBookName: targetBook.name,
        allocations: allocUpdates.map((u) => ({
          allocationId: u.allocationId,
          feeHead: u.title,
          amount: u.newAmount,
        })),
      };

      await tx.auditLog.create({
        data: {
          collegeId: existing.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "PAYMENTS",
          action: "PAYMENT_EDITED",
          entityType: "Payment",
          entityId: paymentId,
          oldValue: oldSnapshot as Prisma.InputJsonValue,
          newValue: newSnapshot as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      return {
        data: {
          id: updatedPayment.id,
          receiptId: existing.receipt?.id ?? null,
          receiptNo: existing.receipt?.receiptNo ?? null,
          amount: requestedTotal,
          method: parsed.method,
          paidAt: paidAt.toISOString().slice(0, 10),
          accountBookName: targetBook.name,
        },
        message: `Payment ${existing.receipt?.receiptNo ?? ""} updated to ${formatInrPlain(requestedTotal)}. Student balance, receipt & Accounts & Ledgers synced.`,
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * DELETE /api/fees/payments/[paymentId]
 * SUPER_ADMIN only — atomically deletes a wrong payment entry (and cascading receipt/allocations),
 * recalculates parent installment/fee balances & status, removes linked Accounts & Ledgers rows,
 * and stores a permanent full snapshot in Audit Logs.
 */
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    await requirePermission("fees:manage");
    const { paymentId } = await context.params;
    return NextResponse.json(
      {
        error:
          "Posted fee payments cannot be hard-deleted. Use Reversal Voucher (POST /api/fees/payments/[paymentId]/reverse) instead.",
        reverseUrl: `/api/fees/payments/${paymentId}/reverse`,
      },
      { status: 400 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

async function _legacyDeleteUnused(
  req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (!isStrictSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete recorded payment entries." },
        { status: 403 }
      );
    }

    const { paymentId } = await context.params;
    let rawReason = req.nextUrl.searchParams.get("reason") ?? "";
    try {
      const body = await req.json();
      if (body && typeof body.reason === "string") rawReason = body.reason;
    } catch {
      // Allow query-param reason if no JSON body is sent
    }
    const parsed = deletePaymentSchema.parse({ reason: rawReason });
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          college: { select: { id: true, code: true, name: true } },
          student: { select: { id: true, fullName: true, enrollmentNo: true } },
          receipt: { select: { id: true, receiptNo: true, issuedAt: true } },
          allocations: {
            include: {
              installment: {
                include: {
                  assignment: { select: { id: true, title: true } },
                },
              },
            },
          },
        },
      });

      if (!existing) {
        return { error: "Payment record not found.", status: 404 as const };
      }

      const deletedSnapshot = {
        paymentId: existing.id,
        receiptNo: existing.receipt?.receiptNo ?? null,
        studentId: existing.studentId,
        studentName: existing.student.fullName,
        enrollmentNo: existing.student.enrollmentNo,
        collegeCode: existing.college.code,
        amount: Number(existing.amount),
        method: existing.method,
        status: existing.status,
        referenceNo: existing.referenceNo ?? null,
        notes: existing.notes ?? null,
        receivedByName: existing.receivedByName ?? null,
        paidAt: (existing.paidAt ?? existing.createdAt).toISOString().slice(0, 10),
        allocations: existing.allocations.map((a) => ({
          feeHead: a.installment.assignment.title,
          installmentLabel: a.installment.label,
          amount: Number(a.amount),
        })),
      };

      // Only revert installment balances when deleting a CAPTURED payment
      // (VOIDED / REFUNDED payments already reverted their installment amounts).
      if (existing.status === PaymentStatus.CAPTURED) {
        await Promise.all(
          existing.allocations.map((alloc) => {
            const inst = alloc.installment;
            const revertedPaid = Math.max(
              0,
              roundMoney(Number(inst.amountPaid) - Number(alloc.amount))
            );
            const totalDue = roundMoney(Number(inst.amountDue) + Number(inst.lateFine));
            return tx.feeInstallment.update({
              where: { id: inst.id },
              data: {
                amountPaid: revertedPaid,
                status: computeInstallmentStatus(revertedPaid, totalDue),
              },
            });
          })
        );
      }

      const [deletedLedgers] = await Promise.all([
        tx.ledgerTransaction.deleteMany({
          where: {
            referenceId: paymentId,
            referenceType: { in: ["PAYMENT", "PAYMENT_VOID", "PAYMENT_REFUND"] },
          },
        }),
        tx.auditLog.create({
          data: {
            collegeId: existing.collegeId,
            actorUserId: ctx.userId,
            actorEmail: ctx.email,
            actorRole: ctx.role,
            module: "PAYMENTS",
            action: "PAYMENT_DELETED",
            entityType: "Payment",
            entityId: paymentId,
            oldValue: deletedSnapshot as Prisma.InputJsonValue,
            newValue: {
              deleted: true,
              reason: parsed.reason,
              deletedAt: new Date().toISOString(),
            } as Prisma.InputJsonValue,
            ipAddress,
          },
        }),
      ]);

      // Cascades PaymentAllocation and Receipt cleanly inside the same tx
      await tx.payment.delete({ where: { id: paymentId } });

      return {
        deletedReceiptNo: existing.receipt?.receiptNo ?? null,
        removedLedgerEntries: deletedLedgers.count,
        message: `Deleted payment ${existing.receipt?.receiptNo ?? ""} (${formatInrPlain(Number(existing.amount))}) for ${existing.student.fullName}. Student balance & Accounts & Ledgers updated.`,
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
