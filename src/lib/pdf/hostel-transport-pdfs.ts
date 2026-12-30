import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { GATE_PASS_TYPE_LABELS } from "@/lib/hostel-transport-2026";

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "â€”";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "â€”";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "â€”";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "â€”";
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function qrBuf(text: string): Promise<Buffer | null> {
  try {
    const url = await QRCode.toDataURL(text, { margin: 1, width: 120 });
    const b64 = url.split(",")[1];
    return b64 ? Buffer.from(b64, "base64") : null;
  } catch {
    return null;
  }
}

function header(
  doc: PDFKit.PDFDocument,
  margin: number,
  contentW: number,
  brandName: string,
  subtitle: string,
  rightTop: string,
  rightBot: string,
  logoBuffer?: Buffer | null
) {
  doc.roundedRect(margin, 20, contentW, 60, 6).fill("#1e3a8a");
  if (logoBuffer && logoBuffer.length > 0) {
    try {
      doc.roundedRect(margin + 10, 27, 46, 46, 6).fill("#ffffff");
      doc.image(logoBuffer, margin + 12, 29, { fit: [42, 42], align: "center", valign: "center" });
    } catch {
      drawAmkaPdfEmblem(doc, margin + 10, 27, 46);
    }
  } else {
    drawAmkaPdfEmblem(doc, margin + 10, 27, 46);
  }
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(13).text(brandName.toUpperCase(), margin + 66, 28, { width: contentW - 210, lineBreak: false, ellipsis: true });
  doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(9.5).text(subtitle.toUpperCase(), margin + 66, 48, { width: contentW - 210, lineBreak: false, ellipsis: true });
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8.5).text(rightTop, margin + contentW - 142, 33, { width: 132, align: "right", lineBreak: false, ellipsis: true });
  doc.fillColor("#bfdbfe").font("Helvetica").fontSize(7.2).text(rightBot, margin + contentW - 142, 48, { width: 132, align: "right", lineBreak: false, ellipsis: true });
}

function signatures(doc: PDFKit.PDFDocument, margin: number, contentW: number, y: number, labels: string[]) {
  const w = contentW / labels.length;
  labels.forEach((lbl, i) => {
    const x = margin + i * w;
    doc.moveTo(x + 18, y).lineTo(x + w - 18, y).strokeColor("#64748b").lineWidth(0.75).stroke();
    doc.fillColor("#1e293b").font("Helvetica-Bold").fontSize(7.5).text(lbl, x + 6, y + 5, { width: w - 12, align: "center" });
  });
}

export interface AllotmentSlipInput {
  brandName: string;
  logoBuffer?: Buffer | null;
  studentName: string;
  enrollmentNo: string;
  collegeName: string;
  courseName: string;
  phone: string;
  hostelName: string;
  hostelType: string;
  wardenName: string | null;
  wardenPhone: string | null;
  roomNo: string;
  floor: string | null;
  bedNo: number;
  startDate: Date | string;
  feeAmount: number;
  messFee: number;
  cautionDeposit: number;
  depositStatus: string;
  emergencyGuardian: string | null;
  guardianPhone: string | null;
}

