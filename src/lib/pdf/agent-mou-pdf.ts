import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";
import type { MouFeeInclusionItem } from "@/lib/agent-fixed-rates";

export interface AgentMouPdfInput {
  mouNumber: string;
  status: string;
  sessionLabel: string;
  effectiveFrom: string;
  validUntil: string;
  agent: {
    agencyName: string;
    agentCode: string;
    agentName: string;
    phone: string;
    email: string;
    city: string;
    panNumber?: string | null;
  };
  fixedRates: Array<{
    department: string;
    courseName: string;
    courseCode: string;
    year1RateInr: number;
    subsequentYearRateInr: number | null;
    totalPackageRateInr: number | null;
    remarks?: string | null;
  }>;
  feeInclusions: MouFeeInclusionItem[];
  termsAndConditions: string;
}

function formatInr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "—";
  return `Rs. ${amount.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export async function generateAgentMouPdfBuffer(input: AgentMouPdfInput): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 38 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 38;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: "PARTNER MoU",
      subtitle: `Memorandum of Understanding • ${input.mouNumber} • Session: ${input.sessionLabel}`,
      rightBadge: input.status,
      x,
      y: 34,
      width,
    });

    // Party 1 & Party 2 summary box
    doc.roundedRect(x, y, width, 84, 6).fill("#f8fafc");
    doc.roundedRect(x, y, width, 84, 6).strokeColor("#cbd5e1").lineWidth(0.75).stroke();

    const colW = width / 2 - 14;
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#1e3a8a").text("PARTY 1 — FIRST PARTY (CENTRAL HUB)", x + 10, y + 8, { width: colW });
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text(branding.brandName || "AMKA EduLink HQ", x + 10, y + 21, { width: colW });
    doc.font("Helvetica").fontSize(8).fillColor("#475569").text(
      [branding.officeAddress, branding.cityState, branding.phone ? `Ph: ${branding.phone}` : "", branding.email].filter(Boolean).join("\n"),
      x + 10,
      y + 34,
      { width: colW }
    );

    const rightX = x + width / 2 + 6;
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#1e3a8a").text("PARTY 2 — PARTNER AGENT", rightX, y + 8, { width: colW });
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text(`${input.agent.agencyName} (${input.agent.agentCode})`, rightX, y + 21, { width: colW });
    doc.font("Helvetica").fontSize(8).fillColor("#475569").text(
      [
        `Authorized Rep: ${input.agent.agentName}`,
        `City: ${input.agent.city || "—"} | Ph: ${input.agent.phone || "—"}`,
        `Email: ${input.agent.email || "—"}`,
        `Effective: ${input.effectiveFrom || "Immediate"} to ${input.validUntil || "End of Session"}`,
      ].join("\n"),
      rightX,
      y + 34,
      { width: colW }
    );

    y += 96;

    // Schedule A: Course-Wise Fixed Net Rate Table
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a").text("SCHEDULE A — COURSE-WISE FIXED NET RATE (PAYABLE TO AMKA EDULINK)", x, y);
    y += 15;

    doc.rect(x, y, width, 20).fill("#1e3a8a");
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff");
    doc.text("Payable To", x + 6, y + 6, { width: 70 });
    doc.text("Department", x + 78, y + 6, { width: 82 });
    doc.text("Course Name", x + 162, y + 6, { width: 155 });
    doc.text("1st Year Rate", x + 320, y + 6, { width: 65, align: "right" });
    doc.text("2nd-4th Yr/Yr", x + 388, y + 6, { width: 62, align: "right" });
    doc.text("Total Package", x + 452, y + 6, { width: 62, align: "right" });
    y += 20;

    if (input.fixedRates.length === 0) {
      doc.rect(x, y, width, 22).fill("#f8fafc");
      doc.font("Helvetica-Oblique").fontSize(8.5).fillColor("#64748b").text("No course-wise fixed rates configured yet for this session.", x + 8, y + 6);
      y += 22;
    } else {
      input.fixedRates.forEach((rate, idx) => {
        if (y > doc.page.height - 140) {
          doc.addPage();
          y = 40;
        }
        const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
        doc.rect(x, y, width, 20).fill(bg);
        doc.rect(x, y, width, 20).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#1e40af").text("AMKA EduLink", x + 6, y + 6, { width: 70 });
        doc.font("Helvetica").fontSize(8).fillColor("#334155");
        doc.text(rate.department || "—", x + 78, y + 6, { width: 82, ellipsis: true });
        doc.font("Helvetica-Bold").fillColor("#0f172a").text(`${rate.courseName} (${rate.courseCode})`, x + 162, y + 6, { width: 155, ellipsis: true });
        doc.font("Helvetica-Bold").fillColor("#047857").text(formatInr(rate.year1RateInr), x + 320, y + 6, { width: 65, align: "right" });
        doc.font("Helvetica").fillColor("#334155").text(formatInr(rate.subsequentYearRateInr), x + 388, y + 6, { width: 62, align: "right" });
        doc.text(formatInr(rate.totalPackageRateInr), x + 452, y + 6, { width: 62, align: "right" });
        y += 20;
      });
    }

    y += 14;
    if (y > doc.page.height - 180) {
      doc.addPage();
      y = 40;
    }

    // Schedule B: Fee Inclusions / Exclusions Matrix
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a").text("SCHEDULE B — ADMISSION FEE INCLUSIONS & EXCLUSIONS MATRIX", x, y);
    y += 15;

    doc.rect(x, y, width, 20).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff");
    doc.text("Fee Head / Particular", x + 8, y + 6, { width: 190 });
    doc.text("MoU Status", x + 205, y + 6, { width: 130 });
    doc.text("Remarks / Notes", x + 340, y + 6, { width: 170 });
    y += 20;

    input.feeInclusions.forEach((item, idx) => {
      if (y > doc.page.height - 100) {
        doc.addPage();
        y = 40;
      }
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 18).fill(bg);
      doc.rect(x, y, width, 18).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      const isInc = item.status === "INCLUDED";
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a").text(item.label, x + 8, y + 5, { width: 190, ellipsis: true });
      doc.font("Helvetica-Bold").fontSize(8).fillColor(isInc ? "#047857" : "#b91c1c").text(
        isInc ? "INCLUDED IN FIXED RATE" : "EXCLUDED / EXTRA",
        x + 205,
        y + 5,
        { width: 130 }
      );
      doc.font("Helvetica").fontSize(7.5).fillColor("#475569").text(item.note || "—", x + 340, y + 5, { width: 170, ellipsis: true });
      y += 18;
    });

    y += 14;
    if (y > doc.page.height - 150) {
      doc.addPage();
      y = 40;
    }

    // Terms & Conditions
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a").text("TERMS & CONDITIONS", x, y);
    y += 13;
    doc.font("Helvetica").fontSize(8.2).fillColor("#334155").text(input.termsAndConditions || "Standard AMKA EduLink Partner Terms apply.", x, y, {
      width,
      lineGap: 2,
    });
    y = doc.y + 28;

    if (y > doc.page.height - 80) {
      doc.addPage();
      y = 50;
    }

    // Dual Signature & Seal Blocks
    const sigW = (width - 40) / 2;
    doc.moveTo(x, y + 32).lineTo(x + sigW, y + 32).strokeColor("#64748b").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0f172a").text("Director / Authorized Signatory", x, y + 37, { width: sigW });
    doc.font("Helvetica").fontSize(7.5).fillColor("#64748b").text(`${branding.brandName} (Seal & Signature)`, x, y + 48, { width: sigW });

    const sig2X = x + sigW + 40;
    doc.moveTo(sig2X, y + 32).lineTo(sig2X + sigW, y + 32).strokeColor("#64748b").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0f172a").text(`Authorized Signatory — ${input.agent.agencyName}`, sig2X, y + 37, { width: sigW });
    doc.font("Helvetica").fontSize(7.5).fillColor("#64748b").text(`${input.agent.agentName} (${input.agent.agentCode})`, sig2X, y + 48, { width: sigW });

    doc.end();
  });
}
