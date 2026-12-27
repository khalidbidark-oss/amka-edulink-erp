import { NextRequest, NextResponse } from "next/server";
import { AccountBookType, DayBookClosingStatus, LedgerDirection, PettyCashTxnType } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildSelfCollegeWhere } from "@/lib/tenant";
import { computeBookBalance } from "@/lib/validators/phase3";
import { ensureCollegeAccountsBaseline } from "@/lib/accounts-bootstrap";
import { listFinancialYears, parseFinancialYear } from "@/lib/accounts-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const sp = req.nextUrl.searchParams;
    const scopeParam = sp.get("collegeId")?.trim() || "ALL";
    const fy = parseFinancialYear(sp.get("fy"));
    const fyStart = new Date(`${fy.startDate}T00:00:00.000Z`);
    const fyEnd = new Date(`${fy.endDate}T23:59:59.999Z`);
    const monthStartStr = `${new Date().toISOString().slice(0, 7)}-01`;
    const monthStart = new Date(`${monthStartStr}T00:00:00.000Z`);

    // Auto-ensure AMKA HQ & every active college have a Main Cash Book & Petty Cash Wallet
    await ensureCollegeAccountsBaseline();

    const collegeFilter =
      !isSuperAdmin && ctx.role !== "ACCOUNTANT" && ctx.collegeId
        ? { id: ctx.collegeId }
        : scopeParam !== "ALL" && scopeParam !== "HQ"
          ? { id: scopeParam }
          : buildSelfCollegeWhere(ctx);

    const [colleges, allBooks, allWallets, allFyTxns, allPettyTxns, cashIssues, pendingClosings, categories, workers] =
      await Promise.all([
        db.college.findMany({
          where: { isActive: true, ...collegeFilter },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, city: true },
        }),
        db.accountBook.findMany({
          where: { isActive: true },
          orderBy: [{ isDefault: "desc" }, { bookType: "asc" }, { name: "asc" }],
          include: {
            college: { select: { id: true, name: true, code: true } },
            transactions: { select: { direction: true, amount: true, txnDate: true, referenceType: true } },
          },
        }),
        db.pettyCashWallet.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          include: { college: { select: { id: true, name: true, code: true } } },
        }),
        db.ledgerTransaction.findMany({
          where: { txnDate: { gte: fyStart, lte: fyEnd } },
          select: {
            collegeId: true,
            accountBookId: true,
            direction: true,
            amount: true,
            referenceType: true,
          },
        }),
        db.pettyCashTransaction.findMany({
          where: { txnDate: { gte: monthStart } },
          select: { walletId: true, txnType: true, amount: true, status: true },
        }),
        db.collegeCashIssue.findMany({
          where: { status: { not: "CANCELLED" } },
          select: {
            targetCollegeId: true,
            amount: true,
            settledAmount: true,
            returnedCashAmount: true,
            issueDate: true,
            status: true,
          },
        }),
        db.dayBookClosing.findMany({
          where: { status: DayBookClosingStatus.SUBMITTED },
          orderBy: { closingDate: "desc" },
          take: 30,
          include: {
            wallet: { select: { id: true, name: true } },
            college: { select: { id: true, name: true, code: true } },
            transactions: { orderBy: { createdAt: "asc" } },
          },
        }),
        db.expenseCategory.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, collegeId: true },
        }),
        db.user.findMany({
          where: {
            isActive: true,
            role: { in: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT", "TEACHER_STAFF", "LIBRARIAN", "HOSTEL_TRANSPORT_MANAGER"] },
          },
          orderBy: { fullName: "asc" },
          select: { id: true, fullName: true, role: true, collegeId: true, workTitle: true },
        }),
      ]);

    const r2 = (n: number) => Math.round(n * 100) / 100;

    const mapBook = (b: (typeof allBooks)[number]) => {
      const currentBalance = computeBookBalance(
        Number(b.openingBalance),
        b.transactions.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
      );
      return {
        id: b.id,
        collegeId: b.collegeId,
        name: b.name,
        bookType: b.bookType,
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        accountNoMask: b.accountNoMask,
        ifscCode: b.ifscCode,
        branch: b.branch,
        upiId: b.upiId,
        accountHolderName: b.accountHolderName,
        isTrustHq: b.isTrustHq,
        openingBalance: Number(b.openingBalance),
        currentBalance,
        isDefault: b.isDefault,
        isDefaultFeeAccount: b.isDefaultFeeAccount,
        txnCount: b.transactions.length,
        college: b.college,
        scopeLabel: b.isTrustHq
          ? "AMKA EduLink HQ / Central Trust"
          : `${b.college.name} (${b.college.code})`,
      };
    };

    const mappedBooks = allBooks.map(mapBook);
    const hqBooks = mappedBooks.filter((b) => b.isTrustHq);
    const hqCashBook = hqBooks.find((b) => b.bookType === AccountBookType.CASH) ?? null;
    const hqBankAccounts = hqBooks.filter((b) => b.bookType !== AccountBookType.CASH);
    const hqBookIds = new Set(hqBooks.map((b) => b.id));
    const hqWallet = allWallets.find((w) => w.collegeId === null) ?? null;

    let hqIncome = 0;
    let hqExpensePayout = 0;
    for (const t of allFyTxns) {
      if (!hqBookIds.has(t.accountBookId)) continue;
      const a = Number(t.amount);
      if (t.direction === LedgerDirection.INCOME && t.referenceType !== "CONTRA_IN" && t.referenceType !== "CASH_ISSUE_RETURN") hqIncome += a;
      else if (t.direction !== LedgerDirection.INCOME && t.referenceType !== "CONTRA_OUT" && t.referenceType !== "COLLEGE_CASH_ISSUE" && t.referenceType !== "PETTY_CASH_FLOAT") hqExpensePayout += a;
    }

    const hqIssuedThisMonth = hqWallet
      ? allPettyTxns.filter((p) => p.walletId === hqWallet.id && p.txnType === PettyCashTxnType.FLOAT_TOPUP).reduce((s, p) => s + Number(p.amount), 0)
      : 0;
    const hqSpentVerified = hqWallet
      ? allPettyTxns.filter((p) => p.walletId === hqWallet.id && p.txnType === PettyCashTxnType.EXPENSE && p.status === DayBookClosingStatus.VERIFIED).reduce((s, p) => s + Number(p.amount), 0)
      : 0;

    const hqCard = {
      label: "AMKA EduLink HQ / Central Trust",
      mainCashBook: hqCashBook,
      bankAccounts: hqBankAccounts,
      pettyCashWallet: hqWallet
        ? {
            id: hqWallet.id,
            name: hqWallet.name,
            currentBalance: Number(hqWallet.currentBalance),
            issuedThisMonth: r2(hqIssuedThisMonth),
            spentAndVerified: r2(hqSpentVerified),
          }
        : null,
      income: r2(hqIncome),
      expensePayout: r2(hqExpensePayout),
      netSurplus: r2(hqIncome - hqExpensePayout),
      totalLiquidity: r2(hqBooks.reduce((s, b) => s + b.currentBalance, 0)),
    };

    const collegeCards = colleges.map((col) => {
      const colBooks = mappedBooks.filter((b) => !b.isTrustHq && b.collegeId === col.id);
      const colBookIds = new Set(colBooks.map((b) => b.id));
      const mainCashBook = colBooks.find((b) => b.bookType === AccountBookType.CASH) ?? null;
      const bankAccounts = colBooks.filter((b) => b.bookType !== AccountBookType.CASH);
      const wallet = allWallets.find((w) => w.collegeId === col.id) ?? null;

      let income = 0;
      let expensePayout = 0;
      for (const t of allFyTxns) {
        if (!colBookIds.has(t.accountBookId)) continue;
        const a = Number(t.amount);
        if (t.direction === LedgerDirection.INCOME && t.referenceType !== "CONTRA_IN" && t.referenceType !== "CASH_ISSUE_RETURN") income += a;
        else if (t.direction !== LedgerDirection.INCOME && t.referenceType !== "CONTRA_OUT" && t.referenceType !== "COLLEGE_CASH_ISSUE" && t.referenceType !== "PETTY_CASH_FLOAT") expensePayout += a;
      }

      const issuedThisMonth = wallet
        ? allPettyTxns.filter((p) => p.walletId === wallet.id && p.txnType === PettyCashTxnType.FLOAT_TOPUP).reduce((s, p) => s + Number(p.amount), 0)
        : 0;
      const spentAndVerified = wallet
        ? allPettyTxns.filter((p) => p.walletId === wallet.id && p.txnType === PettyCashTxnType.EXPENSE && p.status === DayBookClosingStatus.VERIFIED).reduce((s, p) => s + Number(p.amount), 0)
        : 0;

      const colIssues = cashIssues.filter((ci) => ci.targetCollegeId === col.id);
      const totalIssued = colIssues.reduce((s, ci) => s + Number(ci.amount), 0);
      const settledAmount = colIssues.reduce((s, ci) => s + Number(ci.settledAmount), 0);
      const returnedAmount = colIssues.reduce((s, ci) => s + Number(ci.returnedCashAmount), 0);

      return {
        college: col,
        mainCashBook,
        bankAccounts,
        pettyCashWallet: wallet
          ? {
              id: wallet.id,
              name: wallet.name,
              currentBalance: Number(wallet.currentBalance),
              issuedThisMonth: r2(issuedThisMonth),
              spentAndVerified: r2(spentAndVerified),
            }
          : null,
        cashIssuesSummary: {
          totalIssued: r2(totalIssued),
          settledAmount: r2(settledAmount),
          returnedAmount: r2(returnedAmount),
          unspentAdvance: r2(Math.max(0, totalIssued - settledAmount - returnedAmount)),
        },
        income: r2(income),
        expensePayout: r2(expensePayout),
        netSurplus: r2(income - expensePayout),
        totalLiquidity: r2(colBooks.reduce((s, b) => s + b.currentBalance, 0)),
      };
    });

    const includeHq = scopeParam === "ALL" || scopeParam === "HQ";
    const includeColleges = scopeParam !== "HQ";
    const scopedCards = includeColleges ? collegeCards : [];

    const totalMainCash = r2(
      (includeHq ? (hqCard.mainCashBook?.currentBalance ?? 0) : 0) +
        scopedCards.reduce((s, c) => s + (c.mainCashBook?.currentBalance ?? 0), 0)
    );
    const totalBankBalance = r2(
      (includeHq ? hqCard.bankAccounts.reduce((s, b) => s + b.currentBalance, 0) : 0) +
        scopedCards.reduce((s, c) => s + c.bankAccounts.reduce((sb, b) => sb + b.currentBalance, 0), 0)
    );
    const totalCashIssuedInPetty = r2(
      (includeHq ? (hqCard.pettyCashWallet?.currentBalance ?? 0) : 0) +
        scopedCards.reduce((s, c) => s + (c.pettyCashWallet?.currentBalance ?? 0), 0)
    );
    const totalIncome = r2(
      (includeHq ? hqCard.income : 0) + scopedCards.reduce((s, c) => s + c.income, 0)
    );
    const totalExpensePayout = r2(
      (includeHq ? hqCard.expensePayout : 0) + scopedCards.reduce((s, c) => s + c.expensePayout, 0)
    );

    return NextResponse.json(
      {
        activeFy: fy,
        financialYears: listFinancialYears(),
        scope: scopeParam,
        isSuperAdmin,
        showHq: includeHq,
        hqCard,
        collegeCards: scopedCards,
        allBooks: mappedBooks,
        wallets: allWallets.map((w) => ({
          id: w.id,
          collegeId: w.collegeId,
          name: w.name,
          currentBalance: Number(w.currentBalance),
          label: w.college ? `${w.name} (${w.college.code})` : `${w.name} (HQ)`,
        })),
        categories,
        workers,
        pendingClosings: pendingClosings.map((c) => ({
          id: c.id,
          closingDate: c.closingDate.toISOString().slice(0, 10),
          walletName: c.wallet.name,
          collegeName: c.college?.name || "AMKA EduLink HQ",
          totalSpentCash: Number(c.totalSpentCash),
          totalSpentUpi: Number(c.totalSpentUpi),
          difference: Number(c.difference),
          billCount: c.transactions.length,
        })),
        kpis: {
          totalMainCash,
          totalBankBalance,
          totalCashIssuedInPetty,
          totalIncome,
          totalExpensePayout,
          netSurplus: r2(totalIncome - totalExpensePayout),
          pendingDayBookCount: pendingClosings.length,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
