import PDFDocument from "pdfkit";

export interface PayslipPdfData {
  collegeName: string;
  collegeCode: string;
  monthYear: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  designation: string;
  workingDays: number;
  unpaidLeaveDays: number;
  grossSalary: number;
  leaveDeduction: number;
  pfDeduction: number;
  esiDeduction: number;
  tdsDeduction: number;
  netSalary: number;
}

function inr(v: number) {
  return `INR ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
}

export async function generatePayslipPdf(data: PayslipPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.rect(0, 0, doc.page.width, 96).fill("#0f172a");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18).text(data.collegeName, 48, 26);
    doc.font("Helvetica").fontSize(11).fillColor("#93c5fd").text(`SALARY PAYSLIP — ${data.monthYear}`, 48, 54);
    doc.fontSize(9).fillColor("#cbd5e1").text(`Amka EduLink Payroll System (${data.collegeCode})`, 48, 72);

    doc.roundedRect(48, 118, 499, 76, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    doc.fillColor("#475569").font("Helvetica-Bold").fontSize(8.5);
    doc.text("EMPLOYEE NAME", 64, 132);
    doc.text("EMPLOYEE CODE", 270, 132);
    doc.text("DEPARTMENT / DESIGNATION", 64, 162);
    doc.text("ATTENDANCE", 270, 162);
    doc.fillColor("#0f172a").font("Helvetica").fontSize(10);
    doc.text(data.employeeName, 64, 144);
    doc.text(data.employeeCode, 270, 144);
    doc.text(`${data.department} · ${data.designation}`, 64, 174);
    doc.text(`${data.workingDays - data.unpaidLeaveDays}/${data.workingDays} payable days (${data.unpaidLeaveDays} LOP)`, 270, 174);

    let y = 220;
    doc.rect(48, y, 499, 24).fill("#eff6ff");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(9);
    doc.text("COMPONENT", 64, y + 7);
    doc.text("AMOUNT", 420, y + 7, { width: 112, align: "right" });
    y += 24;

    const rows: Array<[string, number]> = [
      ["Gross Earnings (Basic + HRA + Allowances)", data.grossSalary],
      ["Less: Unpaid Leave Deduction (LOP)", -data.leaveDeduction],
      ["Less: Provident Fund (PF)", -data.pfDeduction],
      ["Less: Employee State Insurance (ESI)", -data.esiDeduction],
      ["Less: Tax Deducted at Source (TDS)", -data.tdsDeduction],
    ];

    doc.font("Helvetica").fontSize(10).fillColor("#0f172a");
    for (const [label, amt] of rows) {
      doc.text(label, 64, y + 8);
      doc.text(amt < 0 ? `- ${inr(Math.abs(amt))}` : inr(amt), 380, y + 8, { width: 152, align: "right" });
      y += 26;
      doc.moveTo(48, y).lineTo(547, y).strokeColor("#e2e8f0").lineWidth(0.75).stroke();
    }

    y += 14;
    doc.rect(48, y, 499, 36).fill("#065f46");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11.5);
    doc.text("NET SALARY PAYABLE", 64, y + 12);
    doc.text(inr(data.netSalary), 380, y + 12, { width: 152, align: "right" });

    doc.font("Helvetica").fontSize(8.5).fillColor("#64748b").text(
      "System-generated confidential payslip. Contact Accounts & HR for queries.",
      48,
      740,
      { align: "center", width: 499 }
    );
    doc.end();
  });
}
