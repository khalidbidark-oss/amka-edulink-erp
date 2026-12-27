import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getPublicSiteSettings } from "@/lib/site-settings";
import { parseFinancialYear } from "@/lib/accounts-2026";
import { computeBookBalance } from "@/lib/validators/phase3";
import {
  generateAccountPassbookPdf,
  generateCashIssueSlipPdf,
  generateFinancialStatementPdf,
  generateVoucherSlipPdf,
} from "@/lib/pdf/accounts-pdfs";

export const dynamic = "force-dynamic";

function inr(n: number) {
  return Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "trial-balance").toLowerCase();
    const collegeParam = sp.get("collegeId")?.trim() || "ALL";
    const fy = parseFinancialYear(sp.get("fy"));
    const fyStart = new Date(`${fy.startDate}T00:00:00.000Z`);
    const fyEnd = new Date(`${fy.endDate}T23:59:59.999Z`);

    const [site, logoSetting] = await Promise.all([
      getPublicSiteSettings(),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
    ]);
    const logoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting ? { driver: logoSetting.driver || "blob", storageKey: logoSetting.value, mimeType: logoSetting.mimeType || "image/png" } : null
    );

    if (type === "cash-issue-slip") {
      const id = sp.get("id")?.trim();
      if (!id) return NextResponse.json({ error: "Missing cash issue id" }, { status: 400 });
      const issue = await db.collegeCashIssue.findUnique({
        where: { id },
        include: {
          targetCollege: { select: { name: true, code: true } },
          sourceAccount: { include: { college: { select: { name: true, code: true } } } },
        },
      });
      if (!issue) return NextResponse.json({ error: "Cash issue not found." }, { status: 404 });
      const pdf = await generateCashIssueSlipPdf({
        brandName: site.brandName,
        issueVoucherNo: issue.issueVoucherNo,
        issueDate: issue.issueDate,
        sourceAccountName: issue.sourceAccount.name,
        sourceScopeLabel: issue.sourceAccount.isTrustHq ? "AMKA HQ" : issue.sourceAccount.college.code,
        targetCollegeName: issue.targetCollege.name,
        targetCollegeCode: issue.targetCollege.code,
        issueType: issue.issueType,
        issuedToName: issue.issuedToName,
        paymentMode: issue.paymentMode,
        referenceNo: issue.referenceNo,
        purpose: issue.purpose,
        remarks: issue.remarks,
        amount: Number(issue.amount),
        status: issue.status,
        issuedByName: issue.issuedByName,
        logoBuffer,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${issue.issueVoucherNo}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "voucher") {
      const id = sp.get("id")?.trim();
      if (!id) return NextResponse.json({ error: "Missing voucher id" }, { status: 400 });
      const t = await db.ledgerTransaction.findUnique({
        where: { id },
        include: { accountBook: { include: { college: { select: { name: true, code: true } } } }, category: { select: { name: true } } },
      });
      if (!t) return NextResponse.json({ error: "Voucher not found." }, { status: 404 });
      const pdf = await generateVoucherSlipPdf({
        brandName: site.brandName,
        voucherNo: t.voucherNo || t.id.slice(-8).toUpperCase(),
        txnDate: t.txnDate,
        direction: t.direction,
        bookName: t.accountBook.name,
        scopeLabel: t.accountBook.isTrustHq ? "AMKA EduLink HQ / Central Trust" : `${t.accountBook.college.name} (${t.accountBook.college.code})`,
        partyName: t.partyName || "",
        categoryName: t.category?.name || t.referenceType || "",
        description: t.description,
        amount: Number(t.amount),
        logoBuffer,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Voucher_${t.voucherNo || id}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "passbook") {
      const bookId = sp.get("bookId")?.trim();
      if (!bookId) return NextResponse.json({ error: "Missing bookId" }, { status: 400 });
      const book = await db.accountBook.findUnique({ where: { id: bookId }, include: { college: { select: { name: true, code: true } } } });
      if (!book) return NextResponse.json({ error: "Account not found." }, { status: 404 });
      const txns = await db.ledgerTransaction.findMany({ where: { accountBookId: bookId }, orderBy: [{ txnDate: "asc" }, { createdAt: "asc" }] });

      let running = Number(book.openingBalance);
      let bf = running;
      let totalCr = 0;
      let totalDr = 0;
      const entries: Array<{ date: string; voucherNo: string; partyName: string; particulars: string; debit: number; credit: number; runningBalance: number }> = [];
      for (const t of txns) {
        const amt = Number(t.amount);
        const isIn = t.direction === LedgerDirection.INCOME;
        if (t.txnDate < fyStart) { running += isIn ? amt : -amt; bf = running; continue; }
        if (t.txnDate > fyEnd) continue;
        running = Math.round((running + (isIn ? amt : -amt)) * 100) / 100;
        if (isIn) totalCr += amt; else totalDr += amt;
        entries.push({ date: t.txnDate.toISOString().slice(0, 10), voucherNo: t.voucherNo || "—", partyName: t.partyName || "—", particulars: t.description, debit: isIn ? 0 : amt, credit: isIn ? amt : 0, runningBalance: running });
      }

      const pdf = await generateAccountPassbookPdf({
        brandName: site.brandName,
        accountName: book.name,
        scopeLabel: book.isTrustHq ? "AMKA EduLink HQ / Central Trust" : `${book.college.name} (${book.college.code})`,
        bankDetails: [book.bankName, book.accountNoMask, book.ifscCode, book.upiId].filter(Boolean).join(" · "),
        periodLabel: fy.label,
        broughtForward: bf,
        totalCredit: totalCr,
        totalDebit: totalDr,
        closingBalance: running,
        entries,
        logoBuffer,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Passbook_${book.name.replace(/\W+/g, "_")}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "brs") {
      const bookId = sp.get("bookId")?.trim();
      if (!bookId) return NextResponse.json({ error: "Missing bookId" }, { status: 400 });
      const book = await db.accountBook.findUnique({ where: { id: bookId }, include: { college: { select: { name: true, code: true } } } });
      if (!book) return NextResponse.json({ error: "Account not found." }, { status: 404 });
      const txns = await db.ledgerTransaction.findMany({ where: { accountBookId: bookId }, orderBy: [{ txnDate: "desc" }] });
      const bookBal = computeBookBalance(Number(book.openingBalance), txns.map((t) => ({ direction: t.direction, amount: Number(t.amount) })));
      let uDep = 0; let uPay = 0;
      txns.forEach((t) => { if (!t.isReconciled) { if (t.direction === "INCOME") uDep += Number(t.amount); else uPay += Number(t.amount); } });
      const recBal = Math.round((bookBal - uDep + uPay) * 100) / 100;
      const pdf = await generateFinancialStatementPdf({
        brandName: site.brandName,
        title: `BANK RECONCILIATION — ${book.name}`,
        scopeLabel: book.isTrustHq ? "AMKA HQ" : `${book.college.name} (${book.college.code})`,
        periodLabel: fy.label,
        columns: [{ label: "Date", width: 70 }, { label: "Particulars", width: 250 }, { label: "Status", width: 70 }, { label: "Amount (INR)", width: 149, align: "right" }],
        rows: [
          ["—", "Balance as per Books", "BOOK", inr(bookBal)],
          ["—", "Less: Uncleared Deposits", "PENDING", inr(uDep)],
          ["—", "Add: Uncleared Payments", "PENDING", inr(uPay)],
          ...txns.filter((t) => !t.isReconciled).slice(0, 25).map((t) => [t.txnDate.toISOString().slice(0, 10), t.description, "UNCLEARED", `${t.direction === "INCOME" ? "+" : "-"}${inr(Number(t.amount))}`]),
        ],
        footerRow: ["", "RECONCILED BANK BALANCE", "", inr(recBal)],
        logoBuffer,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="BRS_${book.name.replace(/\W+/g, "_")}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    // Financial statements (trial-balance / income-expenditure / receipt-payment / balance-sheet)
    const where =
      collegeParam === "HQ"
        ? { accountBook: { isTrustHq: true } }
        : buildCollegeWhere(ctx, collegeParam && collegeParam !== "ALL" ? collegeParam : null);
    const colLabel =
      collegeParam === "HQ"
        ? "AMKA EduLink HQ / Central Trust"
        : collegeParam === "ALL"
          ? "Consolidated — All Affiliated Colleges & HQ"
          : (await db.college.findUnique({ where: { id: collegeParam }, select: { name: true } }))?.name || "College";

    if (type === "trial-balance") {
      const [coa, lines] = await Promise.all([
        db.chartOfAccount.findMany({ orderBy: { code: "asc" } }),
        db.journalLine.findMany({
          where: {
            ...(collegeParam !== "ALL" && collegeParam !== "HQ" ? { voucher: { collegeId: collegeParam } } : {}),
            voucher: { voucherDate: { gte: fyStart, lte: fyEnd } },
          },
          include: { account: true },
        }),
      ]);
      const agg = new Map<string, { dr: number; cr: number }>();
      for (const l of lines) {
        const p = agg.get(l.account.code) ?? { dr: 0, cr: 0 };
        p.dr += Number(l.debit); p.cr += Number(l.credit);
        agg.set(l.account.code, p);
      }
      let tDr = 0; let tCr = 0;
      const rows = coa.map((a) => {
        const v = agg.get(a.code) ?? { dr: 0, cr: 0 };
        tDr += v.dr; tCr += v.cr;
        return [a.code, a.name, a.group, inr(v.dr), inr(v.cr)];
      });
      const pdf = await generateFinancialStatementPdf({
        brandName: site.brandName,
        title: "TRIAL BALANCE",
        scopeLabel: colLabel,
        periodLabel: fy.label,
        columns: [{ label: "Code", width: 52 }, { label: "Account Name", width: 225 }, { label: "Group", width: 82 }, { label: "Debit (INR)", width: 90, align: "right" }, { label: "Credit (INR)", width: 90, align: "right" }],
        rows,
        footerRow: ["", "TOTAL", "", inr(tDr), inr(tCr)],
        logoBuffer,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Trial_Balance_${fy.label.replace(/\s+/g, "_")}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    const txns = await db.ledgerTransaction.findMany({
      where: { ...where, txnDate: { gte: fyStart, lte: fyEnd } },
      select: { direction: true, amount: true, referenceType: true, category: { select: { name: true } } },
    });
    const books = await db.accountBook.findMany({
      where: collegeParam === "HQ" ? { isTrustHq: true, isActive: true } : { ...where, isActive: true },
      select: { openingBalance: true },
    });
    let inc = 0; let exp = 0; let pay = 0;
    txns.forEach((t) => {
      const a = Number(t.amount);
      if (t.direction === "INCOME" && t.referenceType !== "CONTRA_IN" && t.referenceType !== "CASH_ISSUE_RETURN") inc += a;
      else if (t.direction === "EXPENSE") exp += a;
      else if (t.direction === "PAYOUT" && t.referenceType !== "CONTRA_OUT" && t.referenceType !== "COLLEGE_CASH_ISSUE" && t.referenceType !== "PETTY_CASH_FLOAT") pay += a;
    });
    const opening = books.reduce((s, b) => s + Number(b.openingBalance), 0);
    const surplus = inc - exp - pay;
    const title = type === "balance-sheet" ? "BALANCE SHEET SNAPSHOT" : type === "receipt-payment" ? "RECEIPT & PAYMENT SUMMARY" : "INCOME & EXPENDITURE STATEMENT";
    const rows =
      type === "balance-sheet"
        ? [
            ["Assets", "Opening Cash & Bank Balances", inr(opening)],
            ["Assets", "Add: Period Surplus / (Deficit)", inr(surplus)],
            ["Fund", "Trust Corpus / General Fund", inr(opening)],
            ["Fund", "Current Year Surplus", inr(surplus)],
          ]
        : [
            ["Income", "Total Tuition Fees & Receipts", inr(inc)],
            ["Expense", "Operating & Verified Day Book Expenses", inr(exp)],
            ["Payout", "Agent Commissions & Payouts", inr(pay)],
          ];

    const pdf = await generateFinancialStatementPdf({
      brandName: site.brandName,
      title,
      scopeLabel: colLabel,
      periodLabel: fy.label,
      columns: [{ label: "Section", width: 100 }, { label: "Particulars", width: 300 }, { label: "Amount (INR)", width: 139, align: "right" }],
      rows,
      footerRow: ["", type === "balance-sheet" ? "CLOSING CASH & BANK ASSETS" : "NET SURPLUS / (DEFICIT)", inr(type === "balance-sheet" ? opening + surplus : surplus)],
      logoBuffer,
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${type}_${fy.label.replace(/\s+/g, "_")}.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
