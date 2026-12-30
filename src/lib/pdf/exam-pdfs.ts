import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { EXAM_TYPE_LABELS, numberToWordsMarksheet } from "@/lib/exam-helpers";

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "â€”";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "â€”";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtYear(year: number): string {
  if (year === 1) return "1st Year";
  if (year === 2) return "2nd Year";
  if (year === 3) return "3rd Year";
  return `${year}th Year`;
}

async function qrBuffer(text: string): Promise<Buffer | null> {
  try {
    const dataUrl = await QRCode.toDataURL(text, { margin: 1, width: 120 });
    const base64 = dataUrl.split(",")[1];
    return base64 ? Buffer.from(base64, "base64") : null;
  } catch {
    return null;
  }
}

function drawHeaderBanner(
  doc: PDFKit.PDFDocument,
  margin: number,
  contentW: number,
  collegeName: string,
  collegeAddress: string | null | undefined,
  title: string,
  rightTop: string,
  rightBottom: string,
  customLogoBuffer?: Buffer | null
) {
  doc.roundedRect(margin, 20, contentW, 64, 6).fill("#1e3a8a");
  if (customLogoBuffer && customLogoBuffer.length > 0) {
    try {
      doc.roundedRect(margin + 10, 28, 48, 48, 6).fill("#ffffff");
      doc.image(customLogoBuffer, margin + 12, 30, {
        fit: [44, 44],
        align: "center",
        valign: "center",
      });
    } catch {
      drawAmkaPdfEmblem(doc, margin + 10, 28, 48);
    }
  } else {
    drawAmkaPdfEmblem(doc, margin + 10, 28, 48);
  }

  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(13)
    .text(collegeName.toUpperCase(), margin + 68, 28, {
      width: contentW - 220,
      lineBreak: false,
      ellipsis: true,
    });
  if (collegeAddress) {
    doc
      .fillColor("#bfdbfe")
      .font("Helvetica")
      .fontSize(7.2)
      .text(collegeAddress, margin + 68, 44, {
        width: contentW - 220,
        lineBreak: false,
        ellipsis: true,
      });
  }
  doc
    .fillColor("#fde68a")
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .text(title.toUpperCase(), margin + 68, collegeAddress ? 58 : 50, {
      width: contentW - 220,
      lineBreak: false,
      ellipsis: true,
    });

  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(8)
    .text(rightTop, margin + contentW - 148, 34, {
      width: 138,
      align: "right",
      lineBreak: false,
      ellipsis: true,
    });
  doc
    .fillColor("#dbeafe")
    .font("Helvetica")
    .fontSize(7.2)
    .text(rightBottom, margin + contentW - 148, 48, {
      width: 138,
      align: "right",
      lineBreak: false,
      ellipsis: true,
    });
}

function drawSignatures(doc: PDFKit.PDFDocument, margin: number, contentW: number, y: number, labels: string[]) {
  const colW = contentW / labels.length;
  labels.forEach((lbl, idx) => {
    const x = margin + idx * colW;
    doc
      .moveTo(x + 22, y)
      .lineTo(x + colW - 22, y)
      .strokeColor("#64748b")
      .lineWidth(0.75)
      .stroke();
    doc
      .fillColor("#1e293b")
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .text(lbl, x + 6, y + 5, { width: colW - 12, align: "center" });
  });
}

export interface ExamPdfScheduleRow {
  subjectCode: string;
  subjectName: string;
  examDate: Date | string;
  startTime: string;
  endTime: string;
  roomLabel: string;
  invigilatorName: string | null;
  theoryMax: number;
  theoryPass: number;
  internalMax: number;
  internalPass: number;
  practicalMax: number;
  practicalPass: number;
  maxMarks: number;
  passMarks: number;
}

export interface ExamPdfBaseMeta {
  brandName: string;
  collegeName: string;
  collegeAddress?: string | null;
  collegePhone?: string | null;
  examName: string;
  examType: string;
  courseName: string;
  courseCode: string;
  sessionLabel: string;
  academicYear: number;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  customLogoBuffer?: Buffer | null;
}

