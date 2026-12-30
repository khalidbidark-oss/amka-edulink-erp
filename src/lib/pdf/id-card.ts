import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { DEFAULT_BACK_INSTRUCTIONS } from "@/lib/id-cards-2026";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";

const MM_TO_PT = 2.83464567;
const CR80_LONG = 85.6 * MM_TO_PT; // 242.65 pt
const CR80_SHORT = 54 * MM_TO_PT;  // 153.07 pt

export interface IdCardPrintItem {
  cardNo: string;
  qrToken: string;
  verifyUrl?: string;
  holderType: "STUDENT" | "STAFF";
  fullName: string;
  identifier: string; // Enrollment No or Employee Code
  subtitle: string;   // Course/Year or Designation/Dept
  phone: string;
  bloodGroup?: string | null;
  emergencyPhone?: string | null;
  hostelBusTag?: string | null;
  validUntil: Date;
  validityLabel?: string | null;
  collegeName: string;
  collegeCode: string;
  collegeAddress?: string | null;
  collegePhone?: string | null;
  orientation?: "PORTRAIT" | "LANDSCAPE";
  accentColor?: string;
  showBloodGroup?: boolean;
  showEmergencyPhone?: boolean;
  showHostelBusBadge?: boolean;
  backSideInstructions?: string | null;
  photoBuffer?: Buffer | null;
  logoBuffer?: Buffer | null;
  signatureBuffer?: Buffer | null;
}

export async function loadImageBufferForPdf(driver: string | null | undefined, key: string | null | undefined): Promise<Buffer | null> {
  if (!key) return null;
  try {
    const d = driver || "blob";
    if (d === "blob") {
      const result = await readPrivateBlobObject(key);
      if (!result || result.statusCode !== 200) return null;
      const chunks: Buffer[] = [];
      const reader = result.stream.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    }
    if (d === "local") return await readLocalPrivateObject(key);
    return null;
  } catch {
    return null;
  }
}

export function dataUriToBuffer(uri: string | null | undefined): Buffer | null {
  if (!uri) return null;
  const match = uri.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);
  if (!match) return null;
  try {
    return Buffer.from(match[2], "base64");
  } catch {
    return null;
  }
}

function drawCropMarks(doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number) {
  const len = 6;
  doc.save().strokeColor("#94a3b8").lineWidth(0.4);
  // Top-left
  doc.moveTo(x - len, y).lineTo(x - 1, y).moveTo(x, y - len).lineTo(x, y - 1).stroke();
  // Top-right
  doc.moveTo(x + w + 1, y).lineTo(x + w + len, y).moveTo(x + w, y - len).lineTo(x + w, y - 1).stroke();
  // Bottom-left
  doc.moveTo(x - len, y + h).lineTo(x - 1, y + h).moveTo(x, y + h + 1).lineTo(x, y + h + len).stroke();
  // Bottom-right
  doc.moveTo(x + w + 1, y + h).lineTo(x + w + len, y + h).moveTo(x + w, y + h + 1).lineTo(x + w, y + h + len).stroke();
  doc.restore();
}

function initialsOf(name: string): string {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase() || "ID";
}

