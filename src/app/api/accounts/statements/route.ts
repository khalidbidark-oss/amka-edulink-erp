import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { ensureStandardCoa } from "@/lib/finance-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const accountCode = sp.get("accountCode")?.trim() || null;
    const where = buildCollegeWhere(ctx, requestedCollegeId && requestedCollegeId !== "ALL" ? requestedCollegeId : null);

    await ensureStandardCoa();

    const [coa, journalLines, books, txns] = await Promise.all([
      db.chartOfAccount.findMany({ orderBy: { code: "asc" } }),
      db.journalLine.findMany({
        where: requestedCollegeId && requestedCollegeId !== "ALL" ? { voucher: { collegeId: requestedCollegeId } } : {},
        include: {
          account: true,
          voucher: { select: { voucherNo: true, voucherDate: true, narration: true, voucherType: true } },
        },
        orderBy: { voucher: { voucherDate: "asc" } },
      }),
      db.accountBook.findMany({ where, select: { bookType: true, openingBalance: true } }),
      db.ledgerTransaction.findMany({ where, select: { direction: true, amount: true, referenceType: true } }),
    ]);

    // Aggregate Ledger Balances from Double-Entry Journal + Real Cash/Bank Sub-Ledgers
    const accAgg = new Map<string, { debit: number; credit: number }>();
    for (const l of journalLines) {
      const prev = accAgg.get(l.account.code) ?? { debit: 0, credit: 0 };
      prev.debit += Number(l.debit);
      prev.credit += Number(l.credit);
      accAgg.set(l.account.code, prev);
    }

    const r2 = (n: number) => Math.round(n * 100) / 100;
    const trialBalance = coa.map((acc) => {
      const ag = accAgg.get(acc.code) ?? { debit: 0, credit: 0 };
      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        group: acc.group,
        debit: r2(ag.debit),
        credit: r2(ag.credit),
        balance: r2(ag.debit - ag.credit),
      };
    });

    const tbDebit = r2(trialBalance.reduce((s, t) => s + t.debit, 0));
    const tbCredit = r2(trialBalance.reduce((s, t) => s + t.credit, 0));

    // Operational Income & Expenditure (includes all Fee Receipts, Commissions, Payroll & Manual entries!)
    let totalIncome = 0;
    let totalExpense = 0;
    let totalPayout = 0;
    for (const t of txns) {
      const a = Number(t.amount);
      if (t.direction === LedgerDirection.INCOME && t.referenceType !== "CONTRA_IN") totalIncome += a;
      else if (t.direction === LedgerDirection.EXPENSE) totalExpense += a;
      else if (t.direction === LedgerDirection.PAYOUT && t.referenceType !== "CONTRA_OUT" && t.referenceType !== "PETTY_CASH_FLOAT") totalPayout += a;
    }

    const openingCash = books.filter((b) => b.bookType === "CASH").reduce((s, b) => s + Number(b.openingBalance), 0);
    const openingBank = books.filter((b) => b.bookType === "BANK").reduce((s, b) => s + Number(b.openingBalance), 0);
    const netSurplus = r2(totalIncome - totalExpense - totalPayout);

    // Optional detailed ledger statement for a specific Chart of Accounts code
    let ledgerStatement: Array<{
      date: string;
      voucherNo: string;
      narration: string;
      debit: number;
      credit: number;
      runningBalance: number;
    }> = [];
    if (accountCode) {
      let running = 0;
      ledgerStatement = journalLines
        .filter((l) => l.account.code === accountCode)
        .map((l) => {
          const dr = Number(l.debit);
          const cr = Number(l.credit);
          running = r2(running + dr - cr);
          return {
            date: l.voucher.voucherDate.toISOString().slice(0, 10),
            voucherNo: l.voucher.voucherNo,
            narration: l.lineNote || l.voucher.narration,
            debit: dr,
            credit: cr,
            runningBalance: running,
          };
        });
    }

    return NextResponse.json(
      {
        chartOfAccounts: trialBalance,
        trialBalanceTotals: { debit: tbDebit, credit: tbCredit, balanced: Math.abs(tbDebit - tbCredit) < 0.01 },
        incomeExpenditure: {
          totalIncome: r2(totalIncome),
          totalExpense: r2(totalExpense),
          totalPayout: r2(totalPayout),
          netSurplus,
        },
        balanceSheet: {
          openingCashBank: r2(openingCash + openingBank),
          closingCashBank: r2(openingCash + openingBank + netSurplus),
          trustFund: r2(openingCash + openingBank),
          currentSurplus: netSurplus,
        },
        ledgerStatement,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
