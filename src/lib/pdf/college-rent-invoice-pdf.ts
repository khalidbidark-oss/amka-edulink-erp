import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";

export interface RentInvoicePdfInput {
  invoiceNo: string;
  invoiceDate: string;
  dueDate?: string | null;
  billingPeriodLabel: string;
  paymentStatus: string;
  collegeName: string;
  collegeCode: string;
  baseAmountInr: number;
  gstAmountInr: number;
  totalAmountInr: number;
  paidAmountInr: number;
  paymentMode?: string | null;
  referenceUtr?: string | null;
  remarks?: string | null;
}

function fmt(n: number): string {
  return `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function generateCollegeRentInvoicePdfBuffer(
  input: RentInvoicePdfInput
): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 40;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: "ERP RENT INVOICE",
      subtitle: `AMKA EduLink SaaS License & ERP Rental • ${input.invoiceNo}`,
      collegeName: `${input.collegeName} (${input.collegeCode})`,
      rightBadge: input.paymentStatus,
      x,
      y: 36,
      width,
    });

    doc.roundedRect(x, y, width, 64, 6).fill("#eff6ff");
    doc.roundedRect(x, y, width, 64, 6).strokeColor("#bfdbfe").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#1e3a8a").text("TOTAL INVOICE AMOUNT", x + 14, y + 12);
    doc.font("Helvetica-Bold").fontSize(20).fillColor("#1d4ed8").text(fmt(input.totalAmountInr), x + 14, y + 28);
    doc.font("Helvetica").fontSize(8.5).fillColor("#1e40af").text(
      `Invoice Date: ${input.invoiceDate}${input.dueDate ? `  |  Due: ${input.dueDate}` : ""}`,
      x + 220,
      y + 32,
      { width: width - 234, align: "right" }
    );
    y += 78;

    const rows: Array<[string, string]> = [
      ["Invoice No.", input.invoiceNo],
      ["Client College", `${input.collegeName} (${input.collegeCode})`],
      ["Billing Period", input.billingPeriodLabel],
      ["Base ERP Rent", fmt(input.baseAmountInr)],
      ["GST Amount", fmt(input.gstAmountInr)],
      ["Total Payable", fmt(input.totalAmountInr)],
      ["Amount Paid", fmt(input.paidAmountInr)],
      ["Balance Due", fmt(Math.max(0, input.totalAmountInr - input.paidAmountInr))],
      ["Payment Mode / UTR", [input.paymentMode, input.referenceUtr].filter(Boolean).join(" • ") || "—"],
      ["Remarks", input.remarks || "—"],
    ];

    rows.forEach(([label, val], idx) => {
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 24).fill(bg);
      doc.rect(x, y, width, 24).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#475569").text(label, x + 10, y + 7, { width: 150 });
      doc.font("Helvetica").fontSize(9).fillColor("#0f172a").text(val, x + 168, y + 7, { width: width - 178 });
      y += 24;
    });

    y += 32;
    doc.font("Helvetica").fontSize(8).fillColor("#64748b").text(
      "Computer-generated ERP Subscription Invoice / Receipt issued by AMKA EduLink HQ.",
      x,
      y
    );

    doc.end();
  });
}
