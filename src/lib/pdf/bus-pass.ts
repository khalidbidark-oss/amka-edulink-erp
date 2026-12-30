import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";

export interface BusPassData {
  passNo: string;
  studentName: string;
  enrollmentNo: string;
  collegeName: string;
  collegeCode: string;
  courseName: string;
  phone: string;
  routeName: string;
  routeCode: string | null;
  stopName: string;
  pickupTime: string | null;
  dropTime: string | null;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  startDate: Date;
  feeAmount: number;
  billingCycle: string;
}

export async function generateBusPassPdf(data: BusPassData): Promise<Buffer> {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A5", layout: "landscape", margin: 24 });
      const chunks: Buffer[] = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const pageW = doc.page.width;
      const pageH = doc.page.height;

      // Outer border card
      doc.roundedRect(18, 18, pageW - 36, pageH - 36, 12).fillAndStroke("#ffffff", "#cbd5e1");

      // Header Banner
      doc.save();
      doc.roundedRect(18, 18, pageW - 36, pageH - 36, 12).clip();
      doc.rect(18, 18, pageW - 36, 62).fill("#1e3a8a");
      doc.restore();

      drawAmkaPdfEmblem(doc, 32, 28, 42);
      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(15)
        .text("AMKA EduLink â€” Student Bus Pass", 86, 31);
      doc
        .fillColor("#bfdbfe")
        .font("Helvetica")
        .fontSize(9.5)
        .text(`${data.collegeName} (${data.collegeCode})`, 86, 52);

      // Pass Number Pill
      doc.roundedRect(pageW - 148, 34, 114, 28, 6).fill("#34d399");
      doc
        .fillColor("#064e3b")
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(data.passNo, pageW - 148, 43, { width: 114, align: "center" });

      // Photo Initials Box
      const initials = data.studentName
        .split(" ")
        .slice(0, 2)
        .map((p) => p[0] ?? "")
        .join("")
        .toUpperCase();
      doc.roundedRect(34, 98, 76, 92, 8).fillAndStroke("#eff6ff", "#bfdbfe");
      doc
        .fillColor("#1d4ed8")
        .font("Helvetica-Bold")
        .fontSize(26)
        .text(initials, 34, 132, { width: 76, align: "center" });

      // Student Details
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(14).text(data.studentName, 126, 98, { width: 290 });
      doc.fillColor("#1d4ed8").font("Helvetica-Bold").fontSize(10).text(`ID: ${data.enrollmentNo}`, 126, 118);
      doc.fillColor("#475569").font("Helvetica").fontSize(9.5).text(`Course: ${data.courseName}`, 126, 134);
      doc.fillColor("#475569").text(`Phone: ${data.phone || "â€”"}`, 126, 149);
      doc.fillColor("#475569").text(`Valid From: ${data.startDate.toISOString().slice(0, 10)}`, 126, 164);

      // QR Code on right
      const qrPayload = JSON.stringify({
        type: "BUS_PASS",
        passNo: data.passNo,
        student: data.enrollmentNo,
        college: data.collegeCode,
        route: data.routeName,
        stop: data.stopName,
      });
      const qrPng = await QRCode.toBuffer(qrPayload, {
        width: 160,
        margin: 0,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      doc.image(qrPng, pageW - 122, 98, { width: 88, height: 88 });
      doc
        .fillColor("#64748b")
        .font("Helvetica")
        .fontSize(7)
        .text("Scan to Verify", pageW - 122, 189, { width: 88, align: "center" });

      // Divider
      doc.moveTo(34, 210).lineTo(pageW - 34, 210).strokeColor("#e2e8f0").lineWidth(1).stroke();

      // Route & Vehicle Info Grid
      const gridY = 224;
      doc.roundedRect(34, gridY, pageW - 68, 110, 8).fillAndStroke("#f8fafc", "#e2e8f0");

      const leftX = 48;
      const rightX = pageW / 2 + 12;

      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(8).text("ROUTE & BOARDING STOP", leftX, gridY + 12);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(11).text(
        `${data.routeName}${data.routeCode ? ` (${data.routeCode})` : ""}`,
        leftX,
        gridY + 26
      );
      doc.fillColor("#334155").font("Helvetica").fontSize(9.5).text(`Stop: ${data.stopName}`, leftX, gridY + 44);
      doc.text(`Pickup: ${data.pickupTime || "â€”"}   Drop: ${data.dropTime || "â€”"}`, leftX, gridY + 61);
      doc.fillColor("#1e40af").font("Helvetica-Bold").text(
        `Fee: INR ${data.feeAmount.toLocaleString("en-IN")} / ${data.billingCycle.toLowerCase()}`,
        leftX,
        gridY + 80
      );

      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(8).text("VEHICLE & DRIVER", rightX, gridY + 12);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(11).text(data.vehicleNo, rightX, gridY + 26);
      doc.fillColor("#334155").font("Helvetica").fontSize(9.5).text(`Driver: ${data.driverName}`, rightX, gridY + 44);
      doc.text(`Driver Phone: ${data.driverPhone}`, rightX, gridY + 61);
      doc.fillColor("#64748b").fontSize(8.5).text("Keep this pass handy while boarding.", rightX, gridY + 82);

      // Footer
      doc
        .fillColor("#94a3b8")
        .font("Helvetica")
        .fontSize(8)
        .text(
          "Issued by AMKA EduLink Multi-College ERP Â· This pass is non-transferable.",
          34,
          pageH - 42,
          { width: pageW - 68, align: "center" }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
