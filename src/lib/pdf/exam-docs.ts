import PDFDocument from "pdfkit";

export interface AdmitCardPdfData {
  collegeName: string;
  collegeCode: string;
  examName: string;
  sessionLabel: string;
  courseName: string;
  studentName: string;
  enrollmentNo: string;
  seatNo: string;
  schedules: Array<{
    date: string;
    time: string;
    subjectCode: string;
    subjectName: string;
    roomNo: string;
  }>;
}

export async function generateAdmitCardPdf(data: AdmitCardPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.rect(0, 0, doc.page.width, 98).fill("#1e3a8a");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18).text(data.collegeName, 48, 28);
    doc.font("Helvetica").fontSize(11).fillColor("#bfdbfe").text(`EXAMINATION ADMIT CARD — ${data.examName}`, 48, 56);
    doc.fontSize(9).fillColor("#dbeafe").text(`Session: ${data.sessionLabel}  |  ${data.courseName}`, 48, 74);

    doc.roundedRect(48, 120, 499, 70, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    doc.fillColor("#475569").font("Helvetica-Bold").fontSize(8.5);
    doc.text("CANDIDATE NAME", 64, 134);
    doc.text("ENROLLMENT NO", 260, 134);
    doc.text("SEAT NO", 430, 134);
    doc.fillColor("#0f172a").font("Helvetica").fontSize(11);
    doc.text(data.studentName, 64, 150);
    doc.text(data.enrollmentNo, 260, 150);
    doc.font("Helvetica-Bold").fillColor("#1d4ed8").text(data.seatNo, 430, 150);

    let y = 216;
    doc.rect(48, y, 499, 24).fill("#eff6ff");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(9);
    doc.text("DATE", 60, y + 7);
    doc.text("TIME", 140, y + 7);
    doc.text("SUBJECT", 240, y + 7);
    doc.text("ROOM", 460, y + 7);
    y += 24;

    doc.font("Helvetica").fontSize(9.5).fillColor("#0f172a");
    for (const s of data.schedules) {
      doc.text(s.date, 60, y + 8);
      doc.text(s.time, 140, y + 8);
      doc.text(`${s.subjectCode} — ${s.subjectName}`, 240, y + 8, { width: 210 });
      doc.text(s.roomNo, 460, y + 8);
      y += 26;
      doc.moveTo(48, y).lineTo(547, y).strokeColor("#e2e8f0").lineWidth(0.75).stroke();
    }

    doc.font("Helvetica").fontSize(8.5).fillColor("#64748b").text(
      "Instructions: Carry a valid College QR ID Card along with this Admit Card to the examination hall.",
      48,
      720,
      { align: "center", width: 499 }
    );
    doc.end();
  });
}

export interface MarksheetPdfData {
  collegeName: string;
  collegeCode: string;
  examName: string;
  sessionLabel: string;
  courseName: string;
  studentName: string;
  enrollmentNo: string;
  totalMarks: number;
  maxTotal: number;
  percentage: number;
  overallGrade: string;
  resultStatus: "PASS" | "FAIL";
  publishedAt: Date;
  subjects: Array<{
    code: string;
    name: string;
    maxMarks: number;
    passMarks: number;
    marksObtained: number;
    grade: string;
    isAbsent: boolean;
  }>;
}

export async function generateMarksheetPdf(data: MarksheetPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.rect(0, 0, doc.page.width, 102).fill("#0f172a");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18).text(data.collegeName, 48, 28);
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#93c5fd").text("OFFICIAL STATEMENT OF MARKS", 48, 56);
    doc.font("Helvetica").fontSize(9).fillColor("#cbd5e1").text(`${data.examName}  |  Session ${data.sessionLabel}`, 48, 74);

    doc.roundedRect(48, 122, 499, 68, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    doc.fillColor("#475569").font("Helvetica-Bold").fontSize(8.5);
    doc.text("STUDENT NAME", 64, 136);
    doc.text("ENROLLMENT NO", 270, 136);
    doc.text("PROGRAM", 415, 136);
    doc.fillColor("#0f172a").font("Helvetica").fontSize(10.5);
    doc.text(data.studentName, 64, 152);
    doc.text(data.enrollmentNo, 270, 152);
    doc.text(data.courseName, 415, 152, { width: 120 });

    let y = 216;
    doc.rect(48, y, 499, 24).fill("#eff6ff");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.5);
    doc.text("CODE", 60, y + 7);
    doc.text("SUBJECT", 125, y + 7);
    doc.text("MAX", 360, y + 7, { width: 40, align: "right" });
    doc.text("OBTAINED", 415, y + 7, { width: 55, align: "right" });
    doc.text("GRADE", 485, y + 7, { width: 48, align: "right" });
    y += 24;

    doc.font("Helvetica").fontSize(9.5).fillColor("#0f172a");
    for (const s of data.subjects) {
      doc.text(s.code, 60, y + 8);
      doc.text(s.name, 125, y + 8, { width: 225 });
      doc.text(String(s.maxMarks), 360, y + 8, { width: 40, align: "right" });
      doc.text(s.isAbsent ? "AB" : String(s.marksObtained), 415, y + 8, { width: 55, align: "right" });
      doc.text(s.grade, 485, y + 8, { width: 48, align: "right" });
      y += 26;
      doc.moveTo(48, y).lineTo(547, y).strokeColor("#e2e8f0").lineWidth(0.75).stroke();
    }

    y += 14;
    doc.roundedRect(48, y, 499, 48, 6).fill(data.resultStatus === "PASS" ? "#ecfdf5" : "#fef2f2");
    doc
      .fillColor(data.resultStatus === "PASS" ? "#065f46" : "#991b1b")
      .font("Helvetica-Bold")
      .fontSize(11);
    doc.text(`TOTAL: ${data.totalMarks} / ${data.maxTotal}`, 64, y + 17);
    doc.text(`${data.percentage.toFixed(2)}%`, 240, y + 17);
    doc.text(`GRADE: ${data.overallGrade}`, 330, y + 17);
    doc.text(`RESULT: ${data.resultStatus}`, 435, y + 17, { width: 100, align: "right" });

    doc.font("Helvetica").fontSize(8.5).fillColor("#64748b").text(
      `Published on ${data.publishedAt.toISOString().slice(0, 10)}  ·  Locked & Verified by ${data.collegeCode} Controller of Examinations`,
      48,
      740,
      { align: "center", width: 499 }
    );
    doc.end();
  });
}
