import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";

export interface StudentProfilePdfData {
  enrollmentNo: string;
  fullName: string;
  guardianName: string | null;
  motherName: string | null;
  dob: Date | null;
  gender: string | null;
  bloodGroup: string | null;
  phone: string;
  email: string;
  address: string | null;
  city: string | null;
  state: string | null;
  aadhaarMasked: string;
  collegeName: string;
  collegeCode: string;
  courseName: string;
  courseCode: string;
  sessionLabel: string;
  currentSemester: string | null;
  tenthPercent: number | null;
  twelfthPercent: number | null;
  neetRank: string | null;
  status: string;
  admittedAt: Date;
  agentCode: string | null;
  remarks: string | null;
  checklist: Array<{ label: string; submitted: boolean }>;
  feeTotalBilled: number;
  feeTotalPaid: number;
  feeTotalPending: number;
  customLogoBuffer?: Buffer | null;
  photoBuffer?: Buffer | null;
}

function fmtDate(d: Date | null): string {
  if (!d) return "â€”";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

function fmtRs(val: number): string {
  return `Rs. ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val)}`;
}

export async function generateStudentProfilePdf(data: StudentProfilePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = 28;
    const width = doc.page.width - 56;
    doc.roundedRect(left, 20, width, 800, 8).fillAndStroke("#ffffff", "#cbd5e1");

    // Header
    doc.save();
    doc.roundedRect(left, 20, width, 800, 8).clip();
    doc.rect(left, 20, width, 76).fill("#1e3a8a");
    doc.restore();

    let drewLogo = false;
    if (data.customLogoBuffer) {
      try {
        doc.roundedRect(left + 14, 34, 46, 46, 6).fill("#ffffff");
        doc.image(data.customLogoBuffer, left + 16, 36, { fit: [42, 42], align: "center", valign: "center" });
        drewLogo = true;
      } catch {
        drewLogo = false;
      }
    }
    if (!drewLogo) drawAmkaPdfEmblem(doc, left + 14, 34, 46);

    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(16).text("AMKA EDULINK", left + 72, 32, { lineBreak: false });
    doc.fillColor("#dbeafe").font("Helvetica-Bold").fontSize(10).text("OFFICIAL STUDENT ADMISSION PROFILE", left + 72, 52, { lineBreak: false });
    doc.fillColor("#bfdbfe").font("Helvetica").fontSize(8).text(`${data.collegeName} (${data.collegeCode})`, left + 72, 68, { width: 320, lineBreak: false, ellipsis: true });

    // Enrollment Pill + Photo Box
    let y = 110;
    doc.roundedRect(left + 16, y, width - 126, 78, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.5).text("ENROLLMENT NO.", left + 26, y + 10, { lineBreak: false });
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(13).text(data.enrollmentNo, left + 26, y + 20, { lineBreak: false });
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(12).text(data.fullName, left + 26, y + 40, { width: width - 146, lineBreak: false, ellipsis: true });
    doc.fillColor("#475569").font("Helvetica").fontSize(8).text(`${data.courseName} (${data.courseCode})  Â·  Session ${data.sessionLabel}`, left + 26, y + 57, { width: width - 146, lineBreak: false, ellipsis: true });

    const photoX = left + width - 98;
    doc.roundedRect(photoX, y, 82, 78, 6).fillAndStroke("#f1f5f9", "#cbd5e1");
    let drewPhoto = false;
    if (data.photoBuffer) {
      try {
        doc.image(data.photoBuffer, photoX + 4, y + 4, { fit: [74, 70], align: "center", valign: "center" });
        drewPhoto = true;
      } catch {
        drewPhoto = false;
      }
    }
    if (!drewPhoto) {
      doc.fillColor("#94a3b8").font("Helvetica-Bold").fontSize(7).text("PASSPORT\nPHOTO", photoX, y + 28, { width: 82, align: "center" });
    }

    y += 92;
    const tblX = left + 16;
    const tblW = width - 32;
    const halfW = tblW / 2;

    const section = (title: string) => {
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.8).text(title, tblX, y, { lineBreak: false });
      y += 13;
    };

    const pairRow = (l1: string, v1: string, l2: string, v2: string) => {
      doc.rect(tblX, y, tblW, 25).fillAndStroke("#ffffff", "#e2e8f0");
      doc.moveTo(tblX + halfW, y).lineTo(tblX + halfW, y + 25).strokeColor("#e2e8f0").lineWidth(0.6).stroke();
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(5.9).text(l1, tblX + 8, y + 4.5, { lineBreak: false });
      doc.text(l2, tblX + halfW + 8, y + 4.5, { lineBreak: false });
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.1).text(v1 || "â€”", tblX + 8, y + 12.5, { width: halfW - 14, lineBreak: false, ellipsis: true });
      doc.text(v2 || "â€”", tblX + halfW + 8, y + 12.5, { width: halfW - 14, lineBreak: false, ellipsis: true });
      y += 25;
    };

    section("1. PERSONAL & IDENTITY DETAILS");
    pairRow("FATHER'S NAME", data.guardianName || "â€”", "MOTHER'S NAME", data.motherName || "â€”");
    pairRow("DATE OF BIRTH", fmtDate(data.dob), "GENDER / BLOOD GROUP", `${data.gender || "â€”"} / ${data.bloodGroup || "â€”"}`);
    pairRow("MOBILE / WHATSAPP", data.phone, "EMAIL ADDRESS", data.email);
    pairRow("AADHAAR (MASKED)", data.aadhaarMasked, "STATUS / ADMITTED DATE", `${data.status} Â· ${fmtDate(data.admittedAt)}`);
    doc.rect(tblX, y, tblW, 28).fillAndStroke("#ffffff", "#e2e8f0");
    doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(5.9).text("ADDRESS", tblX + 8, y + 4.5, { lineBreak: false });
    doc.fillColor("#0f172a").font("Helvetica").fontSize(7.8).text([data.address, data.city, data.state].filter(Boolean).join(", ") || "â€”", tblX + 8, y + 13, { width: tblW - 16, lineBreak: false, ellipsis: true });
    y += 38;

    section("2. ACADEMIC & ENROLLMENT DETAILS");
    pairRow("CURRENT YEAR / SEM", data.currentSemester || "â€”", "REFERRED BY AGENT", data.agentCode || "Direct Admission");
    pairRow("10TH % / 12TH %", `${data.tenthPercent ?? "â€”"}% / ${data.twelfthPercent ?? "â€”"}%`, "NEET RANK", data.neetRank || "N/A");
    y += 10;

    section("3. FEE LEDGER SUMMARY");
    const cellW = tblW / 3;
    doc.roundedRect(tblX, y, tblW, 38, 4).fillAndStroke("#f8fafc", "#cbd5e1");
    [
      { l: "TOTAL BILLED", v: fmtRs(data.feeTotalBilled), c: "#0f172a" },
      { l: "TOTAL PAID", v: fmtRs(data.feeTotalPaid), c: "#047857" },
      { l: "PENDING BALANCE", v: fmtRs(data.feeTotalPending), c: "#b45309" },
    ].forEach((c, i) => {
      const cx = tblX + i * cellW;
      if (i > 0) doc.moveTo(cx, y).lineTo(cx, y + 38).strokeColor("#e2e8f0").lineWidth(0.6).stroke();
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6).text(c.l, cx + 6, y + 8, { width: cellW - 12, align: "center", lineBreak: false });
      doc.fillColor(c.c).font("Helvetica-Bold").fontSize(9.2).text(c.v, cx + 6, y + 20, { width: cellW - 12, align: "center", lineBreak: false });
    });
    y += 50;

    section("4. ORIGINAL DOCUMENTS CHECKLIST STATUS");
    data.checklist.forEach((item) => {
      doc.rect(tblX, y, tblW, 19).fillAndStroke("#ffffff", "#e2e8f0");
      doc.fillColor("#0f172a").font("Helvetica").fontSize(7.8).text(item.label, tblX + 8, y + 5.5, { width: tblW - 110, lineBreak: false, ellipsis: true });
      doc.fillColor(item.submitted ? "#047857" : "#b45309").font("Helvetica-Bold").fontSize(7.4).text(item.submitted ? "SUBMITTED" : "PENDING", tblX + tblW - 92, y + 5.5, { width: 84, align: "right", lineBreak: false });
      y += 19;
    });

    if (data.remarks) {
      y += 8;
      doc.fillColor("#475569").font("Helvetica").fontSize(7.4).text(`Remarks: ${data.remarks}`, tblX, y, { width: tblW, lineBreak: false, ellipsis: true });
    }

    const sigY = 768;
    doc.moveTo(left + 28, sigY).lineTo(left + 198, sigY).strokeColor("#64748b").lineWidth(0.8).stroke();
    doc.moveTo(left + width - 208, sigY).lineTo(left + width - 28, sigY).strokeColor("#64748b").lineWidth(0.8).stroke();
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(7.4).text("Student Signature", left + 28, sigY + 5, { width: 170, align: "center", lineBreak: false });
    doc.text("Principal / Authorized Signatory", left + width - 208, sigY + 5, { width: 180, align: "center", lineBreak: false });
    doc.fillColor("#64748b").font("Helvetica-Oblique").fontSize(6.5).text(`AMKA EduLink Student Admission Profile Â· ${data.enrollmentNo}`, left + 16, 804, { width: width - 32, align: "center", lineBreak: false });

    doc.end();
  });
}