export async function generateHostelAllotmentSlipPdf(data: AllotmentSlipInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 30 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 30;
    const w = doc.page.width - m * 2;
    header(doc, m, w, data.brandName, "Hostel Room Allotment Slip", `Room ${data.roomNo} / Bed ${data.bedNo}`, `Issued: ${fmtDate(new Date())}`, data.logoBuffer);

    let y = 100;
    const rows: Array<[string, string]> = [
      ["Student Name", data.studentName],
      ["Enrollment / ID", data.enrollmentNo],
      ["College & Course", `${data.collegeName} â€” ${data.courseName}`],
      ["Student Phone", data.phone || "â€”"],
      ["Emergency Guardian", `${data.emergencyGuardian || "â€”"} (${data.guardianPhone || "â€”"})`],
      ["Hostel Building", `${data.hostelName} (${data.hostelType})`],
      ["Room / Floor / Bed", `Room ${data.roomNo} Â· ${data.floor || "Ground"} Â· Bed ${data.bedNo}`],
      ["Warden Contact", `${data.wardenName || "â€”"} (${data.wardenPhone || "â€”"})`],
      ["Check-In Date", fmtDate(data.startDate)],
      ["Room Fee / Mess Fee", `INR ${data.feeAmount.toLocaleString("en-IN")}  +  INR ${data.messFee.toLocaleString("en-IN")} Mess`],
      ["Caution Deposit", `INR ${data.cautionDeposit.toLocaleString("en-IN")} (${data.depositStatus})`],
    ];

    doc.roundedRect(m, y, w, rows.length * 26 + 16, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    y += 10;
    rows.forEach(([k, v], i) => {
      if (i > 0) doc.moveTo(m + 14, y - 3).lineTo(m + w - 14, y - 3).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(8.2).text(k, m + 16, y + 4, { width: 150 });
      doc.fillColor("#0f172a").font(i === 0 || i === 6 ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).text(v, m + 170, y + 4, { width: w - 186 });
      y += 26;
    });

    y += 24;
    doc.roundedRect(m, y, w, 66, 5).fillAndStroke("#eff6ff", "#bfdbfe");
    doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8).text("HOSTEL RULES & DECLARATION", m + 12, y + 10);
    doc.fillColor("#334155").font("Helvetica").fontSize(7.5).text(
      "â€¢ Maintain strict discipline, quiet study hours, and cleanliness in rooms and common areas.\n" +
        "â€¢ No student may leave the hostel overnight without an approved Gate Pass & parent consent.\n" +
        "â€¢ Caution deposit is refundable only upon formal check-out with zero pending dues/damages.",
      m + 12,
      y + 24,
      { width: w - 24, lineGap: 3 }
    );

    signatures(doc, m, w, 540, ["Student Signature", "Hostel Warden", "Principal / Admin (Seal)"]);
    doc.end();
  });
}

export interface GatePassPdfInput {
  brandName: string;
  logoBuffer?: Buffer | null;
  passNo: string;
  passType: string;
  status: string;
  studentName: string;
  enrollmentNo: string;
  courseName: string;
  hostelName: string;
  roomNo: string;
  bedNo: number;
  destination: string;
  reason: string;
  outDatetime: Date | string;
  expectedReturnDatetime: Date | string;
  parentConsentVerified: boolean;
  guardianPhone: string | null;
}

export async function generateGatePassPdf(data: GatePassPdfInput): Promise<Buffer> {
  const qr = await qrBuf(`GATEPASS:${data.passNo}|${data.enrollmentNo}|${data.status}`);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A5", layout: "landscape", margin: 22 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 22;
    const w = doc.page.width - m * 2;
    header(doc, m, w, data.brandName, `Hostel Gate Pass â€” ${GATE_PASS_TYPE_LABELS[data.passType] || data.passType}`, data.passNo, `Status: ${data.status}`, data.logoBuffer);

    doc.roundedRect(m, 92, w - 100, 178, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    const rows: Array<[string, string]> = [
      ["Student", `${data.studentName} (${data.enrollmentNo})`],
      ["Course", data.courseName],
      ["Hostel / Room", `${data.hostelName} â€” Room ${data.roomNo} / Bed ${data.bedNo}`],
      ["Destination", data.destination],
      ["Reason", data.reason],
      ["Out Time", fmtDateTime(data.outDatetime)],
      ["Expected Return", fmtDateTime(data.expectedReturnDatetime)],
      ["Parent Consent", data.parentConsentVerified ? `VERIFIED (${data.guardianPhone || "on file"})` : "PENDING"],
    ];
    let y = 104;
    rows.forEach(([k, v]) => {
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(7.6).text(`${k}:`, m + 12, y, { width: 92 });
      doc.fillColor("#0f172a").font(k === "Student" || k === "Destination" ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(v, m + 106, y, { width: w - 220, lineBreak: false, ellipsis: true });
      y += 20;
    });

    const qrX = m + w - 90;
    doc.roundedRect(qrX, 92, 90, 112, 6).fillAndStroke("#ffffff", "#cbd5e1");
    if (qr) doc.image(qr, qrX + 10, 100, { width: 70, height: 70 });
    doc.fillColor("#475569").font("Helvetica-Bold").fontSize(6.5).text("SECURITY SCAN", qrX + 2, 177, { width: 86, align: "center" });
    doc.fillColor("#1e3a8a").font("Helvetica").fontSize(6).text(data.passNo, qrX + 2, 188, { width: 86, align: "center" });

    signatures(doc, m, w, 344, ["Student Sign", "Warden Sign", "Security Gate (Out / In)"]);
    doc.end();
  });
}

