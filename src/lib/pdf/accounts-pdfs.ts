import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { amountToIndianWords, CASH_ISSUE_TYPE_LABELS, PAYMENT_MODE_LABELS } from "@/lib/accounts-2026";

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "â€”";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "â€”";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtInr(n: number): string {
  return `INR ${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  m: number,
  w: number,
  brandName: string,
  title: string,
  subtitle: string,
  rightText: string,
  logoBuffer?: Buffer | null
) {
  doc.roundedRect(m, 18, w, 58, 6).fill("#1e3a8a");
  if (logoBuffer) {
    try { doc.image(logoBuffer, m + 12, 27, { fit: [40, 40] }); } catch { drawAmkaPdfEmblem(doc, m + 12, 27, 40); }
  } else drawAmkaPdfEmblem(doc, m + 12, 27, 40);
  doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(7.5).text(brandName.toUpperCase(), m + 64, 24);
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(12.5).text(title.toUpperCase(), m + 64, 36, { width: w - 210, lineBreak: false, ellipsis: true });
  doc.fillColor("#dbeafe").font("Helvetica").fontSize(7.2).text(subtitle, m + 64, 54, { width: w - 210, lineBreak: false, ellipsis: true });
  doc.fillColor("#e0f2fe").font("Helvetica-Bold").fontSize(7.5).text(rightText, m + w - 148, 38, { width: 138, align: "right" });
}

export async function generateCashIssueSlipPdf(params: {
  brandName: string;
  issueVoucherNo: string;
  issueDate: Date | string;
  sourceAccountName: string;
  sourceScopeLabel: string;
  targetCollegeName: string;
  targetCollegeCode: string;
  issueType: string;
  issuedToName: string;
  paymentMode: string;
  referenceNo?: string | null;
  purpose: string;
  remarks?: string | null;
  amount: number;
  status: string;
  issuedByName: string;
  logoBuffer?: Buffer | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 30 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 30;
    const w = doc.page.width - m * 2;
    drawHeader(
      doc, m, w,
      params.brandName,
      "CASH ISSUE VOUCHER",
      `Target College: ${params.targetCollegeName} (${params.targetCollegeCode})`,
      `${params.issueVoucherNo}\n${fmtDate(params.issueDate)}`,
      params.logoBuffer
    );

    let y = 98;
    doc.roundedRect(m, y, w, 138, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    const fields: Array<[string, string]> = [
      ["Voucher No.", params.issueVoucherNo],
      ["Issue Date", fmtDate(params.issueDate)],
      ["Target College", `${params.targetCollegeName} (${params.targetCollegeCode})`],
      ["Issue Type", CASH_ISSUE_TYPE_LABELS[params.issueType] || params.issueType],
      ["Source Account (Debited)", `${params.sourceAccountName} â€” ${params.sourceScopeLabel}`],
      ["Issued To (Recipient)", params.issuedToName],
      ["Payment Mode", PAYMENT_MODE_LABELS[params.paymentMode] || params.paymentMode],
      ["Ref / Cheque No.", params.referenceNo || "â€”"],
    ];
    fields.forEach(([l, v], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const fx = m + 16 + col * (w / 2 - 8);
      const fy = y + 14 + row * 30;
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7).text(l.toUpperCase(), fx, fy);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.8).text(v, fx, fy + 9.5, { width: w / 2 - 30, lineBreak: false, ellipsis: true });
    });
    y += 156;

    // Amount Box
    doc.roundedRect(m, y, w, 68, 6).fillAndStroke("#eff6ff", "#93c5fd");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.5).text("AMOUNT ISSUED", m + 16, y + 14);
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(20).text(fmtInr(params.amount), m + 16, y + 28);
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(8.5).text(amountToIndianWords(params.amount), m + 16, y + 51, { width: w - 32 });
    y += 86;

    // Purpose
    doc.roundedRect(m, y, w, 58, 6).fillAndStroke("#ffffff", "#cbd5e1");
    doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7.2).text("PURPOSE / REMARKS", m + 14, y + 10);
    doc.fillColor("#0f172a").font("Helvetica").fontSize(9.5).text(
      `${params.purpose}${params.remarks ? `\nNote: ${params.remarks}` : ""}`,
      m + 14, y + 24, { width: w - 28, lineGap: 3 }
    );
    y += 96;

    // Signatures
    const sigW = (w - 40) / 3;
    [
      ["Receiver Signature", params.issuedToName],
      ["Issued By (Accounts)", params.issuedByName],
      ["Director / Principal Approval", "Authorized Signatory"],
    ].forEach(([lbl, sub], idx) => {
      const sx = m + idx * (sigW + 20);
      doc.moveTo(sx, y + 40).lineTo(sx + sigW, y + 40).strokeColor("#475569").lineWidth(0.7).stroke();
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.2).text(lbl, sx, y + 46, { width: sigW, align: "center" });
      doc.fillColor("#64748b").font("Helvetica").fontSize(7).text(sub, sx, y + 58, { width: sigW, align: "center" });
    });

    doc.fillColor("#94a3b8").font("Helvetica").fontSize(6.8).text(
      `AMKA EduLink ERP Â· Status: ${params.status} Â· Generated ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      m, y + 92, { width: w, align: "center" }
    );
    doc.end();
  });
}

