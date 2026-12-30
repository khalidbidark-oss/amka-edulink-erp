import PDFDocument from "pdfkit";
import { getOfficialPdfBranding, drawOfficialPdfHeader } from "@/lib/pdf/officialHeader";
import type { MouFeeInclusionItem, MouPaymentStage } from "@/lib/agent-fixed-rates";

export interface AgentMouPdfInput {
  mouNumber: string;
  status: string;
  sessionLabel: string;
  effectiveFrom: string;
  validUntil: string;
  authorizedRepName?: string | null;
  authorizedRepDesignation?: string | null;
  finalSettlementDeadline?: string | null;
  agent: {
    agencyName: string;
    agentCode: string;
    agentName: string;
    phone: string;
    email: string;
    address?: string | null;
    city: string;
    state?: string | null;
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
  paymentSchedule?: MouPaymentStage[];
  termsAndConditions: string;
}

function formatInr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "—";
  return `Rs. ${amount.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export async function generateAgentMouPdfBuffer(input: AgentMouPdfInput): Promise<Buffer> {
  const branding = await getOfficialPdfBranding();

  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const x = 36;
    const width = doc.page.width - x * 2;

    let y = drawOfficialPdfHeader(doc, {
      branding,
      documentTitle: "OFFICIAL MoU",
      subtitle: `Memorandum of Understanding • ${input.mouNumber}`,
      rightBadge: input.status,
      x,
      y: 30,
      width,
    });

    // Top Metadata Bar (Clean Monochrome-Friendly Border)
    doc.rect(x, y, width, 22).fill("#f8fafc");
    doc.rect(x, y, width, 22).strokeColor("#334155").lineWidth(0.75).stroke();
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a").text(
      `Agreement No.: ${input.mouNumber}     |     Academic Session: ${input.sessionLabel}     |     Date of Agreement: ${input.effectiveFrom || "Immediate"}`,
      x + 8,
      y + 7,
      { width: width - 16, align: "center" }
    );
    y += 30;

    // Side-by-Side FIRST PARTY & SECOND PARTY Boxes
    const boxH = 92;
    const halfW = (width - 10) / 2;

    doc.rect(x, y, halfW, boxH).strokeColor("#334155").lineWidth(0.75).stroke();
    doc.rect(x, y, halfW, 18).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff").text("FIRST PARTY — AMKA EDULINK", x + 8, y + 5, { width: halfW - 16 });
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#0f172a").text(branding.brandName || "AMKA EduLink", x + 8, y + 24, { width: halfW - 16 });
    doc.font("Helvetica").fontSize(7.8).fillColor("#1e293b").text(
      [
        `Rep: ${input.authorizedRepName || "Authorized Signatory"} (${input.authorizedRepDesignation || "Director"})`,
        `Address: ${[branding.officeAddress, branding.cityState].filter(Boolean).join(", ") || "AMKA EduLink HQ"}`,
        `Phone: ${branding.phone || "—"}`,
        `Email: ${branding.email || "—"}`,
      ].join("\n"),
      x + 8,
      y + 37,
      { width: halfW - 16, lineGap: 1.5 }
    );

    const rightX = x + halfW + 10;
    doc.rect(rightX, y, halfW, boxH).strokeColor("#334155").lineWidth(0.75).stroke();
    doc.rect(rightX, y, halfW, 18).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff").text("SECOND PARTY — PARTNER AGENT", rightX + 8, y + 5, { width: halfW - 16 });
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#0f172a").text(`${input.agent.agencyName} (${input.agent.agentCode})`, rightX + 8, y + 24, { width: halfW - 16 });
    doc.font("Helvetica").fontSize(7.8).fillColor("#1e293b").text(
      [
        `Owner / Auth. Person: ${input.agent.agentName}`,
        `Address: ${[input.agent.address, input.agent.city, input.agent.state].filter(Boolean).join(", ") || "—"}`,
        `Mobile: ${input.agent.phone || "—"}  |  Email: ${input.agent.email || "—"}`,
        `PAN / GSTIN: ${input.agent.panNumber || "—"}`,
      ].join("\n"),
      rightX + 8,
      y + 37,
      { width: halfW - 16, lineGap: 1.5 }
    );

    y += boxH + 14;

    // 8 Simplified Legal Clauses
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text("TERMS & CONDITIONS (CLAUSES 1 TO 8)", x, y);
    y += 13;
    doc.font("Helvetica").fontSize(8).fillColor("#1e293b").text(input.termsAndConditions, x, y, {
      width,
      lineGap: 2.2,
    });
    y = doc.y + 14;

    // Annexure A: Course-Wise Fixed Rate Agreement
    if (y > doc.page.height - 150) {
      doc.addPage();
      y = 36;
    }
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text("ANNEXURE A — COURSE-WISE FIXED RATE AGREEMENT (PAYABLE TO AMKA EDULINK)", x, y);
    y += 13;

    doc.rect(x, y, width, 19).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#ffffff");
    doc.text("Sl.", x + 5, y + 6, { width: 22 });
    doc.text("Organization", x + 28, y + 6, { width: 76 });
    doc.text("Department", x + 106, y + 6, { width: 84 });
    doc.text("Course Name", x + 192, y + 6, { width: 175 });
    doc.text("1st Yr Rate", x + 370, y + 6, { width: 72, align: "right" });
    doc.text("Next Yr/Yr", x + 445, y + 6, { width: 72, align: "right" });
    y += 19;

    if (input.fixedRates.length === 0) {
      doc.rect(x, y, width, 20).strokeColor("#cbd5e1").lineWidth(0.5).stroke();
      doc.font("Helvetica-Oblique").fontSize(8).fillColor("#475569").text("Course-wise fixed rates will appear here once configured under AMKA EduLink.", x + 8, y + 6);
      y += 20;
    } else {
      input.fixedRates.forEach((rate, idx) => {
        if (y > doc.page.height - 100) {
          doc.addPage();
          y = 36;
        }
        const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
        doc.rect(x, y, width, 19).fill(bg);
        doc.rect(x, y, width, 19).strokeColor("#94a3b8").lineWidth(0.5).stroke();
        doc.font("Helvetica").fontSize(7.8).fillColor("#0f172a");
        doc.text(String(idx + 1), x + 5, y + 5, { width: 22 });
        doc.font("Helvetica-Bold").text("AMKA EduLink", x + 28, y + 5, { width: 76 });
        doc.font("Helvetica").text(rate.department || "—", x + 106, y + 5, { width: 84, ellipsis: true });
        doc.font("Helvetica-Bold").text(`${rate.courseName} (${rate.courseCode})`, x + 192, y + 5, { width: 175, ellipsis: true });
        doc.text(formatInr(rate.year1RateInr), x + 370, y + 5, { width: 72, align: "right" });
        doc.font("Helvetica").text(formatInr(rate.subsequentYearRateInr), x + 445, y + 5, { width: 72, align: "right" });
        y += 19;
      });
    }

    y += 14;
    if (y > doc.page.height - 150) {
      doc.addPage();
      y = 36;
    }

    // Annexure B: Admission Fee Inclusions & Exclusions
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text("ANNEXURE B — ADMISSION FEE INCLUSIONS & EXCLUSIONS", x, y);
    y += 13;

    doc.rect(x, y, width, 19).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#ffffff");
    doc.text("Sl.", x + 5, y + 6, { width: 24 });
    doc.text("Fee Component", x + 32, y + 6, { width: 185 });
    doc.text("Status", x + 220, y + 6, { width: 115 });
    doc.text("Remarks", x + 338, y + 6, { width: 180 });
    y += 19;

    input.feeInclusions.forEach((item, idx) => {
      if (y > doc.page.height - 90) {
        doc.addPage();
        y = 36;
      }
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 17).fill(bg);
      doc.rect(x, y, width, 17).strokeColor("#94a3b8").lineWidth(0.5).stroke();
      const isInc = item.status === "INCLUDED";
      doc.font("Helvetica").fontSize(7.8).fillColor("#0f172a").text(String(idx + 1), x + 5, y + 4.5, { width: 24 });
      doc.font("Helvetica-Bold").text(item.label, x + 32, y + 4.5, { width: 185, ellipsis: true });
      doc.text(isInc ? "[✓] Included" : "[ ] Excluded", x + 220, y + 4.5, { width: 115 });
      doc.font("Helvetica").fillColor("#334155").text(item.note || "—", x + 338, y + 4.5, { width: 180, ellipsis: true });
      y += 17;
    });

    y += 14;
    if (y > doc.page.height - 150) {
      doc.addPage();
      y = 36;
    }

    // Annexure C: Yearly Payment Schedule
    const schedule = input.paymentSchedule ?? [];
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text("ANNEXURE C — YEARLY PAYMENT SCHEDULE", x, y);
    y += 13;

    doc.rect(x, y, width, 19).fill("#0f172a");
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#ffffff");
    doc.text("Payment Stage", x + 8, y + 6, { width: 210 });
    doc.text("Due Date / Milestone", x + 222, y + 6, { width: 140 });
    doc.text("Payment Amount / Note", x + 366, y + 6, { width: 150 });
    y += 19;

    schedule.forEach((st, idx) => {
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      doc.rect(x, y, width, 18).fill(bg);
      doc.rect(x, y, width, 18).strokeColor("#94a3b8").lineWidth(0.5).stroke();
      doc.font("Helvetica-Bold").fontSize(7.8).fillColor("#0f172a").text(st.stage, x + 8, y + 5, { width: 210, ellipsis: true });
      doc.font("Helvetica").fillColor("#334155").text(st.dueDate || "—", x + 222, y + 5, { width: 140, ellipsis: true });
      doc.text(st.amountNote || "—", x + 366, y + 5, { width: 150, ellipsis: true });
      y += 18;
    });

    if (input.finalSettlementDeadline) {
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a").text(
        `Final Yearly Settlement Deadline: ${input.finalSettlementDeadline}`,
        x,
        y + 5
      );
      y += 18;
    } else {
      y += 10;
    }

    // Smart page-break protection for Dual Signatures + 2 Witnesses
    if (y > doc.page.height - 175) {
      doc.addPage();
      y = 44;
    }

    doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0f172a").text("EXECUTION, SIGNATURES & WITNESSES", x, y);
    y += 16;

    const sigW = (width - 36) / 2;
    // Party 1 & Party 2 Signature Boxes
    doc.rect(x, y, sigW, 66).strokeColor("#334155").lineWidth(0.75).stroke();
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a").text("FOR FIRST PARTY (AMKA EDULINK)", x + 8, y + 7, { width: sigW - 16 });
    doc.moveTo(x + 10, y + 40).lineTo(x + sigW - 10, y + 40).strokeColor("#64748b").lineWidth(0.6).stroke();
    doc.font("Helvetica").fontSize(7.5).fillColor("#334155").text(
      `${input.authorizedRepName || "Director"} • Official Seal & Signature`,
      x + 8,
      y + 45,
      { width: sigW - 16 }
    );

    const sig2X = x + sigW + 36;
    doc.rect(sig2X, y, sigW, 66).strokeColor("#334155").lineWidth(0.75).stroke();
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a").text(`FOR SECOND PARTY (${input.agent.agencyName})`, sig2X + 8, y + 7, { width: sigW - 16, ellipsis: true });
    doc.moveTo(sig2X + 10, y + 40).lineTo(sig2X + sigW - 10, y + 40).strokeColor("#64748b").lineWidth(0.6).stroke();
    doc.font("Helvetica").fontSize(7.5).fillColor("#334155").text(
      `${input.agent.agentName} (${input.agent.agentCode}) • Agency Seal & Signature`,
      sig2X + 8,
      y + 45,
      { width: sigW - 16 }
    );

    y += 78;

    // Witness 1 & Witness 2
    doc.rect(x, y, sigW, 54).strokeColor("#64748b").lineWidth(0.6).stroke();
    doc.font("Helvetica-Bold").fontSize(7.8).fillColor("#0f172a").text("WITNESS 1", x + 8, y + 6);
    doc.font("Helvetica").fontSize(7.5).fillColor("#475569").text("Name: _________________________\nSignature: ______________________", x + 8, y + 20, { lineGap: 4 });

    doc.rect(sig2X, y, sigW, 54).strokeColor("#64748b").lineWidth(0.6).stroke();
    doc.font("Helvetica-Bold").fontSize(7.8).fillColor("#0f172a").text("WITNESS 2", sig2X + 8, y + 6);
    doc.font("Helvetica").fontSize(7.5).fillColor("#475569").text("Name: _________________________\nSignature: ______________________", sig2X + 8, y + 20, { lineGap: 4 });

    doc.end();
  });
}
