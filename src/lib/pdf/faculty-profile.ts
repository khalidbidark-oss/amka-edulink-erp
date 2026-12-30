import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";

export interface FacultyProfilePdfData {
  employeeCode: string;
  fullName: string;
  categoryLabel: string;
  designation: string;
  department: string;
  collegeLabel: string;
  qualification: string;
  specialization: string;
  experience: string;
  employmentType: string;
  joiningDate: string;
  councilRegNo: string;
  phone: string;
  email: string;
  address: string;
  aadhaarMasked: string;
  courses: string[];
  bio: string;
  photoBuffer?: Buffer | null;
}

export function generateFacultyProfilePdf(data: FacultyProfilePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 36,
      info: { Title: `Faculty Profile â€” ${data.employeeCode}`, Author: "AMKA EduLink" },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const w = doc.page.width - 72;
    const x = 36;

    doc.roundedRect(x, 28, w, 68, 8).fill("#1e3a8a");
    drawAmkaPdfEmblem(doc, x + 14, 42, 40);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(15).text("AMKA EDULINK", x + 64, 38);
    doc.fillColor("#bfdbfe").font("Helvetica-Bold").fontSize(10).text("FACULTY & STAFF PROFILE DOSSIER", x + 64, 57);
    doc.fillColor("#dbeafe").font("Helvetica").fontSize(8).text(`Employee Code: ${data.employeeCode}`, x + 64, 73);

    let y = 114;
    if (data.photoBuffer && data.photoBuffer.length > 0) {
      try {
        doc.roundedRect(x + w - 92, y, 86, 102, 6).fillAndStroke("#f8fafc", "#cbd5e1");
        doc.image(data.photoBuffer, x + w - 89, y + 3, { fit: [80, 96], align: "center", valign: "center" });
      } catch {
        // Ignore unsupported image format cleanly
      }
    }

    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(16).text(data.fullName, x, y, { width: w - 108 });
    doc.fillColor("#1d4ed8").font("Helvetica-Bold").fontSize(10).text(`${data.designation}  Â·  ${data.categoryLabel}`, x, doc.y + 4, { width: w - 108 });
    doc.fillColor("#475569").font("Helvetica").fontSize(9).text(`${data.collegeLabel}  |  Dept: ${data.department}`, x, doc.y + 4, { width: w - 108 });

    y = Math.max(doc.y + 24, 232);
    const drawKvRow = (k1: string, v1: string, k2: string, v2: string) => {
      doc.roundedRect(x, y, w / 2 - 4, 34, 4).fillAndStroke("#f8fafc", "#e2e8f0");
      doc.roundedRect(x + w / 2 + 4, y, w / 2 - 4, 34, 4).fillAndStroke("#f8fafc", "#e2e8f0");
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.5).text(k1, x + 8, y + 6);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.8).text(v1 || "â€”", x + 8, y + 17, { width: w / 2 - 20, ellipsis: true, lineBreak: false });
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.5).text(k2, x + w / 2 + 12, y + 6);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.8).text(v2 || "â€”", x + w / 2 + 12, y + 17, { width: w / 2 - 20, ellipsis: true, lineBreak: false });
      y += 42;
    };

    drawKvRow("QUALIFICATION", data.qualification, "SPECIALIZATION", data.specialization);
    drawKvRow("EXPERIENCE", data.experience, "COUNCIL / UNIV. REG. NO.", data.councilRegNo);
    drawKvRow("EMPLOYMENT TYPE", data.employmentType, "JOINING DATE", data.joiningDate);
    drawKvRow("CONTACT PHONE", data.phone, "OFFICIAL EMAIL", data.email);
    drawKvRow("AADHAAR (MASKED)", data.aadhaarMasked, "ADDRESS", data.address);

    if (data.courses.length > 0) {
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(9.5).text("Assigned Courses", x, y + 6);
      doc.fillColor("#0f172a").font("Helvetica").fontSize(8.5).text(data.courses.join("  â€¢  "), x, y + 20, { width: w });
      y = doc.y + 14;
    }

    if (data.bio) {
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(9.5).text("Academic Summary & Research Highlights", x, y + 6);
      doc.fillColor("#334155").font("Helvetica").fontSize(8.5).text(data.bio, x, y + 20, { width: w, align: "left" });
    }

    const sigY = doc.page.height - 96;
    doc.moveTo(x, sigY).lineTo(x + 170, sigY).strokeColor("#94a3b8").lineWidth(0.7).stroke();
    doc.moveTo(x + w - 180, sigY).lineTo(x + w, sigY).stroke();
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(8);
    doc.text("Faculty Signature", x, sigY + 6, { width: 170, align: "center" });
    doc.text("Principal / HR Signatory (Seal)", x + w - 180, sigY + 6, { width: 180, align: "center" });

    doc.end();
  });
}