export async function generateHostelRosterPdf(
  brandName: string,
  title: string,
  rows: Array<{ hostel: string; room: string; bed: string; student: string; enroll: string; course: string; phone: string; due: number }>,
  logoBuffer?: Buffer | null
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 22 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 22;
    const w = doc.page.width - m * 2;
    header(doc, m, w, brandName, title, `${rows.length} Active Boarders`, fmtDate(new Date()), logoBuffer);

    let y = 94;
    const cols = [
      { l: "Hostel", w: 120 },
      { l: "Room / Bed", w: 72 },
      { l: "Enrollment", w: 80 },
      { l: "Student Name", w: 138 },
      { l: "Course", w: 148 },
      { l: "Phone", w: 88 },
      { l: "Pending Dues", w: w - 646 },
    ];
    const drawHead = () => {
      doc.rect(m, y, w, 22).fill("#0f172a");
      let x = m;
      cols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.2).text(c.l, x + 4, y + 7, { width: c.w - 8 });
        x += c.w;
      });
      y += 22;
    };
    drawHead();
    rows.forEach((r, i) => {
      if (y > 540) {
        doc.addPage();
        y = 26;
        drawHead();
      }
      doc.rect(m, y, w, 20).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      const vals = [r.hostel, `${r.room} / ${r.bed}`, r.enroll, r.student, r.course, r.phone, r.due > 0 ? `INR ${r.due.toLocaleString("en-IN")}` : "Clear"];
      vals.forEach((v, ci) => {
        doc.fillColor(ci === 6 && r.due > 0 ? "#991b1b" : "#0f172a").font(ci === 3 || ci === 6 ? "Helvetica-Bold" : "Helvetica").fontSize(6.8).text(v, x + 4, y + 6.5, { width: cols[ci].w - 8, lineBreak: false, ellipsis: true });
        x += cols[ci].w;
      });
      y += 20;
    });
    doc.end();
  });
}

export async function generateBusManifestPdf(
  brandName: string,
  routeName: string,
  vehicleInfo: string,
  rows: Array<{ passNo: string; stop: string; pickup: string; enroll: string; student: string; course: string; phone: string }>,
  logoBuffer?: Buffer | null
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 26 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 26;
    const w = doc.page.width - m * 2;
    header(doc, m, w, brandName, `Bus Passenger Manifest â€” ${routeName}`, `${rows.length} Passengers`, vehicleInfo, logoBuffer);

    let y = 96;
    const cols = [
      { l: "Pass No.", w: 72 },
      { l: "Stop & Time", w: 112 },
      { l: "Enroll No.", w: 72 },
      { l: "Student", w: 120 },
      { l: "Course", w: 94 },
      { l: "Phone", w: w - 470 },
    ];
    const drawHead = () => {
      doc.rect(m, y, w, 22).fill("#0f172a");
      let x = m;
      cols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7).text(c.l, x + 4, y + 7, { width: c.w - 8 });
        x += c.w;
      });
      y += 22;
    };
    drawHead();
    rows.forEach((r, i) => {
      if (y > 760) {
        doc.addPage();
        y = 30;
        drawHead();
      }
      doc.rect(m, y, w, 21).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      const vals = [r.passNo, `${r.stop}${r.pickup ? ` (${r.pickup})` : ""}`, r.enroll, r.student, r.course, r.phone];
      vals.forEach((v, ci) => {
        doc.fillColor("#0f172a").font(ci === 0 || ci === 3 ? "Helvetica-Bold" : "Helvetica").fontSize(6.8).text(v, x + 4, y + 6.5, { width: cols[ci].w - 8, lineBreak: false, ellipsis: true });
        x += cols[ci].w;
      });
      y += 21;
    });
    signatures(doc, m, w, Math.min(780, y + 54), ["Driver Signature", "Transport Coordinator"]);
    doc.end();
  });
}

