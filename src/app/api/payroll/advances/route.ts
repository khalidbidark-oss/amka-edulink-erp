import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateVoucherNo } from "@/lib/finance-helpers";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const advSchema = z.object({
  staffId: z.string().min(1),
  amount: z.coerce.number().positive(),
  monthlyEmi: z.coerce.number().positive(),
  startMonth: z.coerce.number().int().min(1).max(12),
  startYear: z.coerce.number().int().min(2020).max(2050),
  issueDate: z.string().optional(),
  sourceBookId: z.string().min(1),
  reason: z.string().trim().min(2).max(240),
});

export async function GET() {
  try {
    await requirePermission("payroll:manage");
    const data = await db.staffAdvance.findMany({
      orderBy: { issueDate: "desc" },
      include: {
        staff: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        college: { select: { name: true, code: true } },
      },
    });
    return NextResponse.json(
      {
        data: data.map((a) => ({
          ...a,
          amount: Number(a.amount),
          monthlyEmi: Number(a.monthlyEmi),
          remainingBalance: Number(a.remainingBalance),
          issueDate: a.issueDate.toISOString().slice(0, 10),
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
    const parsed = advSchema.parse(await req.json());
    const [staff, book] = await Promise.all([
      db.staffProfile.findUnique({ where: { id: parsed.staffId } }),
      db.accountBook.findUnique({ where: { id: parsed.sourceBookId } }),
    ]);
    if (!staff) return NextResponse.json({ error: "Staff member not found." }, { status: 404 });
    if (!book) return NextResponse.json({ error: "Account book not found." }, { status: 404 });

    const issueDate = new Date(`${parsed.issueDate || getIstDateKey()}T00:00:00.000Z`);
    const voucherNo = generateVoucherNo("ADV");

    const created = await db.$transaction(async (tx) => {
      const ledger = await tx.ledgerTransaction.create({
        data: {
          collegeId: book.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.PAYOUT,
          amount: parsed.amount,
          voucherNo,
          voucherType: "PAYMENT",
          partyName: staff.fullName,
          referenceType: "STAFF_ADVANCE",
          description: `Staff Advance to ${staff.fullName} (${staff.employeeCode}) — ${parsed.reason}`,
          txnDate: issueDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });
      const adv = await tx.staffAdvance.create({
        data: {
          collegeId: staff.collegeId,
          staffId: staff.id,
          issueDate,
          amount: parsed.amount,
          monthlyEmi: parsed.monthlyEmi,
          remainingBalance: parsed.amount,
          startMonth: parsed.startMonth,
          startYear: parsed.startYear,
          reason: parsed.reason,
          sourceBookId: book.id,
          ledgerTxnId: ledger.id,
          createdById: ctx.userId,
        },
      });
      const bookCoa = await tx.chartOfAccount.findFirst({
        where: { accountBookId: book.id },
        select: { id: true },
      });
      await postJournalVoucherInTx(tx, {
        collegeId: staff.collegeId,
        voucherTypeCode: "PAYMENT",
        voucherDate: issueDate,
        narration: `Staff Advance issued to ${staff.fullName}`,
        referenceType: "STAFF_ADVANCE",
        referenceId: adv.id,
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines: [
          { accountCode: "1020", debit: parsed.amount, credit: 0, staffId: staff.id, lineNote: staff.fullName },
          {
            ...(bookCoa ? { accountId: bookCoa.id } : { accountCode: book.bookType === "BANK" ? "1010" : "1001" }),
            debit: 0,
            credit: parsed.amount,
            lineNote: book.name,
          },
        ],
      });
      return adv;
    });

    await writeAuditLog({
      ctx,
      collegeId: staff.collegeId,
      module: "PAYROLL",
      action: "ISSUE_STAFF_ADVANCE",
      entityType: "StaffAdvance",
      entityId: created.id,
      newValue: { staffName: staff.fullName, amount: parsed.amount, monthlyEmi: parsed.monthlyEmi },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: created,
      message: `Issued ₹${parsed.amount.toLocaleString("en-IN")} advance to ${staff.fullName} (EMI ₹${parsed.monthlyEmi}/mo).`,
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
