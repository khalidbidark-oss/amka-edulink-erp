import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";

export interface StudentPaymentTimelinePdfInput {
  studentName: string;
  enrollmentNo: string;
  collegeName: string;
  courseName: string;
  currentYear: number;
  sessionLabel: string;
  sourceLabel: string;
  totalFee: number;
  totalPaid: number;
  balanceDue: number;
  payments: Array<{
    slNo: number;
    paymentDateIst: string;
    receiptNo: string;
    feeHead: string;
    paymentMode: string;
    referenceNo: string;
    accountName: string;
    amountPaid: number;
    runningBalance: number;
    collectedBy: string;
  }>;
}

function fmt(n: number): string {
  return `Rs. ${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export async function generateStudentPaymentReportPdfBuffer(
  input: StudentPaymentTimelinePdfInput
): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 32 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 32;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: "FEE TIMELINE",
      subtitle: `Student Fee Payment History • ${input.studentName} (${input.enrollmentNo})`,
      collegeName: input.collegeName,
      x,
      y: 26,
      width,
    });

    // Summary strip
    doc.roundedRect(x, y, width, 42, 6).fill("#f8fafc");
    doc.roundedRect(x, y, width, 42, 6).strokeColor("#cbd5e1").lineWidth(0.7).stroke();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0f172a").text(
      `${input.studentName} (${input.enrollmentNo})  •  ${input.courseName} (Year ${input.currentYear})  •  ${input.sessionLabel}`,
      x + 10,
      y + 8
    );
    doc.font("Helvetica").fontSize(8).fillColor("#475569").text(
      `Admission Source: ${input.sourceLabel}    |    Total Fee: ${fmt(input.totalFee)}    |    Total Paid: ${fmt(input.totalPaid)}    |    Balance Due: ${fmt(input.balanceDue)}`,
      x + 10,
      y + 23
    );

    y += 52;

    // Table header
    doc.rect(x, y, width, 20).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#ffffff");
    doc.text("#", x + 6, y + 6, { width: 20 });
    doc.text("Date & Time (IST)", x + 28, y + 6, { width: 92 });
    doc.text("Receipt No.", x + 124, y + 6, { width: 88 });
    doc.text("Fee Head / Year", x + 216, y + 6, { width: 135 });
    doc.text("Mode & Ref/UTR", x + 355, y + 6, { width: 110 });
    doc.text("Account", x + 469, y + 6, { width: 95 });
    doc.text("Paid (Rs.)", x + 568, y + 6, { width: 65, align: "right" });
    doc.text("Balance (Rs.)", x + 637, y + 6, { width: 68, align: "right" });
    doc.text("Collected By", x + 710, y + 6, { width: 64 });
    y += 20;

    if (input.payments.length === 0) {
      doc.rect(x, y, width, 24).fill("#ffffff");
      doc.font("Helvetica-Oblique").fontSize(8.5).fillColor("#64748b").text("No fee payments recorded yet for this student.", x + 10, y + 7);
    } else {
      input.payments.forEach((p, idx) => {
        if (y > doc.page.height - 50) {
          doc.addPage();
          y = 32;
        }
        const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
        doc.rect(x, y, width, 19).fill(bg);
        doc.rect(x, y, width, 19).strokeColor("#e2e8f0").lineWidth(0.4).stroke();
        doc.font("Helvetica").fontSize(7.5).fillColor("#334155");
        doc.text(String(p.slNo), x + 6, y + 5, { width: 20 });
        doc.text(p.paymentDateIst, x + 28, y + 5, { width: 92, ellipsis: true });
        doc.font("Helvetica-Bold").fillColor("#0f172a").text(p.receiptNo, x + 124, y + 5, { width: 88, ellipsis: true });
        doc.font("Helvetica").fillColor("#334155").text(p.feeHead, x + 216, y + 5, { width: 135, ellipsis: true });
        doc.text(`${p.paymentMode}${p.referenceNo ? ` (${p.referenceNo})` : ""}`, x + 355, y + 5, { width: 110, ellipsis: true });
        doc.text(p.accountName, x + 469, y + 5, { width: 95, ellipsis: true });
        doc.font("Helvetica-Bold").fillColor("#047857").text(fmt(p.amountPaid), x + 568, y + 5, { width: 65, align: "right" });
        doc.font("Helvetica").fillColor(p.runningBalance > 0 ? "#b45309" : "#047857").text(fmt(p.runningBalance), x + 637, y + 5, { width: 68, align: "right" });
        doc.fillColor("#475569").text(p.collectedBy, x + 710, y + 5, { width: 64, ellipsis: true });
        y += 19;
      });
    }

    doc.end();
  });
}
