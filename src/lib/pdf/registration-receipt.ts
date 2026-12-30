import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import {
  getDocumentsChecklistForCourse,
  getProgramCategoryLabel,
  type ProgramCategory,
} from "@/lib/registration-level";

export interface RegistrationReceiptPdfData {
  referenceId: string;
  submittedAt: Date;
  programCategory: ProgramCategory;
  statusLabel?: string;
  officeAddress: string;
  officePhone: string;
  officeEmail: string;
  receiptOfficeNote?: string | null;
  receiptVisitTimings?: string | null;
  brandName?: string | null;
  studentName: string;
  fatherName: string | null;
  motherName: string | null;
  dob: Date | null;
  phone: string;
  email: string | null;
  aadhaarMasked: string;
  address: string | null;
  courseName: string;
  tenthPercent: number | null;
  englishMarks: number | null;
  physicsMarks: number | null;
  chemistryMarks: number | null;
  biologyMarks: number | null;
  twelfthPercent: number | null;
  eligibilityStatus: string | null;
  neetRank: string | null;
  customLogoBuffer?: Buffer | null;
}

function fmtDate(d: Date | null): string {
  if (!d) return "â€”";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

function fmtDateTime(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}

function fmtNum(v: number | null, suffix = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "â€”";
  return `${Number.isInteger(v) ? v : v.toFixed(2)}${suffix}`;
}

/**
 * Generates a strict 1-page A4 Portrait Student Registration Confirmation Receipt PDF
 * with a course-smart Original Documents Checklist (Bachelor's/UG vs Master's/PG)
 * and mandatory in-person original document verification warning callout.
 */
export async function generateRegistrationReceiptPdf(
  data: RegistrationReceiptPdfData
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: true });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageW = doc.page.width; // 595.28pt
    const left = 28;
    const width = pageW - 56; // 539.28pt
    const levelLabel = getProgramCategoryLabel(data.programCategory);
    const checklist = getDocumentsChecklistForCourse(data.programCategory);
    const isEligible = String(data.eligibilityStatus ?? "").toLowerCase() === "eligible";

    // Outer Page Card Frame
    doc.roundedRect(left, 20, width, 800, 8).fillAndStroke("#ffffff", "#cbd5e1");

    // Header Banner
    doc.save();
    doc.roundedRect(left, 20, width, 800, 8).clip();
    doc.rect(left, 20, width, 78).fill("#1e3a8a");
    doc.restore();

    const logoX = left + 16;
    const logoY = 34;
    const logoSize = 48;
    let drewLogo = false;
    if (data.customLogoBuffer && data.customLogoBuffer.length > 0) {
      try {
        doc.roundedRect(logoX - 2, logoY - 2, logoSize + 4, logoSize + 4, 8).fill("#ffffff");
        doc.image(data.customLogoBuffer, logoX + 1, logoY + 1, {
          fit: [logoSize - 2, logoSize - 2],
          align: "center",
          valign: "center",
        });
        drewLogo = true;
      } catch {
        drewLogo = false;
      }
    }
    if (!drewLogo) {
      drawAmkaPdfEmblem(doc, logoX, logoY, logoSize);
    }

    const tx = left + 76;
    const tw = width - 92;
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(17)
      .text((data.brandName || "AMKA EDULINK").toUpperCase(), tx, 31, { width: tw, lineBreak: false });
    doc
      .fillColor("#dbeafe")
      .font("Helvetica-Bold")
      .fontSize(10.5)
      .text("STUDENT REGISTRATION CONFIRMATION RECEIPT", tx, 51, {
        width: tw,
        lineBreak: false,
      });
    const officeLine = [
      data.officeAddress,
      data.officePhone ? `Ph/WA: ${data.officePhone}` : "",
      data.officeEmail,
    ]
      .filter(Boolean)
      .join("  |  ");
    doc
      .fillColor("#bfdbfe")
      .font("Helvetica")
      .fontSize(7.4)
      .text(officeLine, tx, 68, {
        width: tw,
        lineBreak: false,
        ellipsis: true,
      });

    // Summary Strip (Reference ID, Date/Time, Program Level)
    let y = 112;
    const stripH = 44;
    doc.roundedRect(left + 16, y, width - 32, stripH, 5).fillAndStroke("#f8fafc", "#cbd5e1");
    const colW = (width - 32) / 3;
    for (let i = 1; i < 3; i++) {
      doc
        .moveTo(left + 16 + colW * i, y + 6)
        .lineTo(left + 16 + colW * i, y + stripH - 6)
        .strokeColor("#e2e8f0")
        .lineWidth(0.7)
        .stroke();
    }

    const stripCells = [
      { label: "REFERENCE ID", value: data.referenceId, color: "#1e3a8a", size: 11 },
      { label: "REGISTRATION DATE & TIME", value: `${fmtDateTime(data.submittedAt)} IST`, color: "#0f172a", size: 8.5 },
      {
        label: "PROGRAM LEVEL",
        value: levelLabel,
        color: data.programCategory === "MASTER" ? "#7c2d12" : "#1d4ed8",
        size: 10,
      },
    ];
    stripCells.forEach((cell, i) => {
      const cx = left + 16 + colW * i;
      doc
        .fillColor("#64748b")
        .font("Helvetica-Bold")
        .fontSize(6.5)
        .text(cell.label, cx + 6, y + 9, { width: colW - 12, align: "center", lineBreak: false });
      doc
        .fillColor(cell.color)
        .font("Helvetica-Bold")
        .fontSize(cell.size)
        .text(cell.value, cx + 6, y + 22, {
          width: colW - 12,
          align: "center",
          lineBreak: false,
          ellipsis: true,
        });
    });

    // Provisional Status Badge
    y += stripH + 8;
    const badgeLabel =
      data.statusLabel || "PROVISIONAL REGISTRATION  â€”  PENDING DOCUMENT VERIFICATION";
    doc.roundedRect(left + 16, y, width - 32, 22, 4).fillAndStroke("#fef3c7", "#f59e0b");
    doc
      .fillColor("#92400e")
      .font("Helvetica-Bold")
      .fontSize(8)
      .text(badgeLabel, left + 22, y + 7, {
        width: width - 44,
        align: "center",
        lineBreak: false,
      });

    // Student & Personal Details Table
    y += 32;
    doc
      .fillColor("#1e3a8a")
      .font("Helvetica-Bold")
      .fontSize(9)
      .text("1. STUDENT & CONTACT DETAILS", left + 16, y, { lineBreak: false });
    y += 14;

    const tblX = left + 16;
    const tblW = width - 32;
    const halfW = tblW / 2;

    const drawPairRow = (
      labelL: string,
      valL: string,
      labelR: string,
      valR: string,
      rowH = 26
    ) => {
      doc.rect(tblX, y, tblW, rowH).fillAndStroke("#ffffff", "#e2e8f0");
      doc
        .moveTo(tblX + halfW, y)
        .lineTo(tblX + halfW, y + rowH)
        .strokeColor("#e2e8f0")
        .lineWidth(0.6)
        .stroke();

      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.1);
      doc.text(labelL, tblX + 8, y + 5, { width: halfW - 14, lineBreak: false });
      doc.text(labelR, tblX + halfW + 8, y + 5, { width: halfW - 14, lineBreak: false });

      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.4);
      doc.text(valL || "â€”", tblX + 8, y + 13.5, {
        width: halfW - 14,
        lineBreak: false,
        ellipsis: true,
      });
      doc.text(valR || "â€”", tblX + halfW + 8, y + 13.5, {
        width: halfW - 14,
        lineBreak: false,
        ellipsis: true,
      });
      y += rowH;
    };

    drawPairRow("STUDENT FULL NAME", data.studentName, "DATE OF BIRTH", fmtDate(data.dob));
    drawPairRow("FATHER'S NAME", data.fatherName || "â€”", "MOTHER'S NAME", data.motherName || "â€”");
    drawPairRow("MOBILE / WHATSAPP NUMBER", data.phone, "EMAIL ADDRESS", data.email || "â€”");
    drawPairRow(
      "AADHAAR NUMBER (MASKED FOR PRIVACY)",
      data.aadhaarMasked,
      "INSTITUTION",
      "AMKA EduLink"
    );

    // Full-width row: Preferred Course
    doc.rect(tblX, y, tblW, 26).fillAndStroke("#eff6ff", "#bfdbfe");
    doc.fillColor("#1e40af").font("Helvetica-Bold").fontSize(6.1);
    doc.text("PREFERRED COURSE SELECTED", tblX + 8, y + 5, { lineBreak: false });
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(9.2);
    doc.text(`${data.courseName}  (${levelLabel})`, tblX + 8, y + 13.5, {
      width: tblW - 16,
      lineBreak: false,
      ellipsis: true,
    });
    y += 26;

    // Full-width row: Address
    doc.rect(tblX, y, tblW, 30).fillAndStroke("#ffffff", "#e2e8f0");
    doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.1);
    doc.text("RESIDENTIAL / AADHAAR ADDRESS", tblX + 8, y + 5, { lineBreak: false });
    doc.fillColor("#0f172a").font("Helvetica").fontSize(7.8);
    doc.text(data.address || "â€”", tblX + 8, y + 14, {
      width: tblW - 16,
      height: 14,
      ellipsis: true,
    });
    y += 38;

    // Academic Details Section
    doc
      .fillColor("#1e3a8a")
      .font("Helvetica-Bold")
      .fontSize(9)
      .text("2. ACADEMIC DETAILS & ELIGIBILITY SUMMARY", tblX, y, { lineBreak: false });
    y += 14;

    const acW = tblW / 6;
    const acH = 38;
    doc.roundedRect(tblX, y, tblW, acH, 4).fillAndStroke("#f8fafc", "#cbd5e1");
    for (let i = 1; i < 6; i++) {
      doc
        .moveTo(tblX + acW * i, y)
        .lineTo(tblX + acW * i, y + acH)
        .strokeColor("#e2e8f0")
        .lineWidth(0.6)
        .stroke();
    }
    const acadCols = [
      { label: "10TH %", val: fmtNum(data.tenthPercent, "%") },
      { label: "ENGLISH", val: fmtNum(data.englishMarks, "/100") },
      { label: "PHYSICS", val: fmtNum(data.physicsMarks, "/100") },
      { label: "CHEMISTRY", val: fmtNum(data.chemistryMarks, "/100") },
      { label: "BIOLOGY", val: fmtNum(data.biologyMarks, "/100") },
      { label: "12TH % (E+P+C+B)", val: fmtNum(data.twelfthPercent, "%") },
    ];
    acadCols.forEach((col, i) => {
      const cx = tblX + acW * i;
      doc
        .fillColor("#64748b")
        .font("Helvetica-Bold")
        .fontSize(5.7)
        .text(col.label, cx + 3, y + 8, { width: acW - 6, align: "center", lineBreak: false });
      doc
        .fillColor(i === 5 ? "#1e3a8a" : "#0f172a")
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(col.val, cx + 3, y + 20, { width: acW - 6, align: "center", lineBreak: false });
    });
    y += acH + 7;

    // Eligibility + NEET strip
    doc
      .roundedRect(tblX, y, tblW, 24, 4)
      .fillAndStroke(isEligible ? "#ecfdf5" : "#fef2f2", isEligible ? "#6ee7b7" : "#fca5a5");
    doc
      .fillColor(isEligible ? "#065f46" : "#991b1b")
      .font("Helvetica-Bold")
      .fontSize(8.2)
      .text(
        `Eligibility Status: ${isEligible ? "Eligible (50% & Above)" : "Not Eligible (Below 50%)"}`,
        tblX + 10,
        y + 8,
        { width: tblW * 0.62, lineBreak: false }
      );
    doc
      .fillColor("#334155")
      .font("Helvetica-Bold")
      .fontSize(8)
      .text(`NEET Rank: ${data.neetRank || "N/A"}`, tblX + tblW * 0.62, y + 8, {
        width: tblW * 0.36,
        align: "right",
        lineBreak: false,
      });
    y += 34;

    // PROMINENT HIGHLIGHTED "IMPORTANT NOTE â€” VISIT COLLEGE WITH ORIGINAL DOCUMENTS" CALLOUT
    const calloutH = 92;
    doc.roundedRect(tblX, y, tblW, calloutH, 6).fillAndStroke("#fffbeb", "#d97706");
    doc.save();
    doc.roundedRect(tblX, y, tblW, calloutH, 6).clip();
    doc.rect(tblX, y, 6, calloutH).fill("#b45309");
    doc.restore();

    doc
      .fillColor("#92400e")
      .font("Helvetica-Bold")
      .fontSize(8.8)
      .text("IMPORTANT NOTE â€” MANDATORY ORIGINAL DOCUMENT SUBMISSION:", tblX + 16, y + 11, {
        width: tblW - 28,
        lineBreak: false,
      });

    doc
      .fillColor("#451a03")
      .font("Helvetica")
      .fontSize(8.3)
      .text("This is only a ", tblX + 16, y + 27, { continued: true, width: tblW - 28 })
      .font("Helvetica-Bold")
      .text("Provisional Registration Confirmation Receipt", { continued: true })
      .font("Helvetica")
      .text(" for ", { continued: true })
      .font("Helvetica-Bold")
      .text(`${data.courseName}.`);

    doc
      .fillColor("#78350f")
      .font("Helvetica-Bold")
      .fontSize(8.0)
      .text(
        data.receiptOfficeNote?.trim() ||
          "To confirm your admission, you MUST visit the college / AMKA EduLink admission office in person and submit your ORIGINAL documents listed below along with this receipt.",
        tblX + 16,
        y + 41,
        { width: tblW - 28, lineGap: 1.3 }
      );

    doc
      .fillColor("#991b1b")
      .font("Helvetica-Bold")
      .fontSize(7.6)
      .text(
        data.receiptVisitTimings?.trim()
          ? `Visiting Hours: ${data.receiptVisitTimings.trim()}  Â·  Without original verification, admission will NOT be confirmed.`
          : "Without submitting your original documents for physical verification at the college, your admission will NOT be confirmed.",
        tblX + 16,
        y + 69,
        { width: tblW - 28, lineBreak: false, ellipsis: true }
      );

    y += calloutH + 12;

    // Dynamic Course-Wise Original Documents Checklist Box
    const listBoxStartY = y;
    const isMaster = data.programCategory === "MASTER";
    const listBoxH = isMaster ? 182 : 158;
    doc.roundedRect(tblX, listBoxStartY, tblW, listBoxH, 6).fillAndStroke("#f8fafc", "#94a3b8");

    doc.save();
    doc.roundedRect(tblX, listBoxStartY, tblW, listBoxH, 6).clip();
    doc.rect(tblX, listBoxStartY, tblW, 24).fill(isMaster ? "#4c1d95" : "#1e3a8a");
    doc.restore();

    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(8.6)
      .text(`3. ${checklist.title}`, tblX + 12, listBoxStartY + 7.5, {
        width: tblW - 24,
        lineBreak: false,
        ellipsis: true,
      });

    let itemY = listBoxStartY + 34;
    checklist.items.forEach((item, idx) => {
      const isLongBachelorAll = item.length > 75;
      // Draw crisp vector checkbox square
      doc
        .rect(tblX + 14, itemY + 1, 9.5, 9.5)
        .strokeColor("#475569")
        .lineWidth(0.9)
        .stroke();

      doc
        .fillColor("#0f172a")
        .font("Helvetica-Bold")
        .fontSize(8.4)
        .text(`${idx + 1}.`, tblX + 30, itemY + 1, { width: 16, lineBreak: false });

      doc
        .font(isLongBachelorAll ? "Helvetica-Bold" : "Helvetica")
        .fontSize(8.3)
        .text(item, tblX + 46, itemY + 1, {
          width: tblW - 60,
          lineGap: 1.5,
        });

      itemY += isLongBachelorAll ? 29 : isMaster ? 19.5 : 21;
    });

    // Office Tip Note at bottom of checklist (well clear of the last checkbox item)
    doc
      .fillColor("#475569")
      .font("Helvetica-Oblique")
      .fontSize(7.1)
      .text(
        "Please carry 1â€“2 sets of self-attested photocopies along with all original documents for verification.",
        tblX + 14,
        listBoxStartY + listBoxH - 13,
        { width: tblW - 28, lineBreak: false }
      );

    // Signatures & Verification Seal Area anchored near bottom
    const sigY = 776;
    doc
      .moveTo(left + 26, sigY)
      .lineTo(left + 206, sigY)
      .strokeColor("#64748b")
      .lineWidth(0.8)
      .stroke();
    doc
      .moveTo(left + width - 216, sigY)
      .lineTo(left + width - 26, sigY)
      .strokeColor("#64748b")
      .lineWidth(0.8)
      .stroke();

    doc
      .fillColor("#334155")
      .font("Helvetica-Bold")
      .fontSize(7.6)
      .text("Student / Parent Signature", left + 26, sigY + 6, {
        width: 180,
        align: "center",
        lineBreak: false,
      });
    doc.text("Office Verification Seal & Signatory", left + width - 216, sigY + 6, {
      width: 190,
      align: "center",
      lineBreak: false,
    });
    doc
      .fillColor("#64748b")
      .font("Helvetica")
      .fontSize(6.6)
      .text("AMKA EduLink Admission Desk", left + width - 216, sigY + 17, {
        width: 190,
        align: "center",
        lineBreak: false,
      });

    // Bottom Footer Disclaimer
    doc
      .fillColor("#64748b")
      .font("Helvetica-Oblique")
      .fontSize(6.8)
      .text(
        `This is a computer-generated provisional registration confirmation receipt.  Â·  Ref: ${data.referenceId}  Â·  ${data.brandName || "AMKA EduLink"}`,
        left + 16,
        805,
        { width: width - 32, align: "center", lineBreak: false }
      );

    doc.end();
  });
}