export async function generateDateSheetPdf(
  meta: ExamPdfBaseMeta,
  schedules: ExamPdfScheduleRow[]
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 28, autoFirstPage: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const margin = 28;
    const contentW = doc.page.width - margin * 2; // 539.28

    drawHeaderBanner(
      doc,
      margin,
      contentW,
      meta.collegeName,
      meta.collegeAddress,
      "Official Examination Date Sheet",
      `Session: ${meta.sessionLabel}`,
      EXAM_TYPE_LABELS[meta.examType] || meta.examType,
      meta.customLogoBuffer
    );

    // Exam info strip
    let y = 96;
    doc.roundedRect(margin, y, contentW, 44, 5).fillAndStroke("#f8fafc", "#cbd5e1");
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10).text(meta.examName, margin + 12, y + 8, { width: contentW - 24 });
    doc
      .fillColor("#334155")
      .font("Helvetica")
      .fontSize(8)
      .text(
        `Course: ${meta.courseName} (${meta.courseCode})   |   Year: ${fmtYear(meta.academicYear)}   |   Window: ${fmtDate(meta.startDate)} â€“ ${fmtDate(meta.endDate)}`,
        margin + 12,
        y + 24,
        { width: contentW - 24 }
      );
    y += 56;

    // Table Header
    const cols = [
      { label: "Date", w: 68 },
      { label: "Time", w: 68 },
      { label: "Code", w: 54 },
      { label: "Subject", w: 148 },
      { label: "Hall / Room", w: 66 },
      { label: "Th/Int/Pr", w: 55 },
      { label: "Invigilator", w: 80.28 },
    ];
    doc.rect(margin, y, contentW, 22).fill("#0f172a");
    let cx = margin;
    cols.forEach((col) => {
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.2).text(col.label, cx + 4, y + 7, { width: col.w - 8 });
      cx += col.w;
    });
    y += 22;

    if (schedules.length === 0) {
      doc.rect(margin, y, contentW, 28).stroke("#cbd5e1");
      doc.fillColor("#64748b").font("Helvetica").fontSize(8.5).text("No subjects scheduled in this date sheet yet.", margin, y + 10, { width: contentW, align: "center" });
      y += 28;
    } else {
      schedules.forEach((s, i) => {
        if (y > 690) {
          doc.addPage();
          y = 40;
        }
        const rowH = 26;
        doc.rect(margin, y, contentW, rowH).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#e2e8f0");
        let rx = margin;
        const vals = [
          fmtDate(s.examDate),
          `${s.startTime}â€“${s.endTime}`,
          s.subjectCode,
          s.subjectName,
          s.roomLabel,
          `${s.theoryMax}/${s.internalMax}/${s.practicalMax}`,
          s.invigilatorName || "TBA",
        ];
        vals.forEach((v, idx) => {
          doc
            .fillColor(idx === 2 ? "#1e3a8a" : "#0f172a")
            .font(idx === 2 || idx === 3 ? "Helvetica-Bold" : "Helvetica")
            .fontSize(7)
            .text(v, rx + 4, y + 9, { width: cols[idx].w - 8, lineBreak: false, ellipsis: true });
          rx += cols[idx].w;
        });
        y += rowH;
      });
    }

    y += 18;
    doc.roundedRect(margin, y, contentW, 64, 5).fillAndStroke("#eff6ff", "#bfdbfe");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8).text("GENERAL EXAMINATION INSTRUCTIONS", margin + 12, y + 10);
    doc
      .fillColor("#334155")
      .font("Helvetica")
      .fontSize(7.4)
      .text(
        "1. Candidates must report to the examination hall at least 20 minutes prior to the scheduled start time.\n" +
          "2. Entry is strictly permitted only with a valid AMKA EduLink Hall Ticket and College ID Card.\n" +
          "3. Mobile phones, smart watches, and unauthorized reference materials are strictly prohibited inside the hall.",
        margin + 12,
        y + 24,
        { width: contentW - 24, lineGap: 3 }
      );

    drawSignatures(doc, margin, contentW, 760, [
      "Prepared By (Exam Cell)",
      "Controller of Examinations",
      "Principal (with Seal)",
    ]);

    doc.end();
  });
}

