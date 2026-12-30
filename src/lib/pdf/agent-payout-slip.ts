import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { amountToIndianWords } from "@/lib/accounts-2026";

export interface PayoutSlipItem {
  studentName: string;
  enrollmentNo: string;
  courseName: string;
  collegeCode: string;
  amountSettled: number;
}

export async function generateAgentPayoutSlipPdf(params: {
  payoutVoucherNo: string;
  payoutDate: Date;
  status: string;
  agencyName: string;
  agentName: string;
  agentCode: string;
  phone?: string | null;
  email?: string | null;
  bankName?: string | null;
  accountHolderName?: string | null;
  bankAccountNo?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
  panNumber?: string | null;
  sourceAccountName: string;
  paymentMode: string;
  referenceUtr?: string | null;
  grossAmount: number;
  tdsAmount: number;
  netPaidAmount: number;
  remarks?: string | null;
  paidByName: string;
  items: PayoutSlipItem[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A4", margin: 40 });
      const chunks: Buffer[] = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      // Header Banner
      doc.rect(0, 0, doc.page.width, 96).fill("#0f172a");
      drawAmkaPdfEmblem(doc, 40, 24, 48);
      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(17)
        .text("AMKA EDULINK â€” AGENT PAYOUT SLIP", 100, 26);
      doc
        .fillColor("#93c5fd")
        .font("Helvetica")
        .fontSize(9.5)
        .text("Official Commission Disbursement Voucher", 100, 49);
      doc
        .fillColor("#e2e8f0")
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(`Voucher No: ${params.payoutVoucherNo}`, 360, 28, { width: 195, align: "right" });
      doc
        .fillColor("#cbd5e1")
        .font("Helvetica")
        .fontSize(8.5)
        .text(
          `Date: ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(params.payoutDate)}  |  Status: ${params.status}`,
          330,
          48,
          { width: 225, align: "right" }
        );

      let y = 114;

      if (params.status === "REVERSED") {
        doc.roundedRect(40, y, 515, 24, 4).fillAndStroke("#fef2f2", "#fca5a5");
        doc
          .fillColor("#b91c1c")
          .font("Helvetica-Bold")
          .fontSize(9.5)
          .text("VOIDED / REVERSED VOUCHER â€” DO NOT TREAT AS FINAL PAYMENT", 40, y + 7, {
            width: 515,
            align: "center",
          });
        y += 34;
      }

      // Agent & Payment Info Cards
      doc.roundedRect(40, y, 250, 96, 6).fillAndStroke("#f8fafc", "#e2e8f0");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.5).text("PAYEE / PARTNER AGENT", 52, y + 10);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(11).text(params.agencyName, 52, y + 25, { width: 226 });
      doc.font("Helvetica").fontSize(8.5).fillColor("#475569");
      doc.text(`${params.agentName}  (${params.agentCode})`, 52, y + 41);
      doc.text(`Phone: ${params.phone || "â€”"}  |  PAN: ${params.panNumber || "â€”"}`, 52, y + 54);
      doc.text(
        `Bank: ${params.bankName || "â€”"}${params.bankAccountNo ? ` Â· ${params.bankAccountNo}` : ""}`,
        52,
        y + 67,
        { width: 226 }
      );
      doc.text(`IFSC: ${params.ifscCode || "â€”"}  |  UPI: ${params.upiId || "â€”"}`, 52, y + 80, {
        width: 226,
      });

      doc.roundedRect(305, y, 250, 96, 6).fillAndStroke("#f8fafc", "#e2e8f0");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8.5).text("PAYMENT DETAILS", 317, y + 10);
      doc.fillColor("#0f172a").font("Helvetica").fontSize(8.8);
      doc.text(`Source Book: ${params.sourceAccountName}`, 317, y + 26, { width: 226 });
      doc.text(`Payment Mode: ${params.paymentMode.replace(/_/g, " ")}`, 317, y + 41);
      doc.text(`UTR / Ref No: ${params.referenceUtr || "â€”"}`, 317, y + 56, { width: 226 });
      doc.text(`Processed By: ${params.paidByName}`, 317, y + 71, { width: 226 });

      y += 112;

      // Settled Student Commissions Table
      doc.rect(40, y, 515, 22).fill("#eff6ff");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8);
      doc.text("#", 48, y + 7);
      doc.text("STUDENT / ENROLLMENT NO.", 70, y + 7);
      doc.text("COURSE", 280, y + 7);
      doc.text("COLLEGE", 415, y + 7);
      doc.text("SETTLED (INR)", 465, y + 7, { width: 82, align: "right" });
      y += 22;

      doc.font("Helvetica").fontSize(8.2).fillColor("#0f172a");
      if (params.items.length === 0) {
        doc.text("General Commission Settlement", 70, y + 7);
        doc.text(params.grossAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 }), 465, y + 7, {
          width: 82,
          align: "right",
        });
        y += 24;
      } else {
        params.items.forEach((item, idx) => {
          if (y > 700) {
            doc.addPage();
            y = 40;
          }
          doc.text(String(idx + 1), 48, y + 6);
          doc.font("Helvetica-Bold").text(item.studentName, 70, y + 5, { width: 205 });
          doc.font("Helvetica").fontSize(7.5).fillColor("#64748b").text(item.enrollmentNo, 70, y + 16);
          doc.fontSize(8.2).fillColor("#0f172a");
          doc.text(item.courseName, 280, y + 7, { width: 130 });
          doc.text(item.collegeCode, 415, y + 7);
          doc.font("Helvetica-Bold").text(
            item.amountSettled.toLocaleString("en-IN", { minimumFractionDigits: 2 }),
            465,
            y + 7,
            { width: 82, align: "right" }
          );
          doc.font("Helvetica");
          y += 28;
          doc.moveTo(40, y).lineTo(555, y).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
        });
      }

      y += 16;
      // Totals Box
      doc.roundedRect(330, y, 225, 76, 6).fillAndStroke("#f8fafc", "#cbd5e1");
      doc.font("Helvetica").fontSize(9).fillColor("#334155");
      doc.text("Gross Commission:", 344, y + 10);
      doc.text(`INR ${params.grossAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, 435, y + 10, {
        width: 108,
        align: "right",
      });
      doc.text("Less: TDS Deducted:", 344, y + 27);
      doc.text(`INR ${params.tdsAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, 435, y + 27, {
        width: 108,
        align: "right",
      });
      doc.moveTo(344, y + 45).lineTo(543, y + 45).strokeColor("#cbd5e1").lineWidth(0.8).stroke();
      doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#047857");
      doc.text("Net Paid:", 344, y + 52);
      doc.text(`INR ${params.netPaidAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, 425, y + 52, {
        width: 118,
        align: "right",
      });

      // Amount in Words
      doc.font("Helvetica-Bold").fontSize(8.2).fillColor("#475569").text("Amount in Words:", 40, y + 10);
      doc.font("Helvetica").fontSize(8.8).fillColor("#0f172a").text(
        amountToIndianWords(params.netPaidAmount),
        40,
        y + 23,
        { width: 275 }
      );
      if (params.remarks) {
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#475569").text("Remarks:", 40, y + 48);
        doc.font("Helvetica").fontSize(8.2).fillColor("#334155").text(params.remarks, 40, y + 60, { width: 275 });
      }

      y += 108;
      // Signature Footer
      doc.moveTo(40, y).lineTo(185, y).strokeColor("#94a3b8").lineWidth(0.7).stroke();
      doc.font("Helvetica").fontSize(8).fillColor("#475569").text("Partner Agent Signature", 40, y + 5, { width: 145, align: "center" });

      doc.moveTo(410, y).lineTo(555, y).strokeColor("#94a3b8").lineWidth(0.7).stroke();
      doc.text("Authorized Signatory (AMKA EduLink)", 410, y + 5, { width: 145, align: "center" });

      doc.fontSize(7.5).fillColor("#94a3b8").text(
        "This is a computer-generated voucher issued by AMKA EduLink ERP.",
        40,
        doc.page.height - 40,
        { width: 515, align: "center" }
      );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