export async function generateAccountPassbookPdf(params: {
  brandName: string;
  accountName: string;
  scopeLabel: string;
  bankDetails: string;
  periodLabel: string;
  broughtForward: number;
  totalCredit: number;
  totalDebit: number;
  closingBalance: number;
  entries: Array<{ date: string; voucherNo: string; partyName: string; particulars: string; debit: number; credit: number; runningBalance: number }>;
  logoBuffer?: Buffer | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 22 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 22;
    const w = doc.page.width - m * 2;
    drawHeader(
      doc, m, w,
      params.brandName,
      `PASSBOOK: ${params.accountName}`,
      `${params.scopeLabel}${params.bankDetails ? ` Â· ${params.bankDetails}` : ""} Â· ${params.periodLabel}`,
      `Closing: ${fmtInr(params.closingBalance)}`,
      params.logoBuffer
    );

    let y = 84;
    doc.roundedRect(m, y, w, 24, 4).fillAndStroke("#f1f5f9", "#cbd5e1");
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(7.5).text(
      `Opening / B/F: ${fmtInr(params.broughtForward)}     |     Total Receipts (Cr): ${fmtInr(params.totalCredit)}     |     Total Payments (Dr): ${fmtInr(params.totalDebit)}     |     Closing Balance: ${fmtInr(params.closingBalance)}`,
      m + 10, y + 8, { width: w - 20, align: "center" }
    );
    y += 32;

    const cols = [
      { l: "Date", w: 62 },
      { l: "Voucher No.", w: 86 },
      { l: "Party", w: 120 },
      { l: "Particulars", w: 256 },
      { l: "Debit / Out", w: 86 },
      { l: "Credit / In", w: 86 },
      { l: "Balance", w: w - 696 },
    ];
    const drawHead = () => {
      doc.rect(m, y, w, 20).fill("#0f172a");
      let x = m;
      cols.forEach((c, ci) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.6).text(c.l, x + 4, y + 6.5, { width: c.w - 8, align: ci >= 4 ? "right" : "left" });
        x += c.w;
      });
      y += 20;
    };
    drawHead();

    if (params.entries.length === 0) {
      doc.rect(m, y, w, 24).fillAndStroke("#ffffff", "#cbd5e1");
      doc.fillColor("#64748b").font("Helvetica").fontSize(7.8).text("No transactions in the selected period.", m + 10, y + 8);
    }

    params.entries.forEach((e, idx) => {
      if (y > 546) { doc.addPage(); y = 24; drawHead(); }
      doc.rect(m, y, w, 18).fillAndStroke(idx % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      [
        e.date,
        e.voucherNo,
        e.partyName,
        e.particulars,
        e.debit > 0 ? e.debit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "â€”",
        e.credit > 0 ? e.credit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "â€”",
        e.runningBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 }),
      ].forEach((v, ci) => {
        doc.fillColor(ci === 5 && e.credit > 0 ? "#166534" : "#0f172a")
          .font(ci === 6 || ci === 1 ? "Helvetica-Bold" : "Helvetica")
          .fontSize(6.3)
          .text(v, x + 4, y + 5.8, { width: cols[ci].w - 8, lineBreak: false, ellipsis: true, align: ci >= 4 ? "right" : "left" });
        x += cols[ci].w;
      });
      y += 18;
    });

    doc.end();
  });
}