function drawFrontCard(
  doc: PDFKit.PDFDocument,
  card: IdCardPrintItem,
  qrPng: Buffer,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const accent = card.accentColor || (card.holderType === "STUDENT" ? "#1e3a8a" : "#0f172a");
  const isPortrait = h > w;

  doc.roundedRect(x, y, w, h, 6).fillAndStroke("#ffffff", "#cbd5e1");

  const headerH = isPortrait ? 44 : 31;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, headerH).fill(accent);
  doc.restore();

  // Brand / custom logo
  const logoSize = isPortrait ? 24 : 20;
  if (card.logoBuffer && card.logoBuffer.length > 0) {
    try {
      doc.roundedRect(x + 7, y + 6, logoSize, logoSize, 3).fill("#ffffff");
      doc.image(card.logoBuffer, x + 8, y + 7, { fit: [logoSize - 2, logoSize - 2] });
    } catch {
      drawAmkaPdfEmblem(doc, x + 7, y + 6, logoSize);
    }
  } else {
    drawAmkaPdfEmblem(doc, x + 7, y + 6, logoSize);
  }

  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(isPortrait ? 7.4 : 7.8).text(
    card.collegeName.toUpperCase(),
    x + 7 + logoSize + 5,
    y + (isPortrait ? 8 : 6),
    { width: w - logoSize - 56, lineBreak: false, ellipsis: true }
  );
  doc.fillColor("#dbeafe").font("Helvetica").fontSize(5.8).text(
    card.holderType === "STUDENT" ? "STUDENT IDENTITY CARD" : "FACULTY / STAFF ID CARD",
    x + 7 + logoSize + 5,
    y + (isPortrait ? 21 : 17),
    { width: w - logoSize - 56, lineBreak: false }
  );

  doc.roundedRect(x + w - 40, y + 7, 34, 13, 3).fill(card.holderType === "STUDENT" ? "#3b82f6" : "#f59e0b");
  doc.fillColor(card.holderType === "STUDENT" ? "#ffffff" : "#0f172a").font("Helvetica-Bold").fontSize(5.2).text(
    card.holderType === "STUDENT" ? "STUDENT" : "FACULTY",
    x + w - 40,
    y + 11,
    { width: 34, align: "center" }
  );

  if (isPortrait) {
    const pSize = 62;
    const px = x + (w - pSize) / 2;
    const py = y + headerH + 8;
    doc.roundedRect(px, py, pSize, pSize + 10, 5).fillAndStroke("#f1f5f9", accent);
    if (card.photoBuffer && card.photoBuffer.length > 0) {
      try {
        doc.save();
        doc.roundedRect(px + 1, py + 1, pSize - 2, pSize + 8, 4).clip();
        doc.image(card.photoBuffer, px + 1, py + 1, { width: pSize - 2, height: pSize + 8, fit: [pSize - 2, pSize + 8] });
        doc.restore();
      } catch {
        doc.fillColor("#94a3b8").font("Helvetica-Bold").fontSize(16).text(initialsOf(card.fullName), px, py + 26, { width: pSize, align: "center" });
      }
    } else {
      doc.fillColor("#94a3b8").font("Helvetica-Bold").fontSize(16).text(initialsOf(card.fullName), px, py + 26, { width: pSize, align: "center" });
    }

    let ty = py + pSize + 16;
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.5).text(card.fullName, x + 8, ty, { width: w - 16, align: "center", lineBreak: false, ellipsis: true });
    ty += 12;
    doc.fillColor(accent).font("Helvetica-Bold").fontSize(7.2).text(card.identifier, x + 8, ty, { width: w - 16, align: "center" });
    ty += 10;
    doc.fillColor("#334155").font("Helvetica").fontSize(6.2).text(card.subtitle, x + 8, ty, { width: w - 16, align: "center", lineBreak: false, ellipsis: true });
    ty += 10;
    if (card.showBloodGroup && card.bloodGroup) {
      doc.fillColor("#991b1b").font("Helvetica-Bold").fontSize(6).text(`Blood: ${card.bloodGroup}`, x + 8, ty, { width: w - 16, align: "center" });
      ty += 9;
    }
    if (card.showHostelBusBadge && card.hostelBusTag) {
      doc.fillColor("#065f46").font("Helvetica-Bold").fontSize(5.8).text(card.hostelBusTag, x + 8, ty, { width: w - 16, align: "center" });
    }

    doc.image(qrPng, x + (w - 34) / 2, y + h - 54, { width: 34, height: 34 });
    doc.fillColor("#475569").font("Helvetica").fontSize(5.4).text(card.cardNo, x + 6, y + h - 16, { width: w - 12, align: "center" });
    doc.fillColor("#64748b").fontSize(5).text(card.validityLabel || `Valid: ${card.validUntil.toISOString().slice(0, 10)}`, x + 6, y + h - 9, { width: w - 12, align: "center" });
    return;
  }

  // Landscape Front (CR80 standard 85.6mm x 54mm)
  const photoW = 48;
  const photoH = 58;
  const px = x + 9;
  const py = y + headerH + 9;
  doc.roundedRect(px, py, photoW, photoH, 4).fillAndStroke("#f1f5f9", accent);
  if (card.photoBuffer && card.photoBuffer.length > 0) {
    try {
      doc.save();
      doc.roundedRect(px + 1, py + 1, photoW - 2, photoH - 2, 3).clip();
      doc.image(card.photoBuffer, px + 1, py + 1, { width: photoW - 2, height: photoH - 2, fit: [photoW - 2, photoH - 2] });
      doc.restore();
    } catch {
      doc.fillColor("#94a3b8").font("Helvetica-Bold").fontSize(13).text(initialsOf(card.fullName), px, py + 22, { width: photoW, align: "center" });
    }
  } else {
    doc.fillColor("#94a3b8").font("Helvetica-Bold").fontSize(13).text(initialsOf(card.fullName), px, py + 22, { width: photoW, align: "center" });
  }

  const tx = px + photoW + 9;
  const tw = w - (tx - x) - 52;
  let ty = py;
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.8).text(card.fullName, tx, ty, { width: tw + 40, lineBreak: false, ellipsis: true });
  ty += 12;
  doc.fillColor(accent).font("Helvetica-Bold").fontSize(7.2).text(card.identifier, tx, ty, { width: tw, lineBreak: false });
  ty += 10;
  doc.fillColor("#334155").font("Helvetica").fontSize(6.4).text(card.subtitle, tx, ty, { width: tw + 34, lineBreak: false, ellipsis: true });
  ty += 10;
  doc.fillColor("#475569").fontSize(5.9).text(`Ph: ${card.phone || "â€”"}`, tx, ty, { width: tw });
  ty += 9;
  if (card.showBloodGroup && card.bloodGroup) {
    doc.fillColor("#991b1b").font("Helvetica-Bold").fontSize(5.9).text(`Blood: ${card.bloodGroup}`, tx, ty, { width: tw });
    ty += 8;
  }
  if (card.showHostelBusBadge && card.hostelBusTag) {
    doc.fillColor("#065f46").font("Helvetica-Bold").fontSize(5.5).text(card.hostelBusTag, tx, ty, { width: tw });
  }

  // QR Code bottom-right
  doc.image(qrPng, x + w - 48, y + h - 49, { width: 40, height: 40 });

  // Bottom bar
  doc.rect(x, y + h - 18, w - 52, 18).fill("#f8fafc");
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(5.8).text(card.cardNo, x + 9, y + h - 14);
  doc.fillColor("#64748b").font("Helvetica").fontSize(5.4).text(
    card.validityLabel || `Valid Until: ${card.validUntil.toISOString().slice(0, 10)}`,
    x + 9,
    y + h - 7
  );
  if (card.signatureBuffer) {
    try {
      doc.image(card.signatureBuffer, x + 94, y + h - 29, { fit: [42, 14] });
    } catch {
      // skip invalid sig image
    }
  }
  doc.fillColor("#334155").font("Helvetica-Bold").fontSize(4.7).text("Authorised Sign.", x + 94, y + h - 12, { width: 46, align: "center" });
}