export interface HallTicketStudentEntry {
  studentName: string;
  enrollmentNo: string;
  fatherName?: string | null;
  hallTicketNo: string;
  seatNo: string;
  eligibilityStatus: string;
  theoryAttendancePct?: number | null;
  practicalAttendancePct?: number | null;
  condonationReason?: string | null;
  verifyUrl: string;
}

export async function generateHallTicketsPdf(
  meta: ExamPdfBaseMeta,
  students: HallTicketStudentEntry[],
  schedules: ExamPdfScheduleRow[]
): Promise<Buffer> {
  const qrs = await Promise.all(students.map((s) => qrBuffer(s.verifyUrl)));

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 28, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const margin = 28;
    const contentW = 595.28 - margin * 2;

    students.forEach((stu, sIdx) => {
      doc.addPage();
      drawHeaderBanner(
        doc,
        margin,
        contentW,
        meta.collegeName,
        meta.collegeAddress,
        "Hall Ticket / Admission Card",
        stu.hallTicketNo,
        `Session: ${meta.sessionLabel}`,
        meta.customLogoBuffer
      );

      // Outer card border
      doc.roundedRect(margin, 94, contentW, 690, 6).strokeColor("#94a3b8").lineWidth(0.9).stroke();

      // Title strip
      doc.rect(margin, 94, contentW, 24).fill("#0f172a");
      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(`${meta.examName}  â€”  ${EXAM_TYPE_LABELS[meta.examType] || meta.examType}`, margin + 12, 102, {
          width: contentW - 24,
          align: "center",
          lineBreak: false,
          ellipsis: true,
        });

      // Student Details + QR box
      const infoY = 128;
      doc.roundedRect(margin + 12, infoY, contentW - 116, 104, 5).fillAndStroke("#f8fafc", "#cbd5e1");
      const infoRows: Array<[string, string]> = [
        ["Candidate Name", stu.studentName.toUpperCase()],
        ["Enrollment / Reg No.", stu.enrollmentNo],
        ["Father / Guardian", stu.fatherName || "â€”"],
        ["Course & Year", `${meta.courseName} (${meta.courseCode}) â€” ${fmtYear(meta.academicYear)}`],
        ["Hall Ticket / Seat No.", `${stu.hallTicketNo}  |  Seat: ${stu.seatNo}`],
        [
          "Eligibility Status",
          stu.eligibilityStatus === "CONDONED_BY_SUPER_ADMIN"
            ? "CONDONED (Approved by Super Admin)"
            : `ELIGIBLE${stu.theoryAttendancePct != null ? ` (Th: ${stu.theoryAttendancePct.toFixed(1)}%)` : ""}`,
        ],
      ];
      infoRows.forEach(([k, v], idx) => {
        const ry = infoY + 8 + idx * 15.5;
        doc.fillColor("#475569").font("Helvetica-Bold").fontSize(7.4).text(`${k}:`, margin + 22, ry, { width: 108 });
        doc
          .fillColor(idx === 4 ? "#1e3a8a" : "#0f172a")
          .font(idx === 0 || idx === 4 ? "Helvetica-Bold" : "Helvetica")
          .fontSize(8)
          .text(v, margin + 132, ry, { width: contentW - 252, lineBreak: false, ellipsis: true });
      });

      // QR Panel
      const qrX = margin + contentW - 96;
      doc.roundedRect(qrX, infoY, 84, 104, 5).fillAndStroke("#ffffff", "#cbd5e1");
      const buf = qrs[sIdx];
      if (buf) {
        doc.image(buf, qrX + 7, infoY + 7, { width: 70, height: 70 });
      }
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(6.2).text("SCAN TO VERIFY", qrX + 4, infoY + 81, { width: 76, align: "center" });
      doc.fillColor("#1e3a8a").font("Helvetica").fontSize(6).text(stu.hallTicketNo, qrX + 4, infoY + 91, { width: 76, align: "center" });

      if (stu.condonationReason) {
        doc.fillColor("#6b21a8").font("Helvetica-Oblique").fontSize(7).text(`Condonation Note: ${stu.condonationReason}`, margin + 14, infoY + 110, { width: contentW - 28 });
      }

      // Subject Schedule Table with Invigilator Signature Column
      let y = stu.condonationReason ? infoY + 128 : infoY + 120;
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.5).text("EXAMINATION SCHEDULE & ATTENDANCE RECORD", margin + 12, y);
      y += 14;

      const tW = contentW - 24;
      const cols = [
        { label: "Date", w: 66 },
        { label: "Time", w: 66 },
        { label: "Code", w: 54 },
        { label: "Subject", w: 158 },
        { label: "Hall", w: 60 },
        { label: "Invigilator Sign", w: tW - 404 },
      ];
      doc.rect(margin + 12, y, tW, 20).fill("#1e3a8a");
      let cx = margin + 12;
      cols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7).text(c.label, cx + 4, y + 6.5, { width: c.w - 8 });
        cx += c.w;
      });
      y += 20;

      schedules.forEach((sch, i) => {
        if (y > 600) return;
        const rowH = 26;
        doc.rect(margin + 12, y, tW, rowH).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
        let rx = margin + 12;
        const rowVals = [
          fmtDate(sch.examDate),
          `${sch.startTime}â€“${sch.endTime}`,
          sch.subjectCode,
          sch.subjectName,
          sch.roomLabel,
          "",
        ];
        rowVals.forEach((val, idx) => {
          doc
            .fillColor("#0f172a")
            .font(idx === 2 || idx === 3 ? "Helvetica-Bold" : "Helvetica")
            .fontSize(7.1)
            .text(val, rx + 4, y + 9, { width: cols[idx].w - 8, lineBreak: false, ellipsis: true });
          rx += cols[idx].w;
        });
        y += rowH;
      });

      // Rules box
      const rulesY = Math.max(y + 18, 600);
      doc.roundedRect(margin + 12, rulesY, tW, 74, 5).fillAndStroke("#fefce8", "#fde047");
      doc.fillColor("#854d0e").font("Helvetica-Bold").fontSize(7.6).text("IMPORTANT INSTRUCTIONS TO CANDIDATES", margin + 22, rulesY + 8);
      doc
        .fillColor("#422006")
        .font("Helvetica")
        .fontSize(7.1)
        .text(
          "â€¢ Present this Hall Ticket along with your College ID Card at every paper.\n" +
            "â€¢ Verify your Name, Enrollment No., and Subject list; report discrepancies immediately to the Exam Cell.\n" +
            "â€¢ Electronic gadgets, smart watches, calculators (unless allowed), and notes are strictly prohibited.\n" +
            "â€¢ Obtain the Invigilator's signature against every subject appeared.",
          margin + 22,
          rulesY + 21,
          { width: tW - 20, lineGap: 3 }
        );

      drawSignatures(doc, margin + 12, tW, 742, [
        "Signature of Candidate",
        "Controller of Examinations",
        "Principal (with College Seal)",
      ]);

      doc
        .fillColor("#64748b")
        .font("Helvetica")
        .fontSize(6.5)
        .text(`Generated by ${meta.brandName} ERP on ${fmtDate(new Date())}`, margin, 796, {
          width: contentW,
          align: "center",
        });
    });

    doc.end();
  });
}

