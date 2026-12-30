import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";

export interface FacultyRosterPdfRow {
  employeeCode: string;
  name: string;
  designation: string;
  department: string;
  qualification: string;
  experience: string;
  joiningDate: string;
  councilRegNo: string;
  employmentType: string;
}

export interface FacultyRosterPdfData {
  title: string;
  collegeLabel: string;
  generatedAt: Date;
  teaching: FacultyRosterPdfRow[];
  visiting: FacultyRosterPdfRow[];
  nonTeaching: FacultyRosterPdfRow[];
}

export function generateFacultyRosterPdf(data: FacultyRosterPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 28,
      info: { Title: data.title, Author: "AMKA EduLink" },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageW = doc.page.width - 56;
    const x0 = 28;

    const drawHeader = () => {
      doc.roundedRect(x0, 22, pageW, 52, 6).fill("#1e3a8a");
      drawAmkaPdfEmblem(doc, x0 + 12, 30, 36);
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(14).text("AMKA EDULINK â€” FACULTY & STAFF ROSTER", x0 + 58, 30);
      doc.fillColor("#bfdbfe").font("Helvetica").fontSize(8.5).text(
        `${data.collegeLabel}   |   Inspection & Institutional Record   |   Generated: ${new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(data.generatedAt)}`,
        x0 + 58,
        50
      );
      doc.y = 86;
    };

    const cols = [
      { label: "Sl.", w: 28 },
      { label: "Emp Code", w: 72 },
      { label: "Faculty / Staff Name", w: 148 },
      { label: "Designation", w: 112 },
      { label: "Department", w: 112 },
      { label: "Qualification", w: 94 },
      { label: "Exp.", w: 40 },
      { label: "Joined", w: 62 },
      { label: "Reg. No.", w: 68 },
      { label: "Type", w: 50 },
    ];

    const drawSection = (heading: string, rows: FacultyRosterPdfRow[]) => {
      if (doc.y > doc.page.height - 90) {
        doc.addPage();
        drawHeader();
      }
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10.5).text(`${heading} (${rows.length})`, x0, doc.y);
      doc.moveDown(0.3);

      let ty = doc.y;
      doc.rect(x0, ty, pageW, 18).fill("#eff6ff");
      let cx = x0;
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(7);
      for (const c of cols) {
        doc.text(c.label, cx + 4, ty + 5.5, { width: c.w - 6, lineBreak: false });
        cx += c.w;
      }
      ty += 18;

      if (rows.length === 0) {
        doc.fillColor("#64748b").font("Helvetica").fontSize(7.5).text("No records in this category.", x0 + 6, ty + 4);
        ty += 18;
      } else {
        doc.font("Helvetica").fontSize(6.9).fillColor("#0f172a");
        rows.forEach((r, idx) => {
          if (ty > doc.page.height - 52) {
            doc.addPage();
            drawHeader();
            ty = doc.y;
          }
          if (idx % 2 === 1) doc.rect(x0, ty, pageW, 16).fill("#f8fafc");
          cx = x0;
          const vals = [
            String(idx + 1),
            r.employeeCode,
            r.name,
            r.designation,
            r.department,
            r.qualification,
            r.experience,
            r.joiningDate,
            r.councilRegNo,
            r.employmentType,
          ];
          vals.forEach((v, i) => {
            doc.fillColor("#0f172a").text(v || "â€”", cx + 4, ty + 4.5, {
              width: cols[i].w - 6,
              lineBreak: false,
              ellipsis: true,
            });
            cx += cols[i].w;
          });
          ty += 16;
          doc.moveTo(x0, ty).lineTo(x0 + pageW, ty).strokeColor("#e2e8f0").lineWidth(0.4).stroke();
        });
      }
      doc.y = ty + 14;
    };

    drawHeader();
    drawSection("1. Teaching Faculty", data.teaching);
    drawSection("2. External / Visiting Faculty", data.visiting);
    drawSection("3. Non-Teaching Staff", data.nonTeaching);

    const sigY = Math.min(doc.page.height - 46, Math.max(doc.y + 18, doc.page.height - 60));
    doc.moveTo(x0 + 20, sigY).lineTo(x0 + 200, sigY).strokeColor("#94a3b8").lineWidth(0.7).stroke();
    doc.moveTo(x0 + pageW - 200, sigY).lineTo(x0 + pageW - 20, sigY).stroke();
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(7.5);
    doc.text("Prepared By (Admin Office)", x0 + 20, sigY + 5, { width: 180, align: "center" });
    doc.text("Principal / Authorized Signatory (Seal)", x0 + pageW - 200, sigY + 5, { width: 180, align: "center" });

    doc.end();
  });
}