function drawBackCard(
  doc: PDFKit.PDFDocument,
  card: IdCardPrintItem,
  qrPng: Buffer,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const accent = card.accentColor || "#1e3a8a";
  doc.roundedRect(x, y, w, h, 6).fillAndStroke("#ffffff", "#cbd5e1");
  doc.save();
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, 18).fill(accent);
  doc.restore();
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.2).text("TERMS, RULES & RETURN ADDRESS", x + 8, y + 6, { width: w - 16, align: "center" });

  let ty = y + 25;
  const instructions = card.backSideInstructions?.trim() || DEFAULT_BACK_INSTRUCTIONS;
  doc.fillColor("#334155").font("Helvetica").fontSize(5.4).text(instructions, x + 10, ty, {
    width: w - 20,
    lineGap: 1.5,
  });

  if (card.showEmergencyPhone && (card.emergencyPhone || card.collegePhone)) {
    doc.fillColor("#991b1b").font("Helvetica-Bold").fontSize(5.8).text(
      `Emergency: ${card.emergencyPhone || card.collegePhone}`,
      x + 10,
      y + h - 54,
      { width: w - 62 }
    );
  }
  if (card.collegeAddress) {
    doc.fillColor("#475569").font("Helvetica").fontSize(5.2).text(card.collegeAddress, x + 10, y + h - 44, {
      width: w - 64,
      height: 24,
      ellipsis: true,
    });
  }

  doc.image(qrPng, x + w - 46, y + h - 47, { width: 38, height: 38 });
  doc.fillColor("#475569").font("Helvetica-Bold").fontSize(4.6).text("SCAN TO VERIFY", x + w - 50, y + h - 8, { width: 46, align: "center" });
  doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(5.5).text(`${card.cardNo} Â· ${card.collegeCode}`, x + 10, y + h - 12);
}