export interface MarksheetSubjectRow {
  subjectCode: string;
  subjectName: string;
  theoryMax: number;
  theoryPass: number;
  theoryObtained: number | null;
  internalMax: number;
  internalPass: number;
  internalObtained: number | null;
  practicalMax: number;
  practicalPass: number;
  practicalObtained: number | null;
  totalMax: number;
  totalPass: number;
  totalObtained: number;
  grade: string;
  isAbsent: boolean;
  resultStatus: string;
}

export interface MarksheetStudentEntry {
  studentName: string;
  enrollmentNo: string;
  fatherName?: string | null;
  hallTicketNo?: string | null;
  totalMarks: number;
  maxTotal: number;
  percentage: number;
  overallGrade: string;
  overallDivision: string;
  classRank: number | null;
  backlogCount: number;
  backlogList: string[];
  resultStatus: string;
  publishedAt: Date | string;
  verifyUrl: string;
  subjects: MarksheetSubjectRow[];
}

export async function generateMarksheetsPdf(
  meta: ExamPdfBaseMeta,
  students: MarksheetStudentEntry[]
): Promise<Buffer> {
  const qrs = await Promise.all(students.map((s) => qrBuffer(s.verifyUrl)));

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 28, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const margin = 28;
    const contentW = 595.28 - margin * 2;

    students.forEach((stu, sIdx) => {
      doc.addPage();
      // Decorative double border frame
      doc.rect(18, 16, 595.28 - 36, 841.89 - 32).strokeColor("#1e3a8a").lineWidth(1.5).stroke();
      doc.rect(22, 20, 595.28 - 44, 841.89 - 40).strokeColor("#cbd5e1").lineWidth(0.6).stroke();

      drawHeaderBanner(
        doc,
        margin,
        contentW,
        meta.collegeName,
        meta.collegeAddress,
        "Official Statement of Marks",
        `Session: ${meta.sessionLabel}`,
        `Issued: ${fmtDate(stu.publishedAt)}`,
        meta.customLogoBuffer
      );

      // Exam Title Strip
      doc.roundedRect(margin, 94, contentW, 24, 4).fill("#eff6ff");
      doc
        .fillColor("#1e3a8a")
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(`${meta.examName}  (${EXAM_TYPE_LABELS[meta.examType] || meta.examType})`, margin + 8, 102, {
          width: contentW - 16,
          align: "center",
          lineBreak: false,
          ellipsis: true,
        });

      // Student Info + QR
      const infoY = 126;
      doc.roundedRect(margin, infoY, contentW - 88, 78, 4).fillAndStroke("#f8fafc", "#cbd5e1");
      const metaRows: Array<[string, string]> = [
        ["Student Name", stu.studentName.toUpperCase()],
        ["Enrollment No.", stu.enrollmentNo],
        ["Father's Name", stu.fatherName || "â€”"],
        ["Course & Year", `${meta.courseName} (${meta.courseCode}) â€” ${fmtYear(meta.academicYear)}`],
        ["Hall Ticket No.", stu.hallTicketNo || "â€”"],
      ];
      metaRows.forEach(([k, v], i) => {
        const ry = infoY + 7 + i * 13.5;
        doc.fillColor("#475569").font("Helvetica-Bold").fontSize(7.2).text(`${k}:`, margin + 10, ry, { width: 82 });
        doc.fillColor("#0f172a").font(i === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(7.8).text(v, margin + 92, ry, {
          width: contentW - 190,
          lineBreak: false,
          ellipsis: true,
        });
      });

      const qrX = margin + contentW - 80;
      doc.roundedRect(qrX, infoY, 80, 78, 4).fillAndStroke("#ffffff", "#cbd5e1");
      if (qrs[sIdx]) {
        doc.image(qrs[sIdx]!, qrX + 10, infoY + 4, { width: 60, height: 60 });
      }
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(5.8).text("VERIFIED RESULT", qrX + 2, infoY + 66, { width: 76, align: "center" });

      // Marks Table
      let y = infoY + 90;
      const cols = [
        { label: "Code", w: 48 },
        { label: "Subject Title", w: 148 },
        { label: "Th\n(Max/Obt)", w: 58 },
        { label: "Int\n(Max/Obt)", w: 56 },
        { label: "Pr\n(Max/Obt)", w: 56 },
        { label: "Total\nMax/Min", w: 56 },
        { label: "Obt.", w: 42 },
        { label: "Grade", w: 34 },
        { label: "Status", w: contentW - 498 },
      ];
      doc.rect(margin, y, contentW, 28).fill("#0f172a");
      let cx = margin;
      cols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.8).text(c.label, cx + 2, y + 6, { width: c.w - 4, align: c.label === "Subject Title" ? "left" : "center" });
        cx += c.w;
      });
      y += 28;

      stu.subjects.forEach((sub, idx) => {
        const rh = 24;
        doc.rect(margin, y, contentW, rh).fillAndStroke(idx % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
        let rx = margin;
        const vals = [
          sub.subjectCode,
          sub.subjectName,
          sub.theoryMax > 0 ? `${sub.theoryMax} / ${sub.isAbsent ? "AB" : sub.theoryObtained ?? 0}` : "â€”",
          sub.internalMax > 0 ? `${sub.internalMax} / ${sub.isAbsent ? "AB" : sub.internalObtained ?? 0}` : "â€”",
          sub.practicalMax > 0 ? `${sub.practicalMax} / ${sub.isAbsent ? "AB" : sub.practicalObtained ?? 0}` : "â€”",
          `${sub.totalMax} / ${sub.totalPass}`,
          sub.isAbsent ? "AB" : String(sub.totalObtained),
          sub.grade,
          sub.resultStatus,
        ];
        vals.forEach((val, ci) => {
          const isStatus = ci === 8;
          const color = isStatus
            ? sub.resultStatus === "PASS"
              ? "#065f46"
              : "#991b1b"
            : "#0f172a";
          doc
            .fillColor(color)
            .font(ci === 0 || ci === 1 || ci === 6 || isStatus ? "Helvetica-Bold" : "Helvetica")
            .fontSize(6.9)
            .text(val, rx + 2, y + 8, {
              width: cols[ci].w - 4,
              align: ci === 1 ? "left" : "center",
              lineBreak: false,
              ellipsis: true,
            });
          rx += cols[ci].w;
        });
        y += rh;
      });

      // Totals Bar
      doc.rect(margin, y, contentW, 24).fillAndStroke("#dbeafe", "#93c5fd");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.2).text(
        `GRAND TOTAL:  ${stu.totalMarks} / ${stu.maxTotal}  (${numberToWordsMarksheet(stu.totalMarks)} Only)`,
        margin + 10,
        y + 8,
        { width: contentW - 20 }
      );
      y += 34;

      // Summary Strip (%, Grade, Division, Rank, Final Result)
      const isPass = stu.resultStatus === "PASS";
      const boxW = contentW / 4 - 4;
      const cards: Array<[string, string, string]> = [
        ["OVERALL PERCENTAGE", `${stu.percentage.toFixed(2)}%`, "#1e3a8a"],
        ["GRADE & DIVISION", `${stu.overallGrade} Â· ${stu.overallDivision}`, "#0f172a"],
        ["CLASS RANK", stu.classRank ? `#${stu.classRank}` : "â€”", "#4338ca"],
        ["FINAL RESULT", stu.resultStatus.replace(/_/g, " "), isPass ? "#065f46" : "#991b1b"],
      ];
      cards.forEach(([k, v, col], i) => {
        const bx = margin + i * (boxW + 5.3);
        doc.roundedRect(bx, y, boxW, 44, 4).fillAndStroke("#f8fafc", "#cbd5e1");
        doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.2).text(k, bx + 4, y + 8, { width: boxW - 8, align: "center" });
        doc.fillColor(col).font("Helvetica-Bold").fontSize(9.5).text(v, bx + 4, y + 22, { width: boxW - 8, align: "center", lineBreak: false, ellipsis: true });
      });
      y += 56;

      if (stu.backlogList.length > 0) {
        doc.roundedRect(margin, y, contentW, 28, 4).fillAndStroke("#fef2f2", "#fca5a5");
        doc.fillColor("#991b1b").font("Helvetica-Bold").fontSize(7.5).text(
          `Pending Backlog Subject(s) (${stu.backlogCount}): ${stu.backlogList.join(", ")}`,
          margin + 10,
          y + 10,
          { width: contentW - 20, lineBreak: false, ellipsis: true }
        );
        y += 36;
      }

      doc
        .fillColor("#475569")
        .font("Helvetica")
        .fontSize(6.8)
        .text(
          "Grading Scale: O (90â€“100%) | A+ (75â€“89%, Distinction) | A (70â€“74%, First Class) | B+ (60â€“69%, First Class) | B (50â€“59%, Second Class) | C (40â€“49%, Pass) | F (Fail) | AB (Absent).",
          margin,
          690,
          { width: contentW, align: "center" }
        );

      drawSignatures(doc, margin, contentW, 756, [
        "Prepared By (Exam Cell)",
        "Controller of Examinations",
        "Principal (with Seal)",
      ]);

      doc
        .fillColor("#64748b")
        .font("Helvetica")
        .fontSize(6.4)
        .text(`Official computer-generated Statement of Marks â€” ${meta.brandName} ERP`, margin, 796, {
          width: contentW,
          align: "center",
        });
    });

    doc.end();
  });
}

