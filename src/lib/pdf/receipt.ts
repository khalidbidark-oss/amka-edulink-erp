import PDFDocument from "pdfkit";

export interface ReceiptPdfData {
  receiptNo: string;
  issuedAt: Date;
  collegeName: string;
  collegeCode: string;
  collegeAddress: string;
  collegePhone: string;
  collegeEmail: string;
  studentName: string;
  enrollmentNo: string;
  courseName: string;
  sessionLabel: string;
  paymentMethod: string;
  referenceNo: string;
  totalAmount: number;
  isTestMode: boolean;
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

export async function generateFeeReceiptPdf(data: ReceiptPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 108).fill("#1e3a8a");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(20).text("AMKA EDULINK", 48, 30);
    doc.font("Helvetica").fontSize(11).fillColor("#bfdbfe").text(data.collegeName, 48, 56);
    doc.fontSize(9).fillColor("#dbeafe").text(
      `${data.collegeAddress}  |  ${data.collegePhone}  |  ${data.collegeEmail}`,
      48,
      74
    );

    if (data.isTestMode) {
      doc
        .roundedRect(doc.page.width - 150, 32, 102, 24, 4)
        .fill("#f59e0b");
      doc
        .fillColor("#0f172a")
        .font("Helvetica-Bold")
        .fontSize(9)
        .text("TEST RECEIPT", doc.page.width - 144, 40, { width: 90, align: "center" });
    }

    // Title & Meta
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(16).text("OFFICIAL FEE RECEIPT", 48, 132);
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#475569")
      .text(`Receipt No: ${data.receiptNo}`, 48, 158)
      .text(
        `Issued Date: ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(data.issuedAt)}`,
        320,
        158,
        { align: "right", width: 227 }
      );

    // Divider
    doc.moveTo(48, 180).lineTo(547, 180).strokeColor("#cbd5e1").lineWidth(1).stroke();

    // Student Details Card
    doc.roundedRect(48, 196, 499, 90, 6).fillAndStroke("#f8fafc", "#e2e8f0");
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(9);
    doc.text("STUDENT NAME", 64, 210);
    doc.text("ENROLLMENT NO", 300, 210);
    doc.text("PROGRAM / SESSION", 64, 248);
    doc.text("PAYMENT MODE / REF", 300, 248);

    doc.fillColor("#0f172a").font("Helvetica").fontSize(11);
    doc.text(data.studentName, 64, 224);
    doc.text(data.enrollmentNo, 300, 224);
    doc.text(`${data.courseName} (${data.sessionLabel})`, 64, 262);
    doc.text(`${data.paymentMethod}  ·  ${data.referenceNo}`, 300, 262);

    // Allocation Table Header
    let y = 316;
    doc.rect(48, y, 499, 26).fill("#eff6ff");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(9.5);
    doc.text("PARTICULARS / INSTALLMENT", 64, y + 8);
    doc.text("AMOUNT", 420, y + 8, { width: 112, align: "right" });
    y += 26;

    doc.font("Helvetica").fontSize(10).fillColor("#0f172a");
    for (const row of data.allocations) {
      doc.text(row.label, 64, y + 9, { width: 340 });
      doc.text(formatPdfINR(row.amount), 420, y + 9, { width: 112, align: "right" });
      y += 28;
      doc.moveTo(48, y).lineTo(547, y).strokeColor("#e2e8f0").lineWidth(0.75).stroke();
    }

    // Total Row
    y += 10;
    doc.rect(48, y, 499, 34).fill("#0f172a");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11);
    doc.text("TOTAL AMOUNT RECEIVED", 64, y + 11);
    doc.text(formatPdfINR(data.totalAmount), 400, y + 11, { width: 132, align: "right" });

    // Footer
    const footerY = 740;
    doc.moveTo(48, footerY).lineTo(547, footerY).strokeColor("#cbd5e1").lineWidth(0.75).stroke();
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#64748b")
      .text(
        "This is a computer-generated official fee receipt issued by Amka EduLink and does not require a physical signature.",
        48,
        footerY + 12,
        { align: "center", width: 499 }
      )
      .text(
        `${data.collegeName} (${data.collegeCode})  ·  Verify via college accounts office`,
        48,
        footerY + 26,
        { align: "center", width: 499 }
      );

    doc.end();
  });
}
