import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AdvanceStatus, LedgerDirection, PayrollStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateVoucherNo } from "@/lib/finance-helpers";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["APPROVE_LOCK", "UNLOCK", "MARK_PAID"]),
  payoutDate: z.string().optional(),
  payoutBookId: z.string().optional(),
  batchUtr: z.string().trim().max(80).optional().or(z.literal("")),
  remarks: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const parsed = actionSchema.parse(await req.json());

    const run = await db.payrollRun.findUnique({
      where: { id },
      include: { payslips: true, college: { select: { name: true, code: true } } },
    });
    if (!run) return NextResponse.json({ error: "Payroll run not found." }, { status: 404 });

    if (parsed.action === "APPROVE_LOCK" || parsed.action === "UNLOCK") {
      if (!isSuper) {
        return NextResponse.json(
          { error: "Forbidden: Only Super Admin can Approve/Lock or Unlock payroll runs." },
          { status: 403 }
        );
      }
      const nextStatus =
        parsed.action === "APPROVE_LOCK" ? PayrollStatus.APPROVED_LOCKED : PayrollStatus.DRAFT;
      const updated = await db.payrollRun.update({
        where: { id },
        data: {
          status: nextStatus,
          ...(parsed.action === "APPROVE_LOCK"
            ? { approvedById: ctx.userId, approvedAt: new Date(), lockedAt: new Date() }
            : { lockedAt: null }),
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: run.collegeId,
        module: "PAYROLL",
        action: `PAYROLL_${parsed.action}`,
        entityType: "PayrollRun",
        entityId: id,
        newValue: { month: run.month, year: run.year, remarks: parsed.remarks || null },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({
        success: true,
        data: updated,
        message:
          parsed.action === "APPROVE_LOCK"
            ? `Payroll ${run.month}/${run.year} Approved & Locked.`
            : `Payroll ${run.month}/${run.year} unlocked to Draft.`,
      });
    }

    // MARK_PAID
    if (!isSuper && !hasPermission(ctx.role, "payroll:manage")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!parsed.payoutBookId) {
      return NextResponse.json({ error: "Select a payout Bank or Cash account." }, { status: 400 });
    }
    if (run.status === PayrollStatus.PAID) {
      return NextResponse.json({ error: "Payroll run is already marked as Paid." }, { status: 409 });
    }

    const book = await db.accountBook.findUnique({ where: { id: parsed.payoutBookId } });
    if (!book) return NextResponse.json({ error: "Payout Account Book not found." }, { status: 404 });

    const totalNet =
      Math.round(run.payslips.reduce((s, p) => s + Number(p.netSalary), 0) * 100) / 100;
    const payoutDate = new Date(`${parsed.payoutDate || getIstDateKey()}T00:00:00.000Z`);
    const voucherNo = generateVoucherNo("PAY");

    await db.$transaction(async (tx) => {
      const ledger = await tx.ledgerTransaction.create({
        data: {
          collegeId: book.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.PAYOUT,
          amount: totalNet,
          voucherNo,
          voucherType: "PAYROLL_PAYOUT",
          partyName: `Staff Salaries ${run.month}/${run.year}`,
          referenceType: "PAYROLL",
          referenceId: run.id,
          description: `Salary Payout ${run.month}/${run.year} (${run.payslips.length} staff)${parsed.batchUtr ? ` · UTR: ${parsed.batchUtr}` : ""}`,
          txnDate: payoutDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });

      const totalAdvanceEmi =
        Math.round(run.payslips.reduce((s, p) => s + Number(p.advanceEmi || 0), 0) * 100) / 100;
      const grossExpense = Math.round((totalNet + totalAdvanceEmi) * 100) / 100;
      const bookCoa = await tx.chartOfAccount.findFirst({
        where: { accountBookId: book.id },
        select: { id: true },
      });
      await postJournalVoucherInTx(tx, {
        collegeId: run.collegeId,
        voucherTypeCode: "PAYROLL",
        voucherDate: payoutDate,
        narration: `Staff Salary Payout ${run.month}/${run.year} — ${run.college.name}`,
        referenceType: "PAYROLL_RUN",
        referenceId: run.id,
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines: [
          { accountCode: "4001", debit: grossExpense, credit: 0, lineNote: `${run.payslips.length} payslips` },
          {
            ...(bookCoa ? { accountId: bookCoa.id } : { accountCode: book.bookType === "BANK" ? "1010" : "1001" }),
            debit: 0,
            credit: totalNet,
            lineNote: book.name,
          },
          ...(totalAdvanceEmi > 0
            ? [
                {
                  accountCode: "1020",
                  debit: 0,
                  credit: totalAdvanceEmi,
                  lineNote: `Staff Advance EMI recovery (${run.month}/${run.year})`,
                },
              ]
            : []),
        ],
      });

      // Deduct active staff advance EMIs automatically
      for (const slip of run.payslips) {
        let emiLeft = Number(slip.advanceEmi);
        if (emiLeft <= 0) continue;
        const advs = await tx.staffAdvance.findMany({
          where: { staffId: slip.staffId, status: AdvanceStatus.ACTIVE },
          orderBy: { issueDate: "asc" },
        });
        for (const adv of advs) {
          if (emiLeft <= 0) break;
          const rem = Number(adv.remainingBalance);
          const cut = Math.min(rem, emiLeft);
          const nextRem = Math.max(0, Math.round((rem - cut) * 100) / 100);
          await tx.staffAdvance.update({
            where: { id: adv.id },
            data: {
              remainingBalance: nextRem,
              status: nextRem <= 0 ? AdvanceStatus.CLOSED : AdvanceStatus.ACTIVE,
            },
          });
          emiLeft = Math.round((emiLeft - cut) * 100) / 100;
        }
      }

      await tx.payrollRun.update({
        where: { id: run.id },
        data: {
          status: PayrollStatus.PAID,
          payoutDate,
          payoutBookId: book.id,
          batchUtr: parsed.batchUtr || null,
          ledgerTxnId: ledger.id,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: run.collegeId,
      module: "PAYROLL",
      action: "PAYROLL_MARK_PAID",
      entityType: "PayrollRun",
      entityId: run.id,
      newValue: { totalNet, payoutBook: book.name, batchUtr: parsed.batchUtr || null, voucherNo },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Payroll marked Paid (₹${totalNet.toLocaleString("en-IN")}) & posted to Accounts (${voucherNo}).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete a payroll run." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const run = await db.payrollRun.findUnique({ where: { id } });
    if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await db.payrollRun.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: run.collegeId,
      module: "PAYROLL",
      action: "DELETE_PAYROLL_RUN",
      entityType: "PayrollRun",
      entityId: id,
      oldValue: { month: run.month, year: run.year, status: run.status },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true, message: "Payroll run deleted." });
  } catch (err) {
    return handleApiError(err);
  }
}