export interface TrStudentRow {
  rank: number | null;
  enrollmentNo: string;
  studentName: string;
  subjectMarks: Record<string, string>; // subjectCode -> "62/16 = 78" or "AB"
  totalMarks: number;
  maxTotal: number;
  percentage: number;
  division: string;
  backlogCount: number;
  resultStatus: string;
}

export async function generateTabulationRegisterPdf(
  meta: ExamPdfBaseMeta,
  subjects: Array<{ code: string; name: string; maxMarks: number }>,
  rows: TrStudentRow[]
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 22, autoFirstPage: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const margin = 22;
    const contentW = doc.page.width - margin * 2; // 797.89

    drawHeaderBanner(
      doc,
      margin,
      contentW,
      meta.collegeName,
      meta.collegeAddress,
      `Tabulation Register (TR) â€” ${meta.examName}`,
      `${meta.courseCode} Â· ${fmtYear(meta.academicYear)}`,
      `Session: ${meta.sessionLabel}`,
      meta.customLogoBuffer
    );

    let y = 96;
    const shownSubjects = subjects.slice(0, 7);
    const fixedW = 36 + 76 + 118 + 64 + 44 + 68 + 44 + 64; // 514
    const subColW = shownSubjects.length > 0 ? Math.floor((contentW - fixedW) / shownSubjects.length) : 0;

    const drawTableHead = () => {
      doc.rect(margin, y, contentW, 24).fill("#0f172a");
      let cx = margin;
      const head = (lbl: string, w: number, align: "left" | "center" = "center") => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.5).text(lbl, cx + 2, y + 8, { width: w - 4, align, lineBreak: false, ellipsis: true });
        cx += w;
      };
      head("Rank", 36);
      head("Enroll No.", 76, "left");
      head("Student Name", 118, "left");
      shownSubjects.forEach((s) => head(`${s.code}\n(${s.maxMarks})`, subColW));
      head("Total", 64);
      head("%", 44);
      head("Division", 68);
      head("Bkls", 44);
      head("Result", 64);
      y += 24;
    };

    drawTableHead();
    rows.forEach((r, i) => {
      if (y > 518) {
        doc.addPage();
        y = 28;
        drawTableHead();
      }
      doc.rect(margin, y, contentW, 20).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let cx = margin;
      const cell = (val: string, w: number, align: "left" | "center" = "center", bold = false, color = "#0f172a") => {
        doc.fillColor(color).font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(6.4).text(val, cx + 2, y + 6.5, { width: w - 4, align, lineBreak: false, ellipsis: true });
        cx += w;
      };
      cell(r.rank ? `#${r.rank}` : "â€”", 36, "center", true);
      cell(r.enrollmentNo, 76, "left");
      cell(r.studentName, 118, "left", true);
      shownSubjects.forEach((s) => cell(r.subjectMarks[s.code] || "â€”", subColW));
      cell(`${r.totalMarks}/${r.maxTotal}`, 64, "center", true);
      cell(`${r.percentage.toFixed(1)}%`, 44);
      cell(r.division, 68);
      cell(String(r.backlogCount), 44, "center", r.backlogCount > 0, r.backlogCount > 0 ? "#991b1b" : "#0f172a");
      cell(r.resultStatus.replace(/_/g, " "), 64, "center", true, r.resultStatus === "PASS" ? "#065f46" : "#991b1b");
      y += 20;
    });

    drawSignatures(doc, margin, contentW, 558, [
      "Tabulated By",
      "Checked By (Exam Cell)",
      "Controller of Examinations",
      "Principal (with Seal)",
    ]);

    doc.end();
  });
}
