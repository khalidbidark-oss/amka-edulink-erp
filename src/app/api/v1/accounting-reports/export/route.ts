import { NextRequest, NextResponse } from "next/server";
import PDFDocument from "pdfkit";
import { handleApiError } from "@/lib/api-response";
import { resolveAccountingReportContext } from "@/lib/accounting-reports-auth";
import { drawOfficialPdfHeader, getOfficialPdfBranding } from "@/lib/pdf/officialHeader";
import { buildExcelBuffer } from "@/lib/excel";
import {
  getBalanceSheet,
  getCashFlowStatement,
  getGeneralLedger,
  getInstitutionBreakdown,
  getProfitAndLoss,
  getStudentFeeOutstandingAging,
  getTrialBalance,
} from "@/lib/accounting-reports";

export const dynamic = "force-dynamic";

function inr(n: number): string {
  return `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function pdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

export async function GET(req: NextRequest) {
  try {
    const resolved = await resolveAccountingReportContext(req);
    if ("error" in resolved) return resolved.error;

    const { filter, reportType } = resolved;
    const format = (req.nextUrl.searchParams.get("format") || "pdf").toLowerCase();
    const collegeIdForBranding =
      filter.collegeId && filter.collegeId !== "CONSOLIDATED" ? filter.collegeId : null;

    if (format === "xlsx" || format === "excel") {
      let buf: Buffer;
      let filename = `amka-${reportType}.xlsx`;

      if (reportType === "trial-balance") {
        const tb = await getTrialBalance(filter);
        buf = await buildExcelBuffer(
          "Trial Balance",
          [
            { header: "Code", key: "code", width: 12 },
            { header: "Ledger Name", key: "name", width: 34 },
            { header: "Group", key: "group", width: 14 },
            { header: "Opening Dr", key: "openingDebit", width: 16 },
            { header: "Opening Cr", key: "openingCredit", width: 16 },
            { header: "Period Dr", key: "periodDebit", width: 16 },
            { header: "Period Cr", key: "periodCredit", width: 16 },
            { header: "Closing Dr", key: "closingDebit", width: 16 },
            { header: "Closing Cr", key: "closingCredit", width: 16 },
          ],
          tb.rows
        );
      } else if (reportType === "pnl" || reportType === "profit-and-loss") {
        const pnl = await getProfitAndLoss(filter);
        const rows = [
          ...pnl.income.map((r) => ({ section: "INCOME", code: r.code, name: r.name, amount: r.amount })),
          ...pnl.expenses.map((r) => ({ section: "EXPENSE", code: r.code, name: r.name, amount: r.amount })),
          { section: "SUMMARY", code: "-", name: `Net ${pnl.totals.status}`, amount: pnl.totals.netSurplus },
        ];
        buf = await buildExcelBuffer(
          "Profit & Loss",
          [
            { header: "Section", key: "section", width: 14 },
            { header: "Code", key: "code", width: 12 },
            { header: "Account Head", key: "name", width: 36 },
            { header: "Amount (INR)", key: "amount", width: 18 },
          ],
          rows
        );
      } else if (reportType === "balance-sheet") {
        const bs = await getBalanceSheet(filter);
        const rows = [
          ...bs.assets.map((r) => ({ section: "ASSET", code: r.code, name: r.name, amount: r.amount })),
          ...bs.liabilities.map((r) => ({ section: "LIABILITY", code: r.code, name: r.name, amount: r.amount })),
          ...bs.equity.map((r) => ({ section: "EQUITY", code: r.code, name: r.name, amount: r.amount })),
        ];
        buf = await buildExcelBuffer(
          "Balance Sheet",
          [
            { header: "Section", key: "section", width: 14 },
            { header: "Code", key: "code", width: 12 },
            { header: "Account Head", key: "name", width: 36 },
            { header: "Amount (INR)", key: "amount", width: 18 },
          ],
          rows
        );
      } else if (reportType === "general-ledger") {
        const gl = await getGeneralLedger(filter);
        buf = await buildExcelBuffer(
          "General Ledger",
          [
            { header: "Date", key: "voucherDate", width: 14 },
            { header: "Voucher No", key: "voucherNo", width: 20 },
            { header: "Type", key: "voucherType", width: 14 },
            { header: "Narration", key: "narration", width: 42 },
            { header: "Debit (INR)", key: "debit", width: 16 },
            { header: "Credit (INR)", key: "credit", width: 16 },
            { header: "Balance (INR)", key: "runningBalance", width: 16 },
            { header: "Dr/Cr", key: "runningDrCr", width: 10 },
          ],
          gl.entries
        );
      } else if (reportType === "student-aging") {
        const aging = await getStudentFeeOutstandingAging(filter);
        buf = await buildExcelBuffer(
          "Student Fee Aging",
          [
            { header: "Reg No", key: "registrationNo", width: 18 },
            { header: "Student Name", key: "fullName", width: 28 },
            { header: "College", key: "collegeName", width: 28 },
            { header: "Total Fee (INR)", key: "totalFee", width: 16 },
            { header: "Paid (INR)", key: "paidFee", width: 16 },
            { header: "Pending (INR)", key: "pendingFee", width: 16 },
            { header: "Age (Days)", key: "ageDays", width: 12 },
            { header: "Bucket", key: "bucket", width: 12 },
          ],
          aging.rows
        );
      } else {
        const breakdown = await getInstitutionBreakdown(filter);
        buf = await buildExcelBuffer(
          "Institution Breakdown",
          [
            { header: "College", key: "collegeName", width: 32 },
            { header: "Code", key: "collegeCode", width: 14 },
            { header: "Income (INR)", key: "income", width: 16 },
            { header: "Expenses (INR)", key: "expenses", width: 16 },
            { header: "Net Surplus (INR)", key: "netSurplus", width: 16 },
            { header: "Cash & Bank (INR)", key: "cashAndBank", width: 16 },
            { header: "Receivable (INR)", key: "studentReceivable", width: 16 },
          ],
          breakdown.rows
        );
      }

      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // PDF Export via officialHeader.ts
    const branding = await getOfficialPdfBranding(collegeIdForBranding);
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const titleMap: Record<string, string> = {
      "trial-balance": "TRIAL BALANCE",
      pnl: "INCOME & EXPENDITURE (P&L)",
      "profit-and-loss": "INCOME & EXPENDITURE (P&L)",
      "balance-sheet": "BALANCE SHEET",
      "cash-flow": "CASH FLOW STATEMENT",
      "general-ledger": "GENERAL LEDGER",
      "student-aging": "STUDENT FEE AGING",
      "college-breakdown": "INSTITUTION BREAKDOWN",
    };

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: titleMap[reportType] || "FINANCIAL REPORT",
      rightBadge: filter.collegeId && filter.collegeId !== "CONSOLIDATED" ? "College Scope" : "Consolidated HQ",
    });

    doc.font("Helvetica").fontSize(8.5).fillColor("#475569").text(
      `Generated: ${new Date().toISOString().slice(0, 10)}   |   Inter-Entity Elimination: ${filter.eliminateInterEntity ? "ON" : "OFF"}`,
      40,
      y
    );
    y += 18;

    const ensureSpace = (needed = 24) => {
      if (y + needed > doc.page.height - 45) {
        doc.addPage();
        y = 40;
      }
    };

    if (reportType === "trial-balance") {
      const tb = await getTrialBalance(filter);
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0f172a");
      doc.text("Code", 40, y, { width: 50 });
      doc.text("Ledger Account", 95, y, { width: 200 });
      doc.text("Closing Debit", 310, y, { width: 100, align: "right" });
      doc.text("Closing Credit", 420, y, { width: 115, align: "right" });
      y += 14;
      doc.moveTo(40, y).lineTo(555, y).strokeColor("#cbd5e1").stroke();
      y += 6;

      doc.font("Helvetica").fontSize(8);
      for (const r of tb.rows) {
        ensureSpace(16);
        doc.fillColor("#0f172a").text(r.code, 40, y, { width: 50 });
        doc.text(r.name, 95, y, { width: 200, ellipsis: true });
        doc.text(r.closingDebit > 0 ? inr(r.closingDebit) : "-", 310, y, { width: 100, align: "right" });
        doc.text(r.closingCredit > 0 ? inr(r.closingCredit) : "-", 420, y, { width: 115, align: "right" });
        y += 14;
      }
      y += 6;
      doc.moveTo(40, y).lineTo(555, y).strokeColor("#0f172a").stroke();
      y += 6;
      doc.font("Helvetica-Bold").fontSize(9);
      doc.text("TOTAL", 95, y, { width: 200 });
      doc.text(inr(tb.totals.closingDebit), 310, y, { width: 100, align: "right" });
      doc.text(inr(tb.totals.closingCredit), 420, y, { width: 115, align: "right" });
    } else if (reportType === "pnl" || reportType === "profit-and-loss") {
      const pnl = await getProfitAndLoss(filter);
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#047857").text("INCOME", 40, y);
      y += 16;
      doc.font("Helvetica").fontSize(8.5).fillColor("#0f172a");
      for (const r of pnl.income) {
        ensureSpace(16);
        doc.text(`${r.code} - ${r.name}`, 50, y, { width: 340 });
        doc.text(inr(r.amount), 400, y, { width: 140, align: "right" });
        y += 14;
      }
      doc.font("Helvetica-Bold").text(`Total Income: ${inr(pnl.totals.totalIncome)}`, 50, y + 4);
      y += 24;

      doc.font("Helvetica-Bold").fontSize(10).fillColor("#b45309").text("EXPENSES", 40, y);
      y += 16;
      doc.font("Helvetica").fontSize(8.5).fillColor("#0f172a");
      for (const r of pnl.expenses) {
        ensureSpace(16);
        doc.text(`${r.code} - ${r.name}`, 50, y, { width: 340 });
        doc.text(inr(r.amount), 400, y, { width: 140, align: "right" });
        y += 14;
      }
      doc.font("Helvetica-Bold").text(`Total Expenses: ${inr(pnl.totals.totalExpense)}`, 50, y + 4);
      y += 22;
      doc.fontSize(10).fillColor("#1e3a8a").text(`Net ${pnl.totals.status}: ${inr(pnl.totals.netSurplus)}`, 40, y);
    } else if (reportType === "balance-sheet") {
      const bs = await getBalanceSheet(filter);
      const printSection = (title: string, rows: Array<{ code: string; name: string; amount: number }>, totalLabel: string, totalVal: number) => {
        ensureSpace(30);
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#1e3a8a").text(title, 40, y);
        y += 15;
        doc.font("Helvetica").fontSize(8.5).fillColor("#0f172a");
        for (const r of rows) {
          ensureSpace(16);
          doc.text(`${r.code} - ${r.name}`, 50, y, { width: 340 });
          doc.text(inr(r.amount), 400, y, { width: 140, align: "right" });
          y += 14;
        }
        doc.font("Helvetica-Bold").text(`${totalLabel}: ${inr(totalVal)}`, 50, y + 2);
        y += 22;
      };
      printSection("ASSETS", bs.assets, "Total Assets", bs.totals.totalAssets);
      printSection("LIABILITIES", bs.liabilities, "Total Liabilities", bs.totals.totalLiabilities);
      printSection("EQUITY & SURPLUS", bs.equity, "Total Liabilities & Equity", bs.totals.totalLiabilitiesAndEquity);
    } else if (reportType === "cash-flow") {
      const cf = await getCashFlowStatement(filter);
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a");
      doc.text(`Operating Net: ${inr(cf.operating.net)} (In: ${inr(cf.operating.inflows)}, Out: ${inr(cf.operating.outflows)})`, 40, y);
      y += 18;
      doc.text(`Investing Net: ${inr(cf.investing.net)}`, 40, y);
      y += 18;
      doc.text(`Financing Net: ${inr(cf.financing.net)}`, 40, y);
      y += 24;
      doc.fillColor("#1e3a8a").text(`Opening Cash & Bank: ${inr(cf.summary.openingCash)}`, 40, y);
      y += 16;
      doc.text(`Net Change in Cash: ${inr(cf.summary.netChangeInCash)}`, 40, y);
      y += 16;
      doc.text(`Closing Cash & Bank: ${inr(cf.summary.closingCash)}`, 40, y);
    } else if (reportType === "general-ledger") {
      const gl = await getGeneralLedger(filter);
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text(
        `Account: ${gl.selectedAccount ? `${gl.selectedAccount.code} - ${gl.selectedAccount.name}` : "N/A"}`,
        40,
        y
      );
      y += 14;
      doc.font("Helvetica").fontSize(8.5).text(
        `Opening: ${inr(gl.openingBalance.amount)} ${gl.openingBalance.drCr}   |   Closing: ${inr(gl.closingBalance.amount)} ${gl.closingBalance.drCr}`,
        40,
        y
      );
      y += 18;
      for (const e of gl.entries.slice(0, 120)) {
        ensureSpace(16);
        doc.fontSize(8).text(`${e.voucherDate}  ${e.voucherNo}  ${e.narration}`, 40, y, { width: 320, ellipsis: true });
        doc.text(e.debit > 0 ? inr(e.debit) : "-", 365, y, { width: 85, align: "right" });
        doc.text(e.credit > 0 ? inr(e.credit) : "-", 455, y, { width: 85, align: "right" });
        y += 14;
      }
    } else if (reportType === "student-aging") {
      const aging = await getStudentFeeOutstandingAging(filter);
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#0f172a").text(
        `Total Pending: ${inr(aging.summary.totalPending)} (${aging.summary.studentCount} students)`,
        40,
        y
      );
      y += 18;
      doc.font("Helvetica").fontSize(8);
      for (const r of aging.rows.slice(0, 120)) {
        ensureSpace(16);
        doc.text(`${r.registrationNo} - ${r.fullName}`, 40, y, { width: 220, ellipsis: true });
        doc.text(r.bucket, 270, y, { width: 60 });
        doc.text(inr(r.pendingFee), 390, y, { width: 150, align: "right" });
        y += 14;
      }
    } else {
      const breakdown = await getInstitutionBreakdown(filter);
      doc.font("Helvetica").fontSize(8.5).fillColor("#0f172a");
      for (const r of breakdown.rows) {
        ensureSpace(16);
        doc.text(`${r.collegeName} (${r.collegeCode})`, 40, y, { width: 220, ellipsis: true });
        doc.text(`Inc: ${inr(r.income)}`, 265, y, { width: 95, align: "right" });
        doc.text(`Exp: ${inr(r.expenses)}`, 365, y, { width: 90, align: "right" });
        doc.text(`Net: ${inr(r.netSurplus)}`, 460, y, { width: 90, align: "right" });
        y += 14;
      }
    }

    const pdfBytes = await pdfBuffer(doc);
    return new NextResponse(new Uint8Array(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="amka-${reportType}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
