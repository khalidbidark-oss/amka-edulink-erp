import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";

export interface StatementEntry {
  date: Date;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  ref?: string;
}

export async function generateStudentStatementPdf(params: {
  studentName: string;
  fatherName?: string | null;
  enrollmentNo: string;
  collegeName: string;
  collegeCode: string;
  courseName: string;
  sessionLabel: string;
  totalBilled: number;
  totalPaid: number;
  totalPending: number;
  entries: StatementEntry[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A4", margin: 40 });
      const chunks: Buffer[] = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      doc.rect(0, 0, doc.page.width, 92).fill("#1e3a8a");
      drawAmkaPdfEmblem(doc, 40, 22, 46);
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(17).text("AMKA EDULINK â€” FEE STATEMENT", 98, 26);
      doc.fillColor("#bfdbfe").font("Helvetica").fontSize(10).text(`${params.collegeName} (${params.collegeCode})`, 98, 50);
      doc.fillColor("#dbeafe").fontSize(8.5).text(
        `Generated: ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date())}`,
        98,
        66
      );

      let y = 112;
      doc.roundedRect(40, y, 515, 62, 6).fillAndStroke("#f8fafc", "#e2e8f0");
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(11).text(params.studentName, 54, y + 10);
      doc.font("Helvetica").fontSize(9).fillColor("#475569").text(
        `ID: ${params.enrollmentNo}${params.fatherName ? `  |  Father: ${params.fatherName}` : ""}`,
        54,
        y + 27
      );
      doc.text(`${params.courseName} (${params.sessionLabel})`, 54, y + 41);

      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9);
      doc.text(`Total Billed: INR ${params.totalBilled.toLocaleString("en-IN")}`, 355, y + 12, { width: 185, align: "right" });
      doc.fillColor("#047857").text(`Total Paid: INR ${params.totalPaid.toLocaleString("en-IN")}`, 355, y + 27, { width: 185, align: "right" });
      doc.fillColor(params.totalPending <= 0.01 ? "#047857" : "#b45309").text(
        `Balance Due: INR ${params.totalPending.toLocaleString("en-IN")}`,
        355,
        y + 42,
        { width: 185, align: "right" }
      );

      y += 80;
      doc.rect(40, y, 515, 22).fill("#eff6ff");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8);
      doc.text("DATE", 48, y + 7);
      doc.text("PARTICULARS / REF", 112, y + 7);
      doc.text("DEBIT", 335, y + 7, { width: 65, align: "right" });
      doc.text("CREDIT", 405, y + 7, { width: 65, align: "right" });
      doc.text("BALANCE", 475, y + 7, { width: 70, align: "right" });
      y += 22;

      doc.font("Helvetica").fontSize(8).fillColor("#0f172a");
      for (const e of params.entries) {
        if (y > 760) {
          doc.addPage();
          y = 40;
        }
        doc.text(e.date.toISOString().slice(0, 10), 48, y + 6);
        doc.text(`${e.description}${e.ref ? ` [${e.ref}]` : ""}`, 112, y + 6, { width: 215 });
        doc.text(e.debit > 0 ? e.debit.toLocaleString("en-IN") : "â€”", 335, y + 6, { width: 65, align: "right" });
        doc.fillColor("#047857").text(e.credit > 0 ? e.credit.toLocaleString("en-IN") : "â€”", 405, y + 6, { width: 65, align: "right" });
        doc.fillColor("#0f172a").font("Helvetica-Bold").text(e.balance.toLocaleString("en-IN"), 475, y + 6, { width: 70, align: "right" });
        doc.font("Helvetica");
        y += 24;
        doc.moveTo(40, y).lineTo(555, y).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
