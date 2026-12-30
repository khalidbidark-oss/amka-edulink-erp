import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { amountToIndianWords } from "@/lib/accounts-2026";

export interface PayslipPdfData {
  brandName?: string;
  collegeName: string;
  collegeCode: string;
  monthYear: string;
  runStatus?: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  designation: string;
  bankName?: string | null;
  bankAccountNo?: string | null;
  bankIfsc?: string | null;
  panNumber?: string | null;
  uanNumber?: string | null;
  esiNumber?: string | null;
  workingDays: number;
  presentDays?: number;
  paidLeaveDays?: number;
  halfDays?: number;
  payableDays?: number;
  unpaidLeaveDays: number;
  basicPay?: number;
  hra?: number;
  da?: number;
  conveyance?: number;
  specialAllowance?: number;
  bonus?: number;
  grossSalary: number;
  leaveDeduction: number;
  pfDeduction: number;
  esiDeduction: number;
  ptDeduction?: number;
  tdsDeduction: number;
  advanceEmi?: number;
  employerPf?: number;
  employerEsi?: number;
  netSalary: number;
  remarks?: string | null;
  logoBuffer?: Buffer | null;
}

function inr(v: number) {
  return `INR ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0)}`;
}

export async function generatePayslipPdf(data: PayslipPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 36;
    const w = doc.page.width - m * 2;

    // Header band
    doc.roundedRect(m, 28, w, 68, 6).fill("#1e3a8a");
    if (data.logoBuffer) {
      try { doc.image(data.logoBuffer, m + 14, 40, { fit: [44, 44] }); } catch { drawAmkaPdfEmblem(doc, m + 14, 40, 44); }
    } else drawAmkaPdfEmblem(doc, m + 14, 40, 44);
    doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(7.5).text((data.brandName || "AMKA EDULINK").toUpperCase(), m + 70, 38);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(13).text(data.collegeName.toUpperCase(), m + 70, 50, { width: w - 210, lineBreak: false, ellipsis: true });
    doc.fillColor("#dbeafe").font("Helvetica").fontSize(8.2).text(`SALARY PAYSLIP â€” ${data.monthYear.toUpperCase()}`, m + 70, 68);
    doc.fillColor("#bfdbfe").font("Helvetica-Bold").fontSize(7.5).text(`Status: ${data.runStatus || "GENERATED"}\nCode: ${data.collegeCode}`, m + w - 135, 50, { width: 123, align: "right" });

    // Employee & Statutory Details
    let y = 112;
    doc.roundedRect(m, y, w, 108, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    const maskedAcc = data.bankAccountNo ? (data.bankAccountNo.length > 4 ? `â€¢â€¢â€¢â€¢${data.bankAccountNo.slice(-4)}` : data.bankAccountNo) : "â€”";
    const info: Array<[string, string]> = [
      ["Employee Name", data.employeeName],
      ["Employee Code", data.employeeCode],
      ["Designation / Dept", `${data.designation} Â· ${data.department}`],
      ["Bank & A/C No.", data.bankName ? `${data.bankName} (${maskedAcc})` : maskedAcc],
      ["IFSC Code", data.bankIfsc || "â€”"],
      ["PAN Number", data.panNumber || "â€”"],
      ["UAN (EPF)", data.uanNumber || "â€”"],
      ["ESI Number", data.esiNumber || "â€”"],
    ];
    info.forEach(([l, v], i) => {
      const fx = m + 14 + (i % 2) * (w / 2 - 4);
      const fy = y + 11 + Math.floor(i / 2) * 24;
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.6).text(l.toUpperCase(), fx, fy);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.2).text(v, fx, fy + 8, { width: w / 2 - 26, lineBreak: false, ellipsis: true });
    });
    y += 120;

    // Attendance Strip
    const payable = data.payableDays ?? Math.max(0, data.workingDays - data.unpaidLeaveDays);
    const boxW = (w - 24) / 5;
    [
      ["Working Days", String(data.workingDays)],
      ["Present", String(data.presentDays ?? payable)],
      ["Paid Leave", String(data.paidLeaveDays ?? 0)],
      ["LOP Days", String(data.unpaidLeaveDays)],
      ["Payable Days", String(payable)],
    ].forEach(([l, v], i) => {
      const bx = m + i * (boxW + 6);
      doc.roundedRect(bx, y, boxW, 38, 4).fillAndStroke("#eff6ff", "#bfdbfe");
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(6.5).text(l.toUpperCase(), bx, y + 7, { width: boxW, align: "center" });
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(11).text(v, bx, y + 18, { width: boxW, align: "center" });
    });
    y += 52;

    // 2-Column Earnings vs Deductions Table
    const earnings: Array<[string, number]> = [
      ["Basic Pay", data.basicPay ?? data.grossSalary],
      ["House Rent Allowance (HRA)", data.hra ?? 0],
      ["Dearness Allowance (DA)", data.da ?? 0],
      ["Conveyance Allowance", data.conveyance ?? 0],
      ["Special Allowance", data.specialAllowance ?? 0],
      ["Bonus / Incentives", data.bonus ?? 0],
    ];
    const deductions: Array<[string, number]> = [
      ["Loss of Pay (LOP)", data.leaveDeduction],
      ["Employee EPF (12%)", data.pfDeduction],
      ["Employee ESI (0.75%)", data.esiDeduction],
      ["Professional Tax (PT)", data.ptDeduction ?? 0],
      ["Income Tax (TDS)", data.tdsDeduction],
      ["Staff Advance EMI", data.advanceEmi ?? 0],
    ];
    const totalDed = deductions.reduce((s, d) => s + (d[1] || 0), 0);

    const halfW = w / 2;
    doc.rect(m, y, halfW, 22).fill("#065f46");
    doc.rect(m + halfW, y, halfW, 22).fill("#991b1b");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8);
    doc.text("EARNINGS", m + 10, y + 7);
    doc.text("AMOUNT", m + halfW - 92, y + 7, { width: 82, align: "right" });
    doc.text("DEDUCTIONS", m + halfW + 10, y + 7);
    doc.text("AMOUNT", m + w - 92, y + 7, { width: 82, align: "right" });
    y += 22;

    earnings.forEach((e, i) => {
      const d = deductions[i];
      doc.rect(m, y, halfW, 22).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      doc.rect(m + halfW, y, halfW, 22).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      doc.fillColor("#0f172a").font("Helvetica").fontSize(8);
      doc.text(e[0], m + 10, y + 7, { width: halfW - 95, lineBreak: false });
      doc.text(inr(e[1]), m + halfW - 96, y + 7, { width: 86, align: "right" });
      doc.text(d[0], m + halfW + 10, y + 7, { width: halfW - 95, lineBreak: false });
      doc.text(inr(d[1]), m + w - 96, y + 7, { width: 86, align: "right" });
      y += 22;
    });

    // Totals row
    doc.rect(m, y, halfW, 24).fillAndStroke("#ecfdf5", "#86efac");
    doc.rect(m + halfW, y, halfW, 24).fillAndStroke("#fef2f2", "#fca5a5");
    doc.fillColor("#065f46").font("Helvetica-Bold").fontSize(8.5);
    doc.text("GROSS EARNINGS", m + 10, y + 7.5);
    doc.text(inr(data.grossSalary), m + halfW - 98, y + 7.5, { width: 88, align: "right" });
    doc.fillColor("#991b1b");
    doc.text("TOTAL DEDUCTIONS", m + halfW + 10, y + 7.5);
    doc.text(inr(totalDed), m + w - 98, y + 7.5, { width: 88, align: "right" });
    y += 38;

    // Net Salary Band + Words
    doc.roundedRect(m, y, w, 58, 6).fill("#0f172a");
    doc.fillColor("#93c5fd").font("Helvetica-Bold").fontSize(8).text("NET SALARY PAYABLE (TAKE-HOME)", m + 16, y + 11);
    doc.fillColor("#34d399").font("Helvetica-Bold").fontSize(18).text(inr(data.netSalary), m + w - 210, y + 11, { width: 194, align: "right" });
    doc.fillColor("#e2e8f0").font("Helvetica-Bold").fontSize(8.2).text(amountToIndianWords(data.netSalary), m + 16, y + 36, { width: w - 32 });
    y += 72;

    // Employer CTC Contributions Box
    if ((data.employerPf ?? 0) > 0 || (data.employerEsi ?? 0) > 0) {
      doc.roundedRect(m, y, w, 40, 5).fillAndStroke("#f1f5f9", "#cbd5e1");
      doc.fillColor("#334155").font("Helvetica-Bold").fontSize(7.4).text("EMPLOYER STATUTORY CONTRIBUTIONS (CTC COMPONENT â€” NOT DEDUCTED FROM TAKE-HOME):", m + 12, y + 9);
      doc.fillColor("#0f172a").font("Helvetica").fontSize(8).text(
        `Employer EPF (12%): ${inr(data.employerPf ?? 0)}     |     Employer ESI (3.25%): ${inr(data.employerEsi ?? 0)}     |     Total Monthly CTC: ${inr(data.grossSalary + (data.employerPf ?? 0) + (data.employerEsi ?? 0))}`,
        m + 12, y + 22
      );
      y += 54;
    }

    if (data.remarks) {
      doc.fillColor("#475569").font("Helvetica").fontSize(8).text(`Remarks: ${data.remarks}`, m, y);
      y += 20;
    }

    const sigY = 700;
    const sigW = (w - 40) / 3;
    ["Employee Signature", "Accounts & HR Officer", "Principal / Director Seal"].forEach((lbl, idx) => {
      const sx = m + idx * (sigW + 20);
      doc.moveTo(sx, sigY + 26).lineTo(sx + sigW, sigY + 26).strokeColor("#475569").lineWidth(0.7).stroke();
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8).text(lbl, sx, sigY + 32, { width: sigW, align: "center" });
    });

    doc.font("Helvetica").fontSize(7).fillColor("#94a3b8").text(
      `System-generated confidential payslip via ${data.brandName || "AMKA EduLink"} ERP Â· Generated ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      m, 770, { align: "center", width: w }
    );
    doc.end();
  });
}
