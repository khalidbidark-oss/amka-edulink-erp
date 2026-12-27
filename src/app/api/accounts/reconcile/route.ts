import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { computeBookBalance } from "@/lib/validators/phase3";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("accounts:read");
    const bookId = req.nextUrl.searchParams.get("bookId")?.trim();
    if (!bookId) {
      return NextResponse.json({ data: [], summary: { bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 } });
    }
    const book = await db.accountBook.findUnique({ where: { id: bookId } });
    if (!book) return NextResponse.json({ error: "Account book not found." }, { status: 404 });

    const txns = await db.ledgerTransaction.findMany({
      where: { accountBookId: bookId },
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    });

    const bookBalance = computeBookBalance(
      Number(book.openingBalance),
      txns.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
    );

    let unclearedDeposits = 0;
    let unclearedPayments = 0;
    for (const t of txns) {
      if (t.isReconciled) continue;
      if (t.direction === LedgerDirection.INCOME) unclearedDeposits += Number(t.amount);
      else unclearedPayments += Number(t.amount);
    }
    const reconciledBalance =
      Math.round((bookBalance - unclearedDeposits + unclearedPayments) * 100) / 100;

    return NextResponse.json(
      {
        book: { id: book.id, name: book.name, bankName: book.bankName },
        data: txns.map((t) => ({
          id: t.id,
          txnDate: t.txnDate.toISOString().slice(0, 10),
          voucherNo: t.voucherNo,
          description: t.description,
          direction: t.direction,
          amount: Number(t.amount),
          isReconciled: t.isReconciled,
          bankClearedDate: t.bankClearedDate ? t.bankClearedDate.toISOString().slice(0, 10) : null,
        })),
        summary: {
          bookBalance,
          unclearedDeposits: Math.round(unclearedDeposits * 100) / 100,
          unclearedPayments: Math.round(unclearedPayments * 100) / 100,
          reconciledBalance,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const patchSchema = z.object({
  txnId: z.string().min(1),
  isReconciled: z.boolean(),
  bankClearedDate: z.string().optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const parsed = patchSchema.parse(await req.json());
    const updated = await db.ledgerTransaction.update({
      where: { id: parsed.txnId },
      data: {
        isReconciled: parsed.isReconciled,
        bankClearedDate: parsed.isReconciled && parsed.bankClearedDate
          ? new Date(`${parsed.bankClearedDate}T00:00:00.000Z`)
          : parsed.isReconciled
            ? new Date()
            : null,
      },
    });
    await writeAuditLog({
      ctx,
      collegeId: updated.collegeId,
      module: "ACCOUNTS",
      action: parsed.isReconciled ? "BRS_MARK_CLEARED" : "BRS_UNMARK_CLEARED",
      entityType: "LedgerTransaction",
      entityId: updated.id,
      newValue: { isReconciled: parsed.isReconciled, bankClearedDate: parsed.bankClearedDate },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
