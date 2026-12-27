import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LedgerDirection, VoucherType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateVoucherNo, postBalancedJournal } from "@/lib/finance-helpers";

export const dynamic = "force-dynamic";

const contraSchema = z.object({
  fromBookId: z.string().min(1),
  toBookId: z.string().min(1),
  amount: z.coerce.number().positive(),
  txnDate: z.string().min(10),
  remarks: z.string().trim().max(240).optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const parsed = contraSchema.parse(await req.json());
    if (parsed.fromBookId === parsed.toBookId) {
      return NextResponse.json({ error: "Source and destination books must be different." }, { status: 400 });
    }

    const [fromBook, toBook] = await Promise.all([
      db.accountBook.findUnique({ where: { id: parsed.fromBookId } }),
      db.accountBook.findUnique({ where: { id: parsed.toBookId } }),
    ]);
    if (!fromBook || !toBook) {
      return NextResponse.json({ error: "Selected account book not found." }, { status: 404 });
    }

    const dbDate = new Date(`${parsed.txnDate}T00:00:00.000Z`);
    const voucherNo = generateVoucherNo("CNT");

    await db.$transaction(async (tx) => {
      await tx.ledgerTransaction.create({
        data: {
          collegeId: fromBook.collegeId,
          accountBookId: fromBook.id,
          direction: LedgerDirection.PAYOUT,
          amount: parsed.amount,
          voucherNo,
          voucherType: "CONTRA",
          partyName: toBook.name,
          referenceType: "CONTRA_OUT",
          description: `Contra Transfer to ${toBook.name}${parsed.remarks ? ` — ${parsed.remarks}` : ""}`,
          txnDate: dbDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });
      await tx.ledgerTransaction.create({
        data: {
          collegeId: toBook.collegeId,
          accountBookId: toBook.id,
          direction: LedgerDirection.INCOME,
          amount: parsed.amount,
          voucherNo,
          voucherType: "CONTRA",
          partyName: fromBook.name,
          referenceType: "CONTRA_IN",
          description: `Contra Transfer from ${fromBook.name}${parsed.remarks ? ` — ${parsed.remarks}` : ""}`,
          txnDate: dbDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });
      await postBalancedJournal(tx, {
        collegeId: fromBook.collegeId,
        voucherType: VoucherType.CONTRA,
        voucherDate: dbDate,
        narration: `Contra Transfer: ${fromBook.name} → ${toBook.name}`,
        referenceType: "CONTRA",
        referenceId: voucherNo,
        createdById: ctx.userId,
        verifiedById: ctx.userId,
        lines: [
          { accountCode: toBook.bookType === "BANK" ? "1010" : "1001", debit: parsed.amount, credit: 0, note: toBook.name },
          { accountCode: fromBook.bookType === "BANK" ? "1010" : "1001", debit: 0, credit: parsed.amount, note: fromBook.name },
        ],
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: fromBook.collegeId,
      module: "ACCOUNTS",
      action: "CONTRA_TRANSFER",
      entityType: "AccountBook",
      entityId: voucherNo,
      newValue: { from: fromBook.name, to: toBook.name, amount: parsed.amount },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      voucherNo,
      message: `Contra entry recorded (${voucherNo}): ₹${parsed.amount.toLocaleString("en-IN")} transferred.`,
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
