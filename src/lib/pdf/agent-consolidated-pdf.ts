import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";
import type { ConsolidatedReportResult } from "@/lib/agent-consolidated-data";

function fmt(n: number): string {
  return `Rs.${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export async function generateConsolidated3LedgerPdfBuffer(
  data: ConsolidatedReportResult
): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 28 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 28;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: "3-LEDGER REPORT",
      subtitle: "Consolidated Student -> Agent -> AMKA -> College Financial Control Report",
      x,
      y: 22,
      width,
    });

    // KPI Summary Row
    doc.roundedRect(x, y, width, 34, 5).fill("#f8fafc");
    doc.roundedRect(x, y, width, 34, 5).strokeColor("#cbd5e1").lineWidth(0.6).stroke();
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#0f172a").text(
      `L1 Quoted: ${fmt(data.kpis.studentFeeQuoted)}  |  L1 Collected: ${fmt(data.kpis.collectedFromStudents)}  |  L2 AMKA Rate: ${fmt(data.kpis.totalAgreedAmkaRate)}  |  L2 Paid: ${fmt(data.kpis.agentPaidToAmka)}  |  L3 College Rate: ${fmt(data.kpis.totalAgreedCollegeRate)}  |  L3 Paid: ${fmt(data.kpis.amkaPaidToColleges)}  |  Gross Margin: ${fmt(data.kpis.amkaGrossMargin)}`,
      x + 10,
      y + 12,
      { width: width - 20 }
    );
    y += 42;

    doc.rect(x, y, width, 20).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(7).fillColor("#ffffff");
    doc.text("Student / Ref", x + 4, y + 6, { width: 115 });
    doc.text("Agent", x + 121, y + 6, { width: 78 });
    doc.text("College / Course", x + 201, y + 6, { width: 125 });
    doc.text("Quoted", x + 328, y + 6, { width: 52, align: "right" });
    doc.text("L1 Coll.", x + 382, y + 6, { width: 52, align: "right" });
    doc.text("AMKA Rate", x + 436, y + 6, { width: 55, align: "right" });
    doc.text("L2 Paid", x + 493, y + 6, { width: 52, align: "right" });
    doc.text("Col. Rate", x + 547, y + 6, { width: 55, align: "right" });
    doc.text("L3 Paid", x + 604, y + 6, { width: 52, align: "right" });
    doc.text("Col. Due", x + 658, y + 6, { width: 52, align: "right" });
    doc.text("Margin", x + 712, y + 6, { width: 58, align: "right" });
    y += 20;

    data.rows.forEach((r, idx) => {
      if (y > doc.page.height - 46) {
        doc.addPage();
        y = 28;
      }
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 18).fill(bg);
      doc.rect(x, y, width, 18).strokeColor("#e2e8f0").lineWidth(0.4).stroke();
      doc.font("Helvetica").fontSize(6.8).fillColor("#0f172a");
      doc.text(`${r.studentName} (${r.enrollmentOrRef})`, x + 4, y + 5, { width: 115, ellipsis: true });
      doc.text(`${r.agencyName} (${r.agentCode})`, x + 121, y + 5, { width: 78, ellipsis: true });
      doc.text(`${r.collegeName} · ${r.courseName}`, x + 201, y + 5, { width: 125, ellipsis: true });
      doc.text(fmt(r.studentQuotedFee), x + 328, y + 5, { width: 52, align: "right" });
      doc.text(fmt(r.studentCollected), x + 382, y + 5, { width: 52, align: "right" });
      doc.text(fmt(r.agreedAmkaRate), x + 436, y + 5, { width: 55, align: "right" });
      doc.text(fmt(r.amkaReceived), x + 493, y + 5, { width: 52, align: "right" });
      doc.text(fmt(r.agreedCollegeRate), x + 547, y + 5, { width: 55, align: "right" });
      doc.text(fmt(r.collegePaid), x + 604, y + 5, { width: 52, align: "right" });
      doc.text(fmt(r.collegePending), x + 658, y + 5, { width: 52, align: "right" });
      doc.font("Helvetica-Bold").fillColor(r.amkaGrossMargin >= 0 ? "#047857" : "#b91c1c").text(fmt(r.amkaGrossMargin), x + 712, y + 5, { width: 58, align: "right" });
      y += 18;
    });

    doc.end();
  });
}
