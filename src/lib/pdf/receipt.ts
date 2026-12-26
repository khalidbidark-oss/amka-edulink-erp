import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/logo-emblem";
import { amountToIndianWords } from "@/lib/pdf/number-to-words";

export interface ReceiptPdfData {
  receiptNo: string;
  issuedAt: Date;
  collegeName: string;
  collegeCode: string;
  collegeAddress: string;
  collegePhone: string;
  collegeEmail: string;
  studentName: string;
  fatherName?: string | null;
  enrollmentNo: string;
  courseName: string;
  sessionLabel: string;
  feeTitle?: string;
  paymentMethod: string;
  referenceNo: string;
  receivedByName?: string | null;
  remarks?: string | null;
  status?: string;
  voidReason?: string | null;
  totalAmount: number;
  totalNetFee?: number;
  totalPaidTillDate?: number;
  remainingBalance?: number;
  isTestMode: boolean;
  copyMode?: "single" | "both";
  allocations: Array<{
    label: string;
    amount: number;
  }>;
}

function formatPdfINR(amount: number): string {
  return `INR ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function drawReceiptCopy(
  doc: PDFKit.PDFDocument,
  data: ReceiptPdfData,
  copyLabel: string,
  topY: number,
  compact: boolean
) {
  const left = 36;
  const width = doc.page.width - 72;
  const height = compact ? 378 : 742;

  doc.roundedRect(left, topY, width, height, 6).fillAndStroke("#ffffff", "#cbd5e1");

  // Header strip
  const hdrH = compact ? 54 : 84;
  doc.save();
  doc.roundedRect(left, topY, width, height, 6).clip();
  doc.rect(left, topY, width, hdrH).fill("#1e3a8a");
  doc.restore();

  drawAmkaPdfEmblem(doc, left + 14, topY + (compact ? 10 : 18), compact ? 34 : 46);
  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(compact ? 14 : 18)
    .text("AMKA EDULINK", left + (compact ? 56 : 70), topY + (compact ? 10 : 18));
  doc
    .font("Helvetica")
    .fontSize(compact ? 8.5 : 10)
    .fillColor("#bfdbfe")
    .text(data.collegeName, left + (compact ? 56 : 70), topY + (compact ? 27 : 40), {
      width: 320,
    });
  if (!compact) {
    doc
      .fontSize(8)
      .fillColor("#dbeafe")
      .text(
        `${data.collegeAddress}  |  ${data.collegePhone}  |  ${data.collegeEmail}`,
        left + 70,
        topY + 56,
        { width: 340 }
      );
  }

  // Copy Label Pill
  doc.roundedRect(left + width - 118, topY + (compact ? 14 : 24), 104, 22, 4).fill("#dbeafe");
  doc
    .fillColor("#1e3a8a")
    .font("Helvetica-Bold")
    .fontSize(8)
    .text(copyLabel, left + width - 118, topY + (compact ? 21 : 31), {
      width: 104,
      align: "center",
    });

  // Watermark if VOIDED or REFUNDED
  if (data.status === "VOIDED" || data.status === "REFUNDED") {
    doc.save();
    doc
      .fillColor("#dc2626")
      .opacity(0.18)
      .font("Helvetica-Bold")
      .fontSize(compact ? 38 : 64)
      .text(data.status, left, topY + height / 2 - 20, { width, align: "center" });
    doc.restore();
  }

  let y = topY + hdrH + (compact ? 10 : 18);

  // Meta bar
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(compact ? 11 : 14).text("OFFICIAL FEE RECEIPT", left + 16, y);
  doc
    .font("Helvetica-Bold")
    .fontSize(compact ? 8.5 : 10)
    .fillColor("#1e3a8a")
    .text(`Receipt No: ${data.receiptNo}`, left + 16, y + (compact ? 15 : 22));
  doc
    .font("Helvetica")
    .fontSize(compact ? 8.5 : 9.5)
    .fillColor("#475569")
    .text(
      `Date: ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(data.issuedAt)}`,
      left + width - 190,
      y + (compact ? 15 : 22),
      { width: 174, align: "right" }
    );

  y += compact ? 32 : 44;
  doc.moveTo(left + 14, y).lineTo(left + width - 14, y).strokeColor("#e2e8f0").lineWidth(0.75).stroke();
  y += compact ? 8 : 14;

  // Student info box
  const infoH = compact ? 64 : 88;
  doc.roundedRect(left + 14, y, width - 28, infoH, 5).fillAndStroke("#f8fafc", "#e2e8f0");
  const col2 = left + width / 2 + 6;
  doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(compact ? 6.8 : 7.8);
  doc.text("STUDENT NAME / FATHER NAME", left + 24, y + 8);
  doc.text("ENROLLMENT / COURSE", col2, y + 8);
  doc.text("PAYMENT MODE / REF NO.", left + 24, y + (compact ? 35 : 46));
  doc.text("SESSION / RECEIVED BY", col2, y + (compact ? 35 : 46));

  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(compact ? 8.5 : 10);
  doc.text(
    `${data.studentName}${data.fatherName ? ` (S/o / D/o ${data.fatherName})` : ""}`,
    left + 24,
    y + (compact ? 17 : 20),
    { width: width / 2 - 28 }
  );
  doc.text(`${data.enrollmentNo} · ${data.courseName}`, col2, y + (compact ? 17 : 20), {
    width: width / 2 - 28,
  });
  doc.font("Helvetica").fontSize(compact ? 8.5 : 9.5);
  doc.text(`${data.paymentMethod}  ·  ${data.referenceNo}`, left + 24, y + (compact ? 45 : 58), {
    width: width / 2 - 28,
  });
  doc.text(
    `${data.sessionLabel}  ·  ${data.receivedByName || "Accounts Office"}`,
    col2,
    y + (compact ? 45 : 58),
    { width: width / 2 - 28 }
  );

  y += infoH + (compact ? 8 : 16);

  // Particulars table
  doc.rect(left + 14, y, width - 28, compact ? 20 : 24).fill("#eff6ff");
  doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(compact ? 7.8 : 9);
  doc.text("FEE PARTICULARS", left + 24, y + (compact ? 6 : 7));
  doc.text("AMOUNT (INR)", left + width - 140, y + (compact ? 6 : 7), { width: 116, align: "right" });
  y += compact ? 20 : 24;

  const shownAllocs = compact ? data.allocations.slice(0, 3) : data.allocations;
  doc.font("Helvetica").fontSize(compact ? 8.2 : 9.5).fillColor("#0f172a");
  for (const row of shownAllocs) {
    doc.text(row.label, left + 24, y + (compact ? 4 : 7), { width: width - 180 });
    doc.text(formatPdfINR(row.amount), left + width - 140, y + (compact ? 4 : 7), {
      width: 116,
      align: "right",
    });
    y += compact ? 18 : 24;
    doc.moveTo(left + 14, y).lineTo(left + width - 14, y).strokeColor("#e2e8f0").lineWidth(0.6).stroke();
  }

  // Amount Paid banner
  y += compact ? 6 : 12;
  doc.rect(left + 14, y, width - 28, compact ? 26 : 34).fill("#0f172a");
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(compact ? 9 : 11);
  doc.text("AMOUNT PAID NOW", left + 24, y + (compact ? 8 : 11));
  doc.text(formatPdfINR(data.totalAmount), left + width - 170, y + (compact ? 8 : 11), {
    width: 146,
    align: "right",
  });
  y += compact ? 30 : 42;

  // Amount in Indian Words
  doc
    .fillColor("#334155")
    .font("Helvetica-Bold")
    .fontSize(compact ? 7.8 : 9)
    .text("In Words: ", left + 18, y, { continued: true })
    .font("Helvetica")
    .text(amountToIndianWords(data.totalAmount), { width: width - 36 });
  y += compact ? 15 : 22;

  // Balance summary
  if (
    data.totalNetFee !== undefined &&
    data.totalPaidTillDate !== undefined &&
    data.remainingBalance !== undefined
  ) {
    const sumH = compact ? 42 : 66;
    doc.roundedRect(left + 14, y, width - 28, sumH, 5).fillAndStroke("#f8fafc", "#cbd5e1");
    doc.font("Helvetica").fontSize(compact ? 7.8 : 9.2).fillColor("#475569");
    doc.text(
      `Total Fee: ${formatPdfINR(data.totalNetFee)}`,
      left + 24,
      y + (compact ? 9 : 14)
    );
    doc.fillColor("#047857").font("Helvetica-Bold").text(
      `Paid Till Date: ${formatPdfINR(data.totalPaidTillDate)}`,
      left + width / 2 - 60,
      y + (compact ? 9 : 14)
    );
    doc.fillColor(data.remainingBalance <= 0.01 ? "#047857" : "#b45309").text(
      data.remainingBalance <= 0.01
        ? "Balance: PAID IN FULL"
        : `Balance Due: ${formatPdfINR(data.remainingBalance)}`,
      left + 24,
      y + (compact ? 24 : 38)
    );
    y += sumH + (compact ? 6 : 12);
  }

  if (data.remarks) {
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(compact ? 7.2 : 8.5)
      .text(`Remarks: ${data.remarks}`, left + 18, y, { width: width - 36 });
  }
  if (data.voidReason) {
    doc
      .fillColor("#b91c1c")
      .font("Helvetica-Bold")
      .fontSize(compact ? 7.2 : 8.5)
      .text(`${data.status} Reason: ${data.voidReason}`, left + 18, y + (compact ? 11 : 14));
  }

  // Signature area anchored at bottom of card
  const sigY = topY + height - (compact ? 42 : 70);
  doc.moveTo(left + 24, sigY).lineTo(left + 165, sigY).strokeColor("#94a3b8").lineWidth(0.75).stroke();
  doc.moveTo(left + width - 175, sigY).lineTo(left + width - 24, sigY).strokeColor("#94a3b8").lineWidth(0.75).stroke();
  doc.fillColor("#64748b").font("Helvetica").fontSize(compact ? 7 : 8.5);
  doc.text(`Received By: ${data.receivedByName || "Accounts Desk"}`, left + 24, sigY + 5);
  doc.text("Authorized Signatory & Seal", left + width - 175, sigY + 5, { width: 151, align: "center" });
  doc
    .fontSize(compact ? 6.5 : 7.5)
    .fillColor("#94a3b8")
    .text(
      `AMKA EduLink Official Receipt · ${data.collegeName} (${data.collegeCode})`,
      left + 14,
      topY + height - 16,
      { width: width - 28, align: "center" }
    );
}

export async function generateFeeReceiptPdf(data: ReceiptPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    if (data.copyMode === "both") {
      drawReceiptCopy(doc, data, "OFFICE COPY", 28, true);
      // Dashed cut line
      doc.save();
      doc
        .moveTo(30, 421)
        .lineTo(doc.page.width - 30, 421)
        .dash(5, { space: 4 })
        .strokeColor("#94a3b8")
        .lineWidth(0.8)
        .stroke();
      doc.restore();
      drawReceiptCopy(doc, data, "STUDENT COPY", 436, true);
    } else {
      drawReceiptCopy(doc, data, "STUDENT COPY", 42, false);
    }

    doc.end();
  });
}
