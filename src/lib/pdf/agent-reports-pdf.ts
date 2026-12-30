import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";

export interface AgentReportPdfInput {
  reportType: "COURSE_WISE" | "COLLEGE_WISE";
  title: string;
  subtitle: string;
  rows: Array<{
    primaryLabel: string;
    secondaryLabel: string;
    studentCount: number;
    totalStudentFee: number;
    totalFixedPayable: number;
    totalAgentPaid: number;
    balanceDue: number;
  }>;
  totals: {
    studentCount: number;
    totalStudentFee: number;
    totalFixedPayable: number;
    totalAgentPaid: number;
    balanceDue: number;
  };
}

function fmt(n: number): string {
  return `Rs. ${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export async function generateAgentReportsPdfBuffer(input: AgentReportPdfInput): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 34 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 34;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: input.reportType === "COURSE_WISE" ? "COURSE REPORT" : "COLLEGE REPORT",
      subtitle: input.subtitle,
      x,
      y: 28,
      width,
    });

    doc.font("Helvetica-Bold").fontSize(11).fillColor("#0f172a").text(input.title, x, y);
    y += 18;

    doc.rect(x, y, width, 22).fill("#1e3a8a");
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#ffffff");
    doc.text(input.reportType === "COURSE_WISE" ? "Course / Department" : "Affiliated College", x + 8, y + 6, { width: 220 });
    doc.text("Details", x + 232, y + 6, { width: 150 });
    doc.text("Students", x + 386, y + 6, { width: 60, align: "right" });
    doc.text("Student Fee", x + 452, y + 6, { width: 85, align: "right" });
    doc.text("Fixed Payable", x + 542, y + 6, { width: 85, align: "right" });
    doc.text("Paid to AMKA", x + 632, y + 6, { width: 80, align: "right" });
    doc.text("Balance", x + 716, y + 6, { width: 52, align: "right" });
    y += 22;

    input.rows.forEach((r, idx) => {
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = 34;
      }
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 20).fill(bg);
      doc.rect(x, y, width, 20).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a").text(r.primaryLabel, x + 8, y + 6, { width: 220, ellipsis: true });
      doc.font("Helvetica").fillColor("#475569").text(r.secondaryLabel, x + 232, y + 6, { width: 150, ellipsis: true });
      doc.text(String(r.studentCount), x + 386, y + 6, { width: 60, align: "right" });
      doc.text(fmt(r.totalStudentFee), x + 452, y + 6, { width: 85, align: "right" });
      doc.text(fmt(r.totalFixedPayable), x + 542, y + 6, { width: 85, align: "right" });
      doc.fillColor("#047857").text(fmt(r.totalAgentPaid), x + 632, y + 6, { width: 80, align: "right" });
      doc.fillColor(r.balanceDue > 0 ? "#b91c1c" : "#047857").text(fmt(r.balanceDue), x + 716, y + 6, { width: 52, align: "right" });
      y += 20;
    });

    // Totals row
    doc.rect(x, y, width, 22).fill("#eff6ff");
    doc.rect(x, y, width, 22).strokeColor("#93c5fd").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#1e3a8a");
    doc.text("GRAND TOTAL", x + 8, y + 6, { width: 220 });
    doc.text(String(input.totals.studentCount), x + 386, y + 6, { width: 60, align: "right" });
    doc.text(fmt(input.totals.totalStudentFee), x + 452, y + 6, { width: 85, align: "right" });
    doc.text(fmt(input.totals.totalFixedPayable), x + 542, y + 6, { width: 85, align: "right" });
    doc.text(fmt(input.totals.totalAgentPaid), x + 632, y + 6, { width: 80, align: "right" });
    doc.text(fmt(input.totals.balanceDue), x + 716, y + 6, { width: 52, align: "right" });

    doc.end();
  });
}
