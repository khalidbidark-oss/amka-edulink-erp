import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";
import { parseFinancialYear } from "@/lib/accounts-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "daybook").toLowerCase();
    const collegeParam = sp.get("collegeId")?.trim() || null;
    const fy = parseFinancialYear(sp.get("fy"));
    const fyStart = new Date(`${fy.startDate}T00:00:00.000Z`);
    const fyEnd = new Date(`${fy.endDate}T23:59:59.999Z`);

    if (type === "passbook") {
      const bookId = sp.get("bookId")?.trim();
      if (!bookId) return NextResponse.json({ error: "Missing bookId" }, { status: 400 });
      const book = await db.accountBook.findUnique({ where: { id: bookId } });
      if (!book) return NextResponse.json({ error: "Account not found." }, { status: 404 });
      const txns = await db.ledgerTransaction.findMany({
        where: { accountBookId: bookId, txnDate: { gte: fyStart, lte: fyEnd } },
        orderBy: [{ txnDate: "asc" }, { createdAt: "asc" }],
      });
      let bal = Number(book.openingBalance);
      const rows = txns.map((t) => {
        const amt = Number(t.amount);
        const isIn = t.direction === LedgerDirection.INCOME;
        bal = Math.round((bal + (isIn ? amt : -amt)) * 100) / 100;
        return {
          date: t.txnDate.toISOString().slice(0, 10),
          voucherNo: t.voucherNo || "",
          party: t.partyName || "",
          particulars: t.description,
          debit: isIn ? 0 : amt,
          credit: isIn ? amt : 0,
          balance: bal,
        };
      });
      const buf = await buildExcelBuffer(
        `Passbook ${book.name.slice(0, 18)}`,
        [
          { header: "Date", key: "date", width: 13 },
          { header: "Voucher No.", key: "voucherNo", width: 18 },
          { header: "Party", key: "party", width: 24 },
          { header: "Particulars", key: "particulars", width: 38 },
          { header: "Debit (Out)", key: "debit", width: 14 },
          { header: "Credit (In)", key: "credit", width: 14 },
          { header: "Running Balance", key: "balance", width: 16 },
        ],
        rows
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Passbook_${book.name.replace(/\W+/g, "_")}.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (type === "cash-issues") {
      const issues = await db.collegeCashIssue.findMany({
        where: collegeParam && collegeParam !== "ALL" && collegeParam !== "HQ" ? { targetCollegeId: collegeParam } : {},
        orderBy: [{ issueDate: "desc" }],
        include: { targetCollege: { select: { name: true, code: true } }, sourceAccount: { select: { name: true } } },
      });
      const buf = await buildExcelBuffer(
        "College Cash Issues",
        [
          { header: "Voucher No.", key: "vno", width: 18 },
          { header: "Date", key: "date", width: 13 },
          { header: "Target College", key: "college", width: 28 },
          { header: "Issue Type", key: "type", width: 22 },
          { header: "Source Account", key: "source", width: 24 },
          { header: "Issued To", key: "to", width: 22 },
          { header: "Mode", key: "mode", width: 12 },
          { header: "Amount (INR)", key: "amount", width: 14 },
          { header: "Settled", key: "settled", width: 12 },
          { header: "Returned", key: "returned", width: 12 },
          { header: "Status", key: "status", width: 14 },
          { header: "Purpose", key: "purpose", width: 32 },
        ],
        issues.map((i) => ({
          vno: i.issueVoucherNo,
          date: i.issueDate.toISOString().slice(0, 10),
          college: `${i.targetCollege.name} (${i.targetCollege.code})`,
          type: i.issueType,
          source: i.sourceAccount.name,
          to: i.issuedToName,
          mode: i.paymentMode,
          amount: Number(i.amount),
          settled: Number(i.settledAmount),
          returned: Number(i.returnedCashAmount),
          status: i.status,
          purpose: i.purpose,
        }))
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="College_Cash_Issues.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const where =
      collegeParam === "HQ"
        ? { accountBook: { isTrustHq: true } }
        : buildCollegeWhere(ctx, collegeParam && collegeParam !== "ALL" ? collegeParam : null);

    const txns = await db.ledgerTransaction.findMany({
      where: { ...where, txnDate: { gte: fyStart, lte: fyEnd } },
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
      include: {
        college: { select: { name: true, code: true } },
        accountBook: { select: { name: true, bookType: true, isTrustHq: true } },
        category: { select: { name: true } },
      },
    });

    const buffer = await buildExcelBuffer(
      `Accounts ${fy.label}`,
      [
        { header: "Date", key: "date", width: 13 },
        { header: "Voucher No.", key: "voucherNo", width: 18 },
        { header: "Scope / College", key: "college", width: 26 },
        { header: "Account Book", key: "book", width: 22 },
        { header: "Type", key: "direction", width: 12 },
        { header: "Party", key: "party", width: 22 },
        { header: "Category", key: "category", width: 18 },
        { header: "Description", key: "description", width: 38 },
        { header: "Amount (INR)", key: "amount", width: 15 },
      ],
      txns.map((t) => ({
        date: t.txnDate.toISOString().slice(0, 10),
        voucherNo: t.voucherNo || "",
        college: t.accountBook.isTrustHq ? "AMKA EduLink HQ" : `${t.college.name} (${t.college.code})`,
        book: t.accountBook.name,
        direction: t.direction,
        party: t.partyName || "",
        category: t.category?.name ?? t.referenceType ?? "",
        description: t.description,
        amount: Number(t.amount),
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-accounts-${fy.label.replace(/\s+/g, "_")}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
