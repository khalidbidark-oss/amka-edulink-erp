import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { parseFinancialYear } from "@/lib/accounts-2026";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("accounts:read");
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;
    const fy = sp.get("fy") ? parseFinancialYear(sp.get("fy")) : null;
    const fromStr = sp.get("from")?.trim() || fy?.startDate || null;
    const toStr = sp.get("to")?.trim() || fy?.endDate || null;

    const book = await db.accountBook.findUnique({
      where: { id },
      include: { college: { select: { id: true, name: true, code: true } } },
    });
    if (!book) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const allTxns = await db.ledgerTransaction.findMany({
      where: { accountBookId: id },
      orderBy: [{ txnDate: "asc" }, { createdAt: "asc" }],
      include: { category: { select: { name: true } } },
    });

    const fromDate = fromStr ? new Date(`${fromStr}T00:00:00.000Z`) : null;
    const toDate = toStr ? new Date(`${toStr}T23:59:59.999Z`) : null;

    let running = Number(book.openingBalance);
    let broughtForward = running;
    const entries: Array<{
      id: string;
      date: string;
      voucherNo: string;
      partyName: string;
      particulars: string;
      category: string;
      debit: number;
      credit: number;
      runningBalance: number;
      isReconciled: boolean;
    }> = [];

    for (const t of allTxns) {
      const amt = Number(t.amount);
      const isCreditIn = t.direction === LedgerDirection.INCOME;
      if (fromDate && t.txnDate < fromDate) {
        running += isCreditIn ? amt : -amt;
        broughtForward = running;
        continue;
      }
      if (toDate && t.txnDate > toDate) continue;
      running = Math.round((running + (isCreditIn ? amt : -amt)) * 100) / 100;
      entries.push({
        id: t.id,
        date: t.txnDate.toISOString().slice(0, 10),
        voucherNo: t.voucherNo || "—",
        partyName: t.partyName || "—",
        particulars: t.description,
        category: t.category?.name || t.referenceType || "—",
        debit: isCreditIn ? 0 : amt,
        credit: isCreditIn ? amt : 0,
        runningBalance: running,
        isReconciled: t.isReconciled,
      });
    }

    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);

    return NextResponse.json(
      {
        book: {
          id: book.id,
          name: book.name,
          bookType: book.bookType,
          bankName: book.bankName,
          accountNoMask: book.accountNoMask,
          ifscCode: book.ifscCode,
          branch: book.branch,
          upiId: book.upiId,
          isTrustHq: book.isTrustHq,
          scopeLabel: book.isTrustHq
            ? "AMKA EduLink HQ / Central Trust"
            : `${book.college.name} (${book.college.code})`,
          openingBalance: Number(book.openingBalance),
        },
        period: { from: fromStr, to: toStr },
        summary: {
          broughtForward: Math.round(broughtForward * 100) / 100,
          totalCredit: Math.round(totalCredit * 100) / 100,
          totalDebit: Math.round(totalDebit * 100) / 100,
          closingBalance: Math.round(running * 100) / 100,
        },
        entries,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
