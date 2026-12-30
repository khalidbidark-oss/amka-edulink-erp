import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";

export interface AgentStudentReceiptPdfInput {
  receiptNo: string;
  paymentDate: string;
  status: string;
  agent: {
    agencyName: string;
    agentCode: string;
    agentName: string;
    phone: string;
  };
  studentName: string;
  enrollmentOrRef: string;
  courseName: string;
  collegeName?: string | null;
  amountInr: number;
  paymentMode: string;
  referenceUtr?: string | null;
  remarks?: string | null;
  recordedBy: string;
}

export async function generateAgentStudentReceiptPdfBuffer(
  input: AgentStudentReceiptPdfInput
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
      documentTitle: "FEE RECEIPT",
      subtitle: `Partner Agent Student Fee Receipt • ${input.receiptNo}`,
      collegeName: input.collegeName || `${input.agent.agencyName} (${input.agent.agentCode})`,
      rightBadge: input.status,
      x,
      y: 36,
      width,
    });

    doc.roundedRect(x, y, width, 62, 6).fill("#eff6ff");
    doc.roundedRect(x, y, width, 62, 6).strokeColor("#bfdbfe").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#1e3a8a").text("AMOUNT RECEIVED FROM STUDENT", x + 14, y + 12);
    doc.font("Helvetica-Bold").fontSize(20).fillColor("#1d4ed8").text(
      `Rs. ${input.amountInr.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      x + 14,
      y + 27
    );
    doc.font("Helvetica").fontSize(8.5).fillColor("#1e40af").text(
      `Date: ${input.paymentDate}  |  Mode: ${input.paymentMode}${input.referenceUtr ? `  |  Ref: ${input.referenceUtr}` : ""}`,
      x + 220,
      y + 32,
      { width: width - 234, align: "right" }
    );
    y += 76;

    const rows: Array<[string, string]> = [
      ["Receipt No.", input.receiptNo],
      ["Student Name", `${input.studentName} (${input.enrollmentOrRef})`],
      ["Course", input.courseName || "—"],
      ["Collected By Agency", `${input.agent.agencyName} (${input.agent.agentCode}) • ${input.agent.agentName}`],
      ["Remarks", input.remarks || "—"],
      ["Recorded By", input.recordedBy],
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
      "Note: This receipt acknowledges fee collected by the Partner Agent towards student admission.",
      x,
      y
    );

    doc.end();
  });
}