export async function generateBulkBusPassesPdf(
  brandName: string,
  passes: Array<{
    passNo: string;
    studentName: string;
    enrollmentNo: string;
    collegeName: string;
    courseName: string;
    routeName: string;
    stopName: string;
    pickupTime: string;
    vehicleNo: string;
    driverPhone: string;
  }>,
  logoBuffer?: Buffer | null
): Promise<Buffer> {
  const qrs = await Promise.all(passes.map((p) => qrBuf(`BUSPASS:${p.passNo}|${p.enrollmentNo}|${p.routeName}`)));
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 24, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // 4 crisp wallet/ID cards per A4 page (2 columns x 2 rows)
    const cardW = 262;
    const cardH = 340;
    const gapX = 23;
    const gapY = 30;

    passes.forEach((p, idx) => {
      if (idx % 4 === 0) doc.addPage();
      const slot = idx % 4;
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      const x = 24 + col * (cardW + gapX);
      const y = 30 + row * (cardH + gapY);

      doc.roundedRect(x, y, cardW, cardH, 8).fillAndStroke("#ffffff", "#94a3b8");
      doc.roundedRect(x, y, cardW, 56, 8).fill("#1e3a8a");
      if (logoBuffer && logoBuffer.length > 0) {
        try {
          doc.roundedRect(x + 10, y + 10, 34, 34, 5).fill("#ffffff");
          doc.image(logoBuffer, x + 12, y + 12, { fit: [30, 30] });
        } catch {
          drawAmkaPdfEmblem(doc, x + 10, y + 10, 34);
        }
      } else {
        drawAmkaPdfEmblem(doc, x + 10, y + 10, 34);
      }
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10).text(brandName, x + 52, y + 14, { width: 198, lineBreak: false, ellipsis: true });
      doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(8).text("STUDENT BUS PASS", x + 52, y + 30);

      doc.roundedRect(x + 14, y + 66, cardW - 28, 22, 4).fill("#dcfce7");
      doc.fillColor("#166534").font("Helvetica-Bold").fontSize(9.5).text(p.passNo, x + 14, y + 72, { width: cardW - 28, align: "center" });

      const rows: Array<[string, string]> = [
        ["Student", p.studentName],
        ["Enroll No.", p.enrollmentNo],
        ["College", p.collegeName],
        ["Course", p.courseName],
        ["Route", p.routeName],
        ["Stop & Time", `${p.stopName}${p.pickupTime ? ` (${p.pickupTime})` : ""}`],
        ["Bus / Driver", `${p.vehicleNo} Â· ${p.driverPhone}`],
      ];
      let ry = y + 100;
      rows.forEach(([k, v]) => {
        doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.8).text(`${k}:`, x + 14, ry, { width: 62 });
        doc.fillColor("#0f172a").font(k === "Student" || k === "Bus / Driver" ? "Helvetica-Bold" : "Helvetica").fontSize(7.4).text(v, x + 76, ry, { width: cardW - 90, lineBreak: false, ellipsis: true });
        ry += 20;
      });

      if (qrs[idx]) {
        doc.image(qrs[idx]!, x + cardW / 2 - 36, y + 244, { width: 72, height: 72 });
      }
      doc.fillColor("#64748b").font("Helvetica").fontSize(6.5).text("Scan to Verify Â· Non-transferable", x + 10, y + 321, { width: cardW - 20, align: "center" });
    });

    doc.end();
  });
}