/**
 * Generates exact CR80 PVC-ready PDF (85.6mm Ã— 54mm): Page 1 = Front, Page 2 = Back.
 */
export async function generateCr80PvcCardPdf(card: IdCardPrintItem): Promise<Buffer> {
  const qrPayload = card.verifyUrl || `https://amka-edulink-erp.vercel.app/verify/id/${card.qrToken}`;
  const qrPng = await QRCode.toBuffer(qrPayload, {
    width: 240,
    margin: 0,
    color: { dark: "#0f172a", light: "#ffffff" },
  });
  const isPortrait = card.orientation === "PORTRAIT";
  const pageW = isPortrait ? CR80_SHORT : CR80_LONG;
  const pageH = isPortrait ? CR80_LONG : CR80_SHORT;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [pageW, pageH], margin: 0, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.addPage();
    drawFrontCard(doc, card, qrPng, 0, 0, pageW, pageH);
    doc.addPage();
    drawBackCard(doc, card, qrPng, 0, 0, pageW, pageH);
    doc.end();
  });
}

/**
 * Generates printable A4 PDF sheet with crop/cut marks.
 * Arranges 8 cards (4 pairs of Front+Back side-by-side) or 10 Front cards per A4 page.
 */
export async function generateIdCardsPdf(
  cards: IdCardPrintItem[],
  layout: 8 | 10 = 8
): Promise<Buffer> {
  const qrs = await Promise.all(
    cards.map((c) =>
      QRCode.toBuffer(c.verifyUrl || `https://amka-edulink-erp.vercel.app/verify/id/${c.qrToken}`, {
        width: 160,
        margin: 0,
        color: { dark: "#0f172a", light: "#ffffff" },
      })
    )
  );

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 22, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    if (layout === 8) {
      // 4 Front+Back pairs per A4 page with crop marks
      const cardW = CR80_LONG;
      const cardH = CR80_SHORT;
      const startX = (595.28 - (cardW * 2 + 24)) / 2;
      const gapY = 24;
      const startY = 38;

      cards.forEach((c, i) => {
        const slot = i % 4;
        if (slot === 0) doc.addPage();
        const y = startY + slot * (cardH + gapY);
        drawCropMarks(doc, startX, y, cardW, cardH);
        drawFrontCard(doc, c, qrs[i], startX, y, cardW, cardH);
        drawCropMarks(doc, startX + cardW + 24, y, cardW, cardH);
        drawBackCard(doc, c, qrs[i], startX + cardW + 24, y, cardW, cardH);
      });
    } else {
      // 10 Front cards per A4 page (2 cols x 5 rows)
      const cardW = 240;
      const cardH = 148;
      const gapX = 24;
      const gapY = 14;
      const startX = (595.28 - (cardW * 2 + gapX)) / 2;
      const startY = 24;

      cards.forEach((c, i) => {
        const slot = i % 10;
        if (slot === 0) doc.addPage();
        const col = slot % 2;
        const row = Math.floor(slot / 2);
        const x = startX + col * (cardW + gapX);
        const y = startY + row * (cardH + gapY);
        drawCropMarks(doc, x, y, cardW, cardH);
        drawFrontCard(doc, c, qrs[i], x, y, cardW, cardH);
      });
    }

    doc.end();
  });
}
