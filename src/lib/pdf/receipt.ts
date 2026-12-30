import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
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
  customLogoBuffer?: Buffer | null;
  allocations: Array<{
    label: string;
    amount: number;
  }>;
}

function formatPdfINR(amount: number): string {
  return `Rs. ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function drawVectorScissors(doc: PDFKit.PDFDocument, cx: number, cy: number) {
  doc.save();
  doc.strokeColor("#475569").lineWidth(0.9);
  // Two finger rings
  doc.circle(cx - 5, cy - 2.6, 2).stroke();
  doc.circle(cx - 5, cy + 2.6, 2).stroke();
  // Crossing blades
  doc.moveTo(cx - 3.3, cy - 1.5).lineTo(cx + 5.5, cy + 3).stroke();
  doc.moveTo(cx - 3.3, cy + 1.5).lineTo(cx + 5.5, cy - 3).stroke();
  doc.restore();
}

function compactAllocations(
  allocations: Array<{ label: string; amount: number }>
): Array<{ label: string; amount: number }> {
  if (allocations.length <= 6) return allocations;
  const firstFive = allocations.slice(0, 5);
  const rest = allocations.slice(5);
  const restTotal = Math.round(rest.reduce((s, r) => s + r.amount, 0) * 100) / 100;
  return [
    ...firstFive,
    { label: `Other Fee Heads (+${rest.length} more)`, amount: restTotal },
  ];
}

function drawReceiptHalf(
  doc: PDFKit.PDFDocument,
  data: ReceiptPdfData,
  variant: "STUDENT" | "COLLEGE",
  topY: number
) {
  const isStudent = variant === "STUDENT";
  const left = 24;
  const width = doc.page.width - 48; // 547.28pt on A4 (595.28pt)
  const height = 382; // Both halves + cut strip fit tightly in 841.89pt

  // Outer receipt border card
  doc.roundedRect(left, topY, width, height, 6).fillAndStroke("#ffffff", "#cbd5e1");

  // Header strip (clipped to top corners)
  const hdrH = 56;
  doc.save();
  doc.roundedRect(left, topY, width, height, 6).clip();
  doc.rect(left, topY, width, hdrH).fill(isStudent ? "#1e3a8a" : "#0f294a");
  doc.restore();

  // Logo (custom uploaded PNG/JPG or AMKA vector emblem)
  const logoX = left + 12;
  const logoY = topY + 10;
  const logoSize = 36;
  let drewCustomLogo = false;
  if (data.customLogoBuffer && data.customLogoBuffer.length > 0) {
    try {
      doc.roundedRect(logoX - 1, logoY - 1, logoSize + 2, logoSize + 2, 6).fill("#ffffff");
      doc.image(data.customLogoBuffer, logoX + 1, logoY + 1, {
        fit: [logoSize - 2, logoSize - 2],
        align: "center",
        valign: "center",
      });
      drewCustomLogo = true;
    } catch {
      drewCustomLogo = false;
    }
  }
  if (!drewCustomLogo) {
    drawAmkaPdfEmblem(doc, logoX, logoY, logoSize);
  }

  // Brand + College details
  const titleX = left + 56;
  const maxHeaderTextW = width - 190;
  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(13.5)
    .text("AMKA EDULINK", titleX, topY + 9, {
      width: maxHeaderTextW,
      lineBreak: false,
      ellipsis: true,
    });
  doc
    .font("Helvetica-Bold")
    .fontSize(8.3)
    .fillColor("#bfdbfe")
    .text(data.collegeName, titleX, topY + 25.5, {
      width: maxHeaderTextW,
      lineBreak: false,
      ellipsis: true,
    });
  const contactLine = [
    data.collegeAddress,
    data.collegePhone ? `Ph/WA: ${data.collegePhone}` : "",
    data.collegeEmail,
  ]
    .filter(Boolean)
    .join("  |  ");
  doc
    .font("Helvetica")
    .fontSize(6.6)
    .fillColor("#dbeafe")
    .text(contactLine, titleX, topY + 38.5, {
      width: maxHeaderTextW + 12,
      lineBreak: false,
      ellipsis: true,
    });

  // Distinct Copy Label Pill (Top-Right)
  const pillW = 108;
  const pillH = 22;
  const pillX = left + width - pillW - 12;
  const pillY = topY + 17;
  doc
    .roundedRect(pillX, pillY, pillW, pillH, 4)
    .fillAndStroke(isStudent ? "#dbeafe" : "#fef3c7", isStudent ? "#93c5fd" : "#fcd34d");
  doc
    .fillColor(isStudent ? "#1e3a8a" : "#92400e")
    .font("Helvetica-Bold")
    .fontSize(8)
    .text(isStudent ? "STUDENT COPY" : "COLLEGE COPY", pillX, pillY + 7, {
      width: pillW,
      align: "center",
      lineBreak: false,
    });

  // Metadata bar
  let y = topY + hdrH + 8;
  doc
    .fillColor("#0f172a")
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .text("OFFICIAL FEE RECEIPT", left + 14, y, { lineBreak: false });
  doc
    .fillColor(isStudent ? "#1e3a8a" : "#92400e")
    .font("Helvetica-Bold")
    .fontSize(8)
    .text(`Receipt No: ${data.receiptNo}`, left + 142, y + 1, {
      width: 210,
      lineBreak: false,
      ellipsis: true,
    });

  const dateFormatted = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(data.issuedAt);
  doc
    .fillColor("#334155")
    .font("Helvetica")
    .fontSize(7.6)
    .text(`Date: ${dateFormatted}  |  Session: ${data.sessionLabel}`, left + width - 205, y + 1, {
      width: 191,
      align: "right",
      lineBreak: false,
    });

  y += 17;
  doc
    .moveTo(left + 12, y)
    .lineTo(left + width - 12, y)
    .strokeColor("#e2e8f0")
    .lineWidth(0.7)
    .stroke();
  y += 7;

  // Student & Payment details grid box
  const infoH = 61;
  const halfW = (width - 24) / 2;
  const col2X = left + 22 + halfW;
  doc.roundedRect(left + 12, y, width - 24, infoH, 4).fillAndStroke("#f8fafc", "#e2e8f0");

  doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.2);
  doc.text("STUDENT NAME / FATHER'S NAME", left + 20, y + 6, { lineBreak: false });
  doc.text("STUDENT ID / COURSE", col2X, y + 6, { lineBreak: false });
  doc.text("PAYMENT MODE & REF / UTR NO.", left + 20, y + 35, { lineBreak: false });
  doc.text("COLLEGE / RECEIVED BY", col2X, y + 35, { lineBreak: false });

  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8);
  doc.text(data.studentName, left + 20, y + 14.5, {
    width: halfW - 14,
    lineBreak: false,
    ellipsis: true,
  });
  doc.font("Helvetica").fontSize(6.5).fillColor("#475569");
  doc.text(
    data.fatherName ? `S/o / D/o: ${data.fatherName}` : `ID: ${data.enrollmentNo}`,
    left + 20,
    y + 24,
    { width: halfW - 14, lineBreak: false, ellipsis: true }
  );

  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(7.6);
  doc.text(`${data.enrollmentNo}`, col2X, y + 14.5, {
    width: halfW - 18,
    lineBreak: false,
    ellipsis: true,
  });
  doc.font("Helvetica").fontSize(6.5).fillColor("#475569");
  doc.text(data.courseName, col2X, y + 24, {
    width: halfW - 18,
    lineBreak: false,
    ellipsis: true,
  });

  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(7.5);
  doc.text(`${data.paymentMethod}  Â·  Ref: ${data.referenceNo}`, left + 20, y + 43.5, {
    width: halfW - 14,
    lineBreak: false,
    ellipsis: true,
  });
  doc.font("Helvetica").fontSize(7.2).fillColor("#334155");
  doc.text(
    `${data.collegeCode}  Â·  By: ${data.receivedByName || "Accounts Office"}`,
    col2X,
    y + 43.5,
    { width: halfW - 18, lineBreak: false, ellipsis: true }
  );

  y += infoH + 7;

  // Fee Particulars table
  const tableX = left + 12;
  const tableW = width - 24;
  doc.rect(tableX, y, tableW, 17).fill(isStudent ? "#eff6ff" : "#f1f5f9");
  doc
    .fillColor(isStudent ? "#1e3a8a" : "#0f172a")
    .font("Helvetica-Bold")
    .fontSize(7.2);
  doc.text("FEE HEAD / PARTICULARS", tableX + 8, y + 5, { lineBreak: false });
  doc.text("AMOUNT (INR)", tableX + tableW - 118, y + 5, {
    width: 110,
    align: "right",
    lineBreak: false,
  });
  y += 17;

  const shownRows = compactAllocations(data.allocations);
  const dense = shownRows.length >= 4;
  const rowH = dense ? 10.5 : 14.5;
  doc.font("Helvetica").fontSize(dense ? 6.5 : 7.4).fillColor("#0f172a");
  for (const row of shownRows) {
    doc.text(row.label, tableX + 8, y + (dense ? 2.2 : 3.6), {
      width: tableW - 134,
      lineBreak: false,
      ellipsis: true,
    });
    doc.text(formatPdfINR(row.amount), tableX + tableW - 118, y + (dense ? 2.2 : 3.6), {
      width: 110,
      align: "right",
      lineBreak: false,
    });
    y += rowH;
    doc
      .moveTo(tableX, y)
      .lineTo(tableX + tableW, y)
      .strokeColor("#e2e8f0")
      .lineWidth(0.5)
      .stroke();
  }

  // Reserve consistent space up to Amount Paid banner (keeps both halves strictly on 1 A4 page)
  const bannerY = Math.max(y + 4, topY + 216);
  doc.rect(tableX, bannerY, tableW, 23).fill("#0f172a");
  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(8.5)
    .text("AMOUNT PAID NOW", tableX + 8, bannerY + 7, { lineBreak: false });
  doc.text(formatPdfINR(data.totalAmount), tableX + tableW - 150, bannerY + 7, {
    width: 142,
    align: "right",
    lineBreak: false,
  });

  // Amount in Indian Words
  const wordsY = bannerY + 28;
  doc
    .fillColor("#1e293b")
    .font("Helvetica-Bold")
    .fontSize(7.1)
    .text("Amount in Words: ", tableX + 4, wordsY, { continued: true })
    .font("Helvetica")
    .text(amountToIndianWords(data.totalAmount), {
      width: tableW - 8,
      lineBreak: false,
      ellipsis: true,
    });

  // 4-Column Compact Balance Strip
  const balY = wordsY + 13;
  const balH = 34;
  const cellW = tableW / 4;
  doc.roundedRect(tableX, balY, tableW, balH, 4).fillAndStroke("#f8fafc", "#cbd5e1");
  for (let i = 1; i < 4; i++) {
    doc
      .moveTo(tableX + cellW * i, balY)
      .lineTo(tableX + cellW * i, balY + balH)
      .strokeColor("#cbd5e1")
      .lineWidth(0.5)
      .stroke();
  }

  const netFeeText = data.totalNetFee !== undefined ? formatPdfINR(data.totalNetFee) : "â€”";
  const paidNowText = formatPdfINR(data.totalAmount);
  const totalPaidText =
    data.totalPaidTillDate !== undefined ? formatPdfINR(data.totalPaidTillDate) : "â€”";
  const balVal = data.remainingBalance;
  const balText =
    balVal === undefined
      ? "â€”"
      : balVal <= 0.01
        ? "PAID IN FULL"
        : formatPdfINR(balVal);

  const cells = [
    { label: "TOTAL NET FEE", val: netFeeText, color: "#0f172a" },
    { label: "PAID NOW", val: paidNowText, color: "#1d4ed8" },
    { label: "TOTAL PAID TILL DATE", val: totalPaidText, color: "#047857" },
    {
      label: "REMAINING BALANCE",
      val: balText,
      color: balVal !== undefined && balVal <= 0.01 ? "#047857" : "#b45309",
    },
  ];
  cells.forEach((c, idx) => {
    const cx = tableX + idx * cellW;
    doc
      .fillColor("#64748b")
      .font("Helvetica-Bold")
      .fontSize(5.7)
      .text(c.label, cx + 4, balY + 7, {
        width: cellW - 8,
        align: "center",
        lineBreak: false,
      });
    doc
      .fillColor(c.color)
      .font("Helvetica-Bold")
      .fontSize(7.8)
      .text(c.val, cx + 4, balY + 18, {
        width: cellW - 8,
        align: "center",
        lineBreak: false,
        ellipsis: true,
      });
  });

  // Remarks / Void Reason single-line slot
  const noteY = balY + balH + 5;
  if (data.voidReason) {
    doc
      .fillColor("#b91c1c")
      .font("Helvetica-Bold")
      .fontSize(6.6)
      .text(`Status Note (${data.status}): ${data.voidReason}`, tableX + 2, noteY, {
        width: tableW - 4,
        lineBreak: false,
        ellipsis: true,
      });
  } else if (data.remarks) {
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(6.6)
      .text(`Remarks: ${data.remarks}`, tableX + 2, noteY, {
        width: tableW - 4,
        lineBreak: false,
        ellipsis: true,
      });
  }

  // Diagonal Watermark if VOIDED / REFUNDED
  if (data.status === "VOIDED" || data.status === "REFUNDED") {
    const mark = data.status === "REFUNDED" ? "REFUNDED / CANCELLED" : "CANCELLED / VOID";
    doc.save();
    doc.translate(left + width / 2, topY + height / 2 - 2);
    doc.rotate(-18);
    doc
      .fillColor("#dc2626")
      .opacity(0.16)
      .font("Helvetica-Bold")
      .fontSize(30)
      .text(mark, -200, -16, { width: 400, align: "center", lineBreak: false });
    doc.restore();
  }

  // Signatures & Footer anchored neatly at bottom of card
  const sigY = topY + height - 38;
  doc
    .moveTo(left + 18, sigY)
    .lineTo(left + 178, sigY)
    .strokeColor("#94a3b8")
    .lineWidth(0.7)
    .stroke();
  doc
    .moveTo(left + width - 208, sigY)
    .lineTo(left + width - 18, sigY)
    .strokeColor("#94a3b8")
    .lineWidth(0.7)
    .stroke();

  doc
    .fillColor("#334155")
    .font("Helvetica-Bold")
    .fontSize(6.5)
    .text("Student / Depositor Signature", left + 18, sigY + 4, {
      width: 160,
      align: "center",
      lineBreak: false,
    });
  doc.text("Cashier / Authorized Signatory (with Seal)", left + width - 208, sigY + 4, {
    width: 190,
    align: "center",
    lineBreak: false,
  });
  doc
    .fillColor("#64748b")
    .font("Helvetica")
    .fontSize(5.9)
    .text(`Received By: ${data.receivedByName || "Accounts Office"}`, left + width - 208, sigY + 13, {
      width: 190,
      align: "center",
      lineBreak: false,
      ellipsis: true,
    });

  // Compact footer disclaimer
  doc
    .font("Helvetica-Oblique")
    .fontSize(5.9)
    .fillColor("#64748b")
    .text(
      `Subject to realization in case of Cheque/Online Transfer.  Â·  AMKA EduLink Official Fee Receipt (${data.collegeCode})`,
      left + 12,
      topY + height - 13,
      { width: width - 24, align: "center", lineBreak: false }
    );
}

/**
 * Generates a strict 1-page A4 Portrait (210mm x 297mm) PDF containing BOTH:
 * - Top Half: STUDENT COPY
 * - Middle: Dashed Cut Line with vector scissors icon ("Cut Here")
 * - Bottom Half: COLLEGE COPY
 */
export async function generateFeeReceiptPdf(data: ReceiptPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: true });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Top Half â€” STUDENT COPY (y: 20 -> 402)
    drawReceiptHalf(doc, data, "STUDENT", 20);

    // Center Dashed Cut Line (exact vertical midpoint: y = 421)
    const cutY = 421;
    doc.save();
    doc
      .moveTo(18, cutY)
      .lineTo(doc.page.width - 18, cutY)
      .dash(5, { space: 4 })
      .strokeColor("#64748b")
      .lineWidth(0.8)
      .stroke();
    doc.restore();

    // Centered white badge over dashed line with vector scissors + "Cut Here"
    const labelW = 80;
    const labelX = (doc.page.width - labelW) / 2;
    doc.rect(labelX, cutY - 7, labelW, 14).fill("#ffffff");
    drawVectorScissors(doc, labelX + 19, cutY);
    doc
      .fillColor("#475569")
      .font("Helvetica-Bold")
      .fontSize(6.8)
      .text("CUT HERE", labelX + 29, cutY - 2.6, {
        width: 48,
        align: "left",
        lineBreak: false,
      });

    // Bottom Half â€” COLLEGE COPY (y: 440 -> 822)
    drawReceiptHalf(doc, data, "COLLEGE", 440);

    doc.end();
  });
}