export async function generateFinancialStatementPdf(params: {
  brandName: string;
  title: string;
  scopeLabel: string;
  periodLabel: string;
  columns: Array<{ label: string; width: number; align?: "left" | "right" }>;
  rows: string[][];
  footerRow?: string[];
  notes?: string;
  logoBuffer?: Buffer | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 28 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 28;
    const w = doc.page.width - m * 2;
    drawHeader(doc, m, w, params.brandName, params.title, `${params.scopeLabel} Â· ${params.periodLabel}`, fmtDate(new Date()), params.logoBuffer);

    let y = 92;
    const drawHead = () => {
      doc.rect(m, y, w, 22).fill("#0f172a");
      let x = m;
      params.columns.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.2).text(c.label, x + 5, y + 7, { width: c.width - 10, align: c.align ?? "left" });
        x += c.width;
      });
      y += 22;
    };
    drawHead();

    params.rows.forEach((r, idx) => {
      if (y > 720) { doc.addPage(); y = 28; drawHead(); }
      doc.rect(m, y, w, 19).fillAndStroke(idx % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      r.forEach((val, ci) => {
        const col = params.columns[ci];
        doc.fillColor("#0f172a").font(ci === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(7).text(val, x + 5, y + 6, { width: col.width - 10, lineBreak: false, ellipsis: true, align: col.align ?? "left" });
        x += col.width;
      });
      y += 19;
    });

    if (params.footerRow) {
      doc.rect(m, y, w, 22).fillAndStroke("#dbeafe", "#93c5fd");
      let x = m;
      params.footerRow.forEach((val, ci) => {
        const col = params.columns[ci];
        doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(7.6).text(val, x + 5, y + 7, { width: col.width - 10, align: col.align ?? "left" });
        x += col.width;
      });
      y += 28;
    }

    if (params.notes) {
      doc.fillColor("#475569").font("Helvetica").fontSize(7.5).text(params.notes, m, y + 6, { width: w });
    }

    const sigY = Math.min(760, Math.max(y + 62, 680));
    const sigW = (w - 40) / 3;
    ["Prepared By (Accountant)", "Verified By (Trustee / Director)", "Chartered Accountant (CA)"].forEach((lbl, idx) => {
      const sx = m + idx * (sigW + 20);
      doc.moveTo(sx, sigY + 26).lineTo(sx + sigW, sigY + 26).strokeColor("#475569").lineWidth(0.7).stroke();
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(7.8).text(lbl, sx, sigY + 32, { width: sigW, align: "center" });
    });

    doc.end();
  });
}

export async function generateVoucherSlipPdf(params: {
  brandName: string;
  voucherNo: string;
  txnDate: Date | string;
  direction: string;
  bookName: string;
  scopeLabel: string;
  partyName: string;
  categoryName: string;
  description: string;
  amount: number;
  logoBuffer?: Buffer | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 30 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 30;
    const w = doc.page.width - m * 2;
    const heading = params.direction === "INCOME" ? "RECEIPT VOUCHER" : params.direction === "PAYOUT" ? "PAYOUT VOUCHER" : "PAYMENT / EXPENSE VOUCHER";
    drawHeader(doc, m, w, params.brandName, heading, params.scopeLabel, `${params.voucherNo}\n${fmtDate(params.txnDate)}`, params.logoBuffer);

    let y = 100;
    doc.roundedRect(m, y, w, 108, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    [
      ["Voucher No.", params.voucherNo],
      ["Date", fmtDate(params.txnDate)],
      ["Account Book", params.bookName],
      ["Category", params.categoryName || "â€”"],
      ["Party / Name", params.partyName || "â€”"],
      ["Type", params.direction],
    ].forEach(([l, v], i) => {
      const fx = m + 16 + (i % 2) * (w / 2 - 8);
      const fy = y + 14 + Math.floor(i / 2) * 30;
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7).text(l.toUpperCase(), fx, fy);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9).text(v, fx, fy + 10, { width: w / 2 - 30, lineBreak: false, ellipsis: true });
    });
    y += 126;

    doc.roundedRect(m, y, w, 66, 6).fillAndStroke("#eff6ff", "#93c5fd");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.5).text("AMOUNT", m + 16, y + 12);
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(20).text(fmtInr(params.amount), m + 16, y + 26);
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(8.5).text(amountToIndianWords(params.amount), m + 16, y + 49, { width: w - 32 });
    y += 82;

    doc.roundedRect(m, y, w, 54, 6).fillAndStroke("#ffffff", "#cbd5e1");
    doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7.2).text("PARTICULARS / NARRATION", m + 14, y + 10);
    doc.fillColor("#0f172a").font("Helvetica").fontSize(9.5).text(params.description, m + 14, y + 24, { width: w - 28 });
    y += 100;

    const sigW = (w - 40) / 3;
    ["Prepared By", "Checked By (Accountant)", "Receiver / Director"].forEach((lbl, idx) => {
      const sx = m + idx * (sigW + 20);
      doc.moveTo(sx, y + 36).lineTo(sx + sigW, y + 36).strokeColor("#475569").lineWidth(0.7).stroke();
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8).text(lbl, sx, y + 42, { width: sigW, align: "center" });
    });

    doc.end();
  });
}
