import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/logo-emblem";

export interface IdCardPrintItem {
  cardNo: string;
  qrToken: string;
  holderType: "STUDENT" | "STAFF";
  fullName: string;
  identifier: string; // Enrollment No or Employee Code
  subtitle: string;   // Course or Designation / Dept
  phone: string;
  validUntil: Date;
  collegeName: string;
  collegeCode: string;
}

async function drawSingleCard(
  doc: PDFKit.PDFDocument,
  card: IdCardPrintItem,
  x: number,
  y: number,
  w: number,
  h: number
) {
  // Outer card frame
  doc.roundedRect(x, y, w, h, 8).fillAndStroke("#ffffff", "#cbd5e1");

  // Header strip
  doc.save();
  doc.roundedRect(x, y, w, h, 8).clip();
  doc.rect(x, y, w, 34).fill(card.holderType === "STUDENT" ? "#1e3a8a" : "#0f172a");
  doc.restore();

  drawAmkaPdfEmblem(doc, x + 9, y + 6, 22);
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(9.5).text(card.collegeCode, x + 36, y + 7);
  doc
    .font("Helvetica")
    .fontSize(6.5)
    .fillColor("#dbeafe")
    .text(card.collegeName.slice(0, 34), x + 36, y + 20, { width: w - 98 });

  doc
    .roundedRect(x + w - 58, y + 9, 48, 16, 4)
    .fill(card.holderType === "STUDENT" ? "#3b82f6" : "#f59e0b");
  doc
    .fillColor(card.holderType === "STUDENT" ? "#ffffff" : "#0f172a")
    .font("Helvetica-Bold")
    .fontSize(6.5)
    .text(card.holderType, x + w - 58, y + 14, { width: 48, align: "center" });

  // Photo placeholder box (left)
  doc.roundedRect(x + 12, y + 46, 52, 62, 4).fillAndStroke("#f1f5f9", "#cbd5e1");
  doc
    .fillColor("#94a3b8")
    .font("Helvetica-Bold")
    .fontSize(14)
    .text(
      card.fullName
        .split(" ")
        .slice(0, 2)
        .map((p) => p[0] ?? "")
        .join("")
        .toUpperCase(),
      x + 12,
      y + 70,
      { width: 52, align: "center" }
    );

  // Holder details
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10).text(card.fullName.slice(0, 24), x + 74, y + 46, { width: w - 84 });
  doc.fillColor("#1d4ed8").font("Helvetica-Bold").fontSize(8).text(card.identifier, x + 74, y + 61);
  doc.fillColor("#475569").font("Helvetica").fontSize(7.5).text(card.subtitle.slice(0, 28), x + 74, y + 73, { width: w - 84 });
  doc.fillColor("#64748b").fontSize(7).text(`Ph: ${card.phone || "—"}`, x + 74, y + 86);
  doc.text(`Card: ${card.cardNo}`, x + 74, y + 97);

  // QR Code (bottom-right)
  const qrPayload = JSON.stringify({
    v: 1,
    college: card.collegeCode,
    card: card.cardNo,
    token: card.qrToken,
  });
  const qrPng = await QRCode.toBuffer(qrPayload, {
    width: 120,
    margin: 0,
    color: { dark: "#0f172a", light: "#ffffff" },
  });
  doc.image(qrPng, x + w - 58, y + h - 58, { width: 46, height: 46 });

  // Validity footer
  const validStr = card.validUntil.toISOString().slice(0, 10);
  doc.fillColor("#64748b").font("Helvetica").fontSize(6.8).text(`Valid Until: ${validStr}`, x + 12, y + h - 22);
  doc.fillColor("#94a3b8").text("Amka EduLink Verified ID", x + 12, y + h - 12);
}

/** Generates a printable A4 PDF containing 1 or more QR ID cards in a 2×4 grid. */
export async function generateIdCardsPdf(cards: IdCardPrintItem[]): Promise<Buffer> {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A4", margin: 28 });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const cardW = 256;
      const cardH = 168;
      const gapX = 24;
      const gapY = 20;
      const startX = 28;
      const startY = 34;

      for (let i = 0; i < cards.length; i++) {
        const slot = i % 8;
        if (i > 0 && slot === 0) doc.addPage();
        const col = slot % 2;
        const row = Math.floor(slot / 2);
        const x = startX + col * (cardW + gapX);
        const y = startY + row * (cardH + gapY);
        await drawSingleCard(doc, cards[i], x, y, cardW, cardH);
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
