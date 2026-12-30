import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";

export interface AgentAmkaPaymentReceiptInput {
  voucherNo: string;
  paymentDate: string;
  status: string;
  agent: {
    agencyName: string;
    agentCode: string;
    agentName: string;
    phone: string;
    city: string;
  };
  studentName?: string | null;
  enrollmentNo?: string | null;
  courseName?: string | null;
  collegeName?: string | null;
  amountInr: number;
  paymentMode: string;
  referenceUtr?: string | null;
  depositAccountName: string;
  remarks?: string | null;
  recordedBy: string;
}

export async function generateAgentAmkaPaymentReceiptPdf(
  input: AgentAmkaPaymentReceiptInput
): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 40;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: "AGENT RECEIPT",
      subtitle: `Agent-to-AMKA Fixed-Rate Payment Receipt • Voucher: ${input.voucherNo}`,
      collegeName: input.collegeName ?? "AMKA EduLink HQ",
      rightBadge: input.status,
      x,
      y: 36,
      width,
    });

    // Receipt highlight card
    doc.roundedRect(x, y, width, 64, 6).fill("#ecfdf5");
    doc.roundedRect(x, y, width, 64, 6).strokeColor("#a7f3d0").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#065f46").text("AMOUNT RECEIVED BY AMKA EDULINK", x + 14, y + 12);
    doc.font("Helvetica-Bold").fontSize(20).fillColor("#047857").text(
      `Rs. ${input.amountInr.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      x + 14,
      y + 28
    );
    doc.font("Helvetica").fontSize(8.5).fillColor("#065f46").text(
      `Payment Date: ${input.paymentDate}  |  Mode: ${input.paymentMode}${input.referenceUtr ? `  |  Ref/UTR: ${input.referenceUtr}` : ""}`,
      x + 220,
      y + 34,
      { width: width - 234, align: "right" }
    );

    y += 78;

    const rows: Array<[string, string]> = [
      ["Voucher No.", input.voucherNo],
      ["Partner Agent", `${input.agent.agencyName} (${input.agent.agentCode})`],
      ["Authorized Contact", `${input.agent.agentName}${input.agent.phone ? ` • ${input.agent.phone}` : ""}${input.agent.city ? ` • ${input.agent.city}` : ""}`],
      ["Student Allocation", input.studentName ? `${input.studentName}${input.enrollmentNo ? ` (${input.enrollmentNo})` : ""}` : "General On-Account Settlement"],
      ["Course / College", [input.courseName, input.collegeName].filter(Boolean).join(" — ") || "AMKA EduLink Central Account"],
      ["Deposited Account", input.depositAccountName],
      ["Remarks", input.remarks || "—"],
      ["Recorded By", input.recordedBy],
    ];

    rows.forEach(([label, val], idx) => {
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 24).fill(bg);
      doc.rect(x, y, width, 24).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#475569").text(label, x + 10, y + 7, { width: 145 });
      doc.font("Helvetica").fontSize(9).fillColor("#0f172a").text(val, x + 165, y + 7, { width: width - 175 });
      y += 24;
    });

    y += 38;
    doc.font("Helvetica").fontSize(8).fillColor("#64748b").text(
      "This is a computer-generated official payment receipt issued by AMKA EduLink HQ.",
      x,
      y
    );

    doc.end();
  });
}
