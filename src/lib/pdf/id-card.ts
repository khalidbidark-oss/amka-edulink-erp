import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import sharp from "sharp";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { DEFAULT_BACK_INSTRUCTIONS } from "@/lib/id-cards-2026";
import {
  formatIdCardDob,
  resolveIdCardFields,
  type ResolvedIdCardFieldsResult,
} from "@/lib/id-card-fields";
import {
  getPdfKitFonts,
  sanitizeIdCardDesignConfig,
  type IdCardDesignConfig,
} from "@/lib/id-card-design";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";

const MM_TO_PT = 2.83464567;
const CR80_LONG = 85.6 * MM_TO_PT; // 242.65 pt
const CR80_SHORT = 53.98 * MM_TO_PT; // 153.01 pt

export interface IdCardPrintItem {
  cardNo: string;
  qrToken: string;
  verifyUrl?: string;
  holderType: "STUDENT" | "STAFF";
  fullName: string;
  identifier: string;
  subtitle: string;
  phone: string;
  dob?: Date | string | null;
  fatherName?: string | null;
  bloodGroup?: string | null;
  academicSession?: string | null;
  campusSection?: string | null;
  studentAddress?: string | null;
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
  fieldConfigJson?: unknown;
  designConfigJson?: unknown;
  resolvedFields?: ResolvedIdCardFieldsResult;
  photoBuffer?: Buffer | null;
  logoBuffer?: Buffer | null;
  signatureBuffer?: Buffer | null;
}

export async function normalizePhotoBufferForPdf(
  raw: Buffer | null | undefined
): Promise<Buffer | null> {
  if (!raw || raw.length === 0) return null;
  try {
    return await sharp(raw)
      .rotate()
      .resize(300, 360, { fit: "cover" })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function loadImageBufferForPdf(
  driver: string | null | undefined,
  key: string | null | undefined
): Promise<Buffer | null> {
  if (!key || !key.trim()) return null;
  const trimmedKey = key.trim();

  try {
    let rawBuffer: Buffer | null = null;

    if (trimmedKey.startsWith("http://") || trimmedKey.startsWith("https://")) {
      const resp = await fetch(trimmedKey, { cache: "no-store" });
      if (resp.ok) {
        rawBuffer = Buffer.from(await resp.arrayBuffer());
      }
    } else if (driver === "cloudinary") {
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
      if (cloudName) {
        const url = `https://res.cloudinary.com/${cloudName}/image/upload/${trimmedKey}`;
        const resp = await fetch(url, { cache: "no-store" });
        if (resp.ok) {
          rawBuffer = Buffer.from(await resp.arrayBuffer());
        }
      }
    } else if (driver === "local") {
      rawBuffer = await readLocalPrivateObject(trimmedKey);
    } else {
      const result = await readPrivateBlobObject(trimmedKey);
      if (result && result.statusCode === 200) {
        const chunks: Buffer[] = [];
        const reader = result.stream.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) chunks.push(Buffer.from(value));
        }
        rawBuffer = Buffer.concat(chunks);
      }
    }

    return await normalizePhotoBufferForPdf(rawBuffer);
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
  doc.moveTo(x - len, y).lineTo(x - 1, y).moveTo(x, y - len).lineTo(x, y - 1).stroke();
  doc.moveTo(x + w + 1, y).lineTo(x + w + len, y).moveTo(x + w, y - len).lineTo(x + w, y - 1).stroke();
  doc.moveTo(x - len, y + h).lineTo(x - 1, y + h).moveTo(x, y + h + 1).lineTo(x, y + h + len).stroke();
  doc.moveTo(x + w + 1, y + h).lineTo(x + w + len, y + h).moveTo(x + w, y + h + 1).lineTo(x + w, y + h + len).stroke();
  doc.restore();
}

function initialsOf(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0] ?? "")
      .join("")
      .toUpperCase() || "ID"
  );
}

/**
 * Safely draws a single bounded line of text with `lineBreak: false` so PDFKit
 * can NEVER spill onto a 3rd page.
 */
function drawSingleLine(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  align: "left" | "center" | "right" = "left"
) {
  const clean = text.replace(/[\r\n]+/g, " ").trim();
  if (!clean || maxWidth <= 4) return;
  let out = clean;
  while (out.length > 3 && doc.widthOfString(out) > maxWidth) {
    out = `${out.slice(0, -4).trimEnd()}...`;
  }
  doc.text(out, x, y, { width: maxWidth, align, lineBreak: false });
}

function resolveCardFieldsForPrint(card: IdCardPrintItem): ResolvedIdCardFieldsResult {
  if (card.resolvedFields) return card.resolvedFields;
  if (card.holderType === "STAFF") {
    return {
      frontFields: [
        { key: "fullName", label: "Name", value: card.fullName, side: "FRONT" },
        { key: "registrationNo", label: "Emp Code", value: card.identifier, side: "FRONT" },
        { key: "courseAndYear", label: "Role / Dept", value: card.subtitle, side: "FRONT" },
        ...(card.showBloodGroup && card.bloodGroup
          ? [{ key: "bloodGroup" as const, label: "Blood", value: card.bloodGroup, side: "FRONT" as const }]
          : []),
      ],
      backFields: card.phone
        ? [{ key: "phone", label: "Phone", value: card.phone, side: "BACK" }]
        : [],
      showValidUpto: true,
      showQrCode: true,
      showPrincipalSignature: true,
    };
  }
  return resolveIdCardFields(
    {
      fullName: card.fullName,
      registrationNo: card.identifier,
      courseAndYear: card.subtitle,
      dob: card.dob,
      fatherName: card.fatherName,
      bloodGroup: card.showBloodGroup === false ? null : card.bloodGroup,
      academicSession: card.academicSession,
      campusSection: card.campusSection,
      phone: card.phone,
      address: card.studentAddress,
      cardNo: card.cardNo,
      validUntil: card.validUntil,
    },
    card.fieldConfigJson
  );
}

function drawPhotoBox(
  doc: PDFKit.PDFDocument,
  card: IdCardPrintItem,
  design: IdCardDesignConfig,
  px: number,
  py: number,
  pw: number,
  ph: number,
  boldFont: string
) {
  const radius =
    design.photoShape === "SQUARE"
      ? 0
      : design.photoShape === "CIRCLE"
        ? Math.min(pw, ph) / 2
        : 4;

  doc.save();
  doc.lineWidth(design.photoBorderWidth);
  if (design.photoShape === "CIRCLE") {
    const cx = px + pw / 2;
    const cy = py + ph / 2;
    const r = Math.min(pw, ph) / 2;
    doc.circle(cx, cy, r).fillAndStroke("#f1f5f9", design.accentColor);
  } else {
    doc.roundedRect(px, py, pw, ph, radius).fillAndStroke("#f1f5f9", design.accentColor);
  }
  doc.restore();

  if (card.photoBuffer && card.photoBuffer.length > 0) {
    try {
      doc.save();
      if (design.photoShape === "CIRCLE") {
        const cx = px + pw / 2;
        const cy = py + ph / 2;
        const r = Math.max(2, Math.min(pw, ph) / 2 - 1);
        doc.circle(cx, cy, r).clip();
        doc.image(card.photoBuffer, cx - r, cy - r, { width: r * 2, height: r * 2, fit: [r * 2, r * 2] });
      } else {
        doc.roundedRect(px + 1, py + 1, pw - 2, ph - 2, Math.max(0, radius - 1)).clip();
        doc.image(card.photoBuffer, px + 1, py + 1, {
          width: pw - 2,
          height: ph - 2,
          fit: [pw - 2, ph - 2],
        });
      }
      doc.restore();
      return;
    } catch {
      // Fallback to initials below
    }
  }

  doc
    .fillColor("#64748b")
    .font(boldFont)
    .fontSize(12)
    .text(initialsOf(card.fullName), px, py + ph / 2 - 6, {
      width: pw,
      align: "center",
      lineBreak: false,
    });
}

function drawFrontCard(
  doc: PDFKit.PDFDocument,
  card: IdCardPrintItem,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const design = sanitizeIdCardDesignConfig(
    card.designConfigJson,
    card.accentColor,
    card.orientation
  );
  const fonts = getPdfKitFonts(design.fontFamily);
  const resolved = resolveCardFieldsForPrint(card);
  const pad = design.cardPadding;
  const headerH = Math.min(38, Math.max(22, design.headerHeight));
  const footerH = resolved.showValidUpto ? 16 : 0;

  // Card background
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke(design.cardBgColor, "#cbd5e1");
  doc.restore();

  // Header bar
  doc.save();
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, headerH).fill(design.headerBgColor);
  doc.restore();

  // Logo
  const logoSize = Math.min(20, headerH - 8);
  if (card.logoBuffer && card.logoBuffer.length > 0) {
    try {
      doc.save();
      doc.roundedRect(x + 7, y + (headerH - logoSize) / 2, logoSize, logoSize, 3).fill("#ffffff");
      doc.image(card.logoBuffer, x + 8, y + (headerH - logoSize) / 2 + 1, {
        fit: [logoSize - 2, logoSize - 2],
      });
      doc.restore();
    } catch {
      drawAmkaPdfEmblem(doc, x + 7, y + (headerH - logoSize) / 2, logoSize);
    }
  } else {
    drawAmkaPdfEmblem(doc, x + 7, y + (headerH - logoSize) / 2, logoSize);
  }

  // Header title & subtitle
  const headerTextX = x + 7 + logoSize + 5;
  const headerTextW = w - (7 + logoSize + 5) - 42;
  const titleSize = Math.min(9.5, design.headerTitleSize);
  const subSize = Math.min(7.0, design.headerSubtitleSize);

  doc.fillColor(design.headerTextColor).font(fonts.bold).fontSize(titleSize);
  drawSingleLine(doc, card.collegeName.toUpperCase(), headerTextX, y + 5, headerTextW, design.headerAlign);

  doc.fillColor(design.headerTextColor).font(fonts.regular).fontSize(subSize);
  drawSingleLine(
    doc,
    card.holderType === "STUDENT" ? "STUDENT IDENTITY CARD" : "FACULTY / STAFF ID CARD",
    headerTextX,
    y + 5 + titleSize + 1.5,
    headerTextW,
    design.headerAlign
  );

  // Role badge
  doc.save();
  doc.roundedRect(x + w - 38, y + (headerH - 12) / 2, 32, 12, 3).fill(design.accentColor);
  doc.restore();
  doc
    .fillColor("#ffffff")
    .font(fonts.bold)
    .fontSize(4.8)
    .text(card.holderType === "STUDENT" ? "STUDENT" : "FACULTY", x + w - 38, y + (headerH - 12) / 2 + 3.5, {
      width: 32,
      align: "center",
      lineBreak: false,
    });

  // Body coordinates
  const bodyTop = y + headerH + 6;
  const bodyBottom = y + h - footerH - 4;
  const isTopCenter = design.photoPosition === "TOP_CENTER" || h > w;

  let pw = Math.min(design.photoWidth, isTopCenter ? 58 : 56);
  let ph = Math.min(design.photoHeight, isTopCenter ? 60 : Math.max(42, bodyBottom - bodyTop - 4));
  if (design.photoShape === "CIRCLE") {
    const side = Math.min(pw, ph);
    pw = side;
    ph = side;
  }

  let px: number;
  let py: number;
  let tx: number;
  let tw: number;
  let ty: number;

  if (isTopCenter) {
    px = x + (w - pw) / 2 + design.photoOffsetX;
    py = bodyTop + design.photoOffsetY;
    tx = x + pad + design.detailsOffsetX;
    tw = w - pad * 2;
    ty = py + ph + 7 + design.detailsOffsetY;
  } else if (design.photoPosition === "RIGHT") {
    px = x + w - pad - pw + design.photoOffsetX;
    py = bodyTop + design.photoOffsetY;
    tx = x + pad + design.detailsOffsetX;
    tw = w - pad * 2 - pw - 8;
    ty = bodyTop + design.detailsOffsetY;
  } else {
    px = x + pad + design.photoOffsetX;
    py = bodyTop + design.photoOffsetY;
    tx = px + pw + 8 + design.detailsOffsetX;
    tw = x + w - pad - tx;
    ty = bodyTop + design.detailsOffsetY;
  }

  // Clamp photo strictly inside card bounds
  px = Math.max(x + 4, Math.min(x + w - pw - 4, px));
  py = Math.max(y + headerH + 2, Math.min(bodyBottom - ph, py));
  drawPhotoBox(doc, card, design, px, py, pw, ph, fonts.bold);

  // Student Details (explicit dark ink, bounded single lines, zero Page 3 overflow)
  const nameField = resolved.frontFields.find((f) => f.key === "fullName");
  const regField = resolved.frontFields.find((f) => f.key === "registrationNo");
  const remaining = resolved.frontFields.filter(
    (f) => f.key !== "fullName" && f.key !== "registrationNo"
  );

  const nameSz = Math.min(10.5, design.studentNameSize);
  const fieldSz = Math.min(7.5, design.fieldTextSize);
  const stepY = fieldSz * design.lineSpacing + 1.8;

  if (nameField && ty + nameSz <= bodyBottom) {
    doc.fillColor(design.nameColor).font(fonts.bold).fontSize(nameSz);
    drawSingleLine(doc, nameField.value, tx, ty, tw, design.detailsAlign);
    ty += nameSz + 2.5;
  }

  if (regField && ty + fieldSz + 1 <= bodyBottom) {
    doc.fillColor(design.accentColor).font(fonts.bold).fontSize(fieldSz + 0.6);
    drawSingleLine(doc, regField.value, tx, ty, tw, design.detailsAlign);
    ty += (fieldSz + 0.6) * design.lineSpacing + 2;
  }

  for (const f of remaining) {
    if (ty + fieldSz + 2 > bodyBottom) break;
    const isBlood = f.key === "bloodGroup";
    doc
      .fillColor(isBlood ? "#991b1b" : design.valueColor)
      .font(isBlood ? fonts.bold : fonts.regular)
      .fontSize(fieldSz);
    drawSingleLine(doc, `${f.label}: ${f.value}`, tx, ty, tw, design.detailsAlign);
    ty += stepY;
  }

  if (card.showHostelBusBadge && card.hostelBusTag && ty + 7 <= bodyBottom) {
    doc.fillColor("#065f46").font(fonts.bold).fontSize(5.2);
    drawSingleLine(doc, card.hostelBusTag.replace(/·/g, "|"), tx, ty, tw, design.detailsAlign);
  }

  // Front Footer
  if (resolved.showValidUpto) {
    const fy = y + h - footerH;
    doc.save();
    doc.roundedRect(x + 1, fy, w - 2, footerH - 1, 4).fill(design.footerBgColor);
    doc.restore();
    const fSz = Math.min(6.2, design.footerTextSize);
    doc.fillColor(design.footerTextColor).font(fonts.bold).fontSize(fSz);
    drawSingleLine(doc, `Card No: ${card.cardNo}`, x + pad, fy + 5, w * 0.52, "left");
    doc.fillColor(design.footerTextColor).font(fonts.regular).fontSize(fSz - 0.3);
    drawSingleLine(
      doc,
      card.validityLabel || `Valid Upto: ${formatIdCardDob(card.validUntil)}`,
      x + w * 0.52,
      fy + 5,
      w * 0.48 - pad,
      "right"
    );
  }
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
  const design = sanitizeIdCardDesignConfig(
    card.designConfigJson,
    card.accentColor,
    card.orientation
  );
  const fonts = getPdfKitFonts(design.fontFamily);
  const resolved = resolveCardFieldsForPrint(card);
  const pad = design.cardPadding;

  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke(design.cardBgColor, "#cbd5e1");
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, 18).fill(design.headerBgColor);
  doc.restore();

  doc.fillColor(design.headerTextColor).font(fonts.bold).fontSize(5.8);
  drawSingleLine(doc, "TERMS, RULES & RETURN ADDRESS", x + pad, y + 6, w - pad * 2, "center");

  const qrSz = Math.min(48, Math.max(34, design.qrSize));
  const qrOnLeft = design.qrPosition === "BOTTOM_LEFT";
  const contentX = qrOnLeft ? x + pad + qrSz + 8 : x + pad;
  const contentW = resolved.showQrCode ? w - pad * 2 - qrSz - 8 : w - pad * 2;
  const bodyMaxY = y + h - 18;
  let ty = y + 23;

  const bSz = Math.min(6.4, design.backTextSize);
  for (const f of resolved.backFields.slice(0, 3)) {
    if (ty + bSz + 2 > bodyMaxY) break;
    doc.fillColor(design.valueColor).font(fonts.regular).fontSize(bSz);
    drawSingleLine(doc, `${f.label}: ${f.value}`, contentX, ty, contentW, design.backAlign);
    ty += bSz + 3;
  }

  // Instructions (strictly bounded height so it NEVER overflows page 2)
  const instructions = (card.backSideInstructions?.trim() || DEFAULT_BACK_INSTRUCTIONS).replace(
    /·/g,
    "|"
  );
  const remainingH = Math.max(12, bodyMaxY - ty - 22);
  if (remainingH >= 12) {
    doc.fillColor(design.labelColor).font(fonts.regular).fontSize(Math.min(5.2, bSz)).text(instructions, contentX, ty, {
      width: contentW,
      height: remainingH,
      align: design.backAlign,
      lineGap: 1.1,
      ellipsis: true,
    });
  }

  if (card.showEmergencyPhone && (card.emergencyPhone || card.collegePhone)) {
    doc.fillColor("#991b1b").font(fonts.bold).fontSize(5.3);
    drawSingleLine(
      doc,
      `Emergency: ${card.emergencyPhone || card.collegePhone}`,
      contentX,
      y + h - 35,
      contentW,
      design.backAlign
    );
  }

  if (card.collegeAddress) {
    doc.fillColor(design.labelColor).font(fonts.regular).fontSize(4.9);
    drawSingleLine(doc, card.collegeAddress, contentX, y + h - 26, contentW, design.backAlign);
  }

  // QR Code fixed bottom corner
  if (resolved.showQrCode) {
    const qx = qrOnLeft ? x + pad : x + w - pad - qrSz;
    const qy = y + h - qrSz - 13;
    doc.image(qrPng, qx, qy, { width: qrSz, height: qrSz });
    doc.fillColor(design.labelColor).font(fonts.bold).fontSize(4.3);
    drawSingleLine(doc, "SCAN TO VERIFY", qx - 3, y + h - 10, qrSz + 6, "center");
  }

  // Principal Signature
  if (resolved.showPrincipalSignature) {
    const sigX = qrOnLeft ? x + w - pad - 54 : x + w - pad - qrSz - 58;
    if (card.signatureBuffer) {
      try {
        doc.image(card.signatureBuffer, sigX + 6, y + h - 24, { fit: [42, 12] });
      } catch {
        // skip invalid sig image
      }
    }
    doc.fillColor(design.valueColor).font(fonts.bold).fontSize(4.6);
    drawSingleLine(doc, "Authorised Signatory", sigX, y + h - 10, 54, "center");
  }

  // Clean ASCII footer (strictly single-line, zero Â·)
  doc.fillColor(design.accentColor).font(fonts.bold).fontSize(Math.min(5.8, design.footerTextSize));
  drawSingleLine(
    doc,
    `${card.cardNo} | ${card.collegeCode}`,
    qrOnLeft ? x + pad + qrSz + 8 : x + pad,
    y + h - 10,
    w - qrSz - 74,
    "left"
  );
}

/**
 * Generates exact CR80 PVC-ready PDF (85.6mm x 53.98mm):
 * GUARANTEED STRICTLY 2 PAGES ONLY (Page 1 = Front, Page 2 = Back).
 */
export async function generateCr80PvcCardPdf(card: IdCardPrintItem): Promise<Buffer> {
  const qrPayload = card.verifyUrl || `https://amka-edulink-erp.vercel.app/verify/id/${card.qrToken}`;
  const qrPng = await QRCode.toBuffer(qrPayload, {
    width: 240,
    margin: 0,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  const design = sanitizeIdCardDesignConfig(
    card.designConfigJson,
    card.accentColor,
    card.orientation
  );
  const isPortrait = design.orientation === "PORTRAIT";
  const pageW = isPortrait ? CR80_SHORT : CR80_LONG;
  const pageH = isPortrait ? CR80_LONG : CR80_SHORT;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [pageW, pageH],
      margin: 0,
      autoFirstPage: false,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.addPage({ size: [pageW, pageH], margin: 0 });
    drawFrontCard(doc, card, 0, 0, pageW, pageH);

    doc.addPage({ size: [pageW, pageH], margin: 0 });
    drawBackCard(doc, card, qrPng, 0, 0, pageW, pageH);

    doc.end();
  });
}

export async function generateIdCardsPdf(
  cards: IdCardPrintItem[],
  layout: 8 | 10 = 8
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    void (async () => {
      try {
        const doc = new PDFDocument({ size: "A4", margin: 24, autoFirstPage: false });
        const chunks: Buffer[] = [];
        doc.on("data", (c: Buffer) => chunks.push(c));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        if (cards.length === 0) {
          doc.addPage();
          doc.font("Helvetica").fontSize(12).text("No ID cards selected.", 40, 60);
          doc.end();
          return;
        }

        const qrBuffers = await Promise.all(
          cards.map((c) => {
            const payload = c.verifyUrl || `https://amka-edulink-erp.vercel.app/verify/id/${c.qrToken}`;
            return QRCode.toBuffer(payload, {
              width: 240,
              margin: 0,
              color: { dark: "#0f172a", light: "#ffffff" },
            });
          })
        );

        const marginX = 36;
        const marginY = 36;
        const gapX = 24;
        const gapY = 18;

        if (layout === 8) {
          const perPage = 4;
          for (let i = 0; i < cards.length; i += perPage) {
            doc.addPage();
            doc
              .fillColor("#64748b")
              .font("Helvetica-Bold")
              .fontSize(7.5)
              .text("AMKA EduLink - Printable ID Card Sheet (Front + Back with Crop Marks)", marginX, 16);

            const slice = cards.slice(i, i + perPage);
            slice.forEach((card, rowIdx) => {
              const qr = qrBuffers[i + rowIdx];
              const y = marginY + rowIdx * (CR80_SHORT + gapY);
              drawFrontCard(doc, card, marginX, y, CR80_LONG, CR80_SHORT);
              drawCropMarks(doc, marginX, y, CR80_LONG, CR80_SHORT);

              const backX = marginX + CR80_LONG + gapX;
              drawBackCard(doc, card, qr, backX, y, CR80_LONG, CR80_SHORT);
              drawCropMarks(doc, backX, y, CR80_LONG, CR80_SHORT);
            });
          }
        } else {
          const perPage = 10;
          for (let i = 0; i < cards.length; i += perPage) {
            doc.addPage();
            doc
              .fillColor("#64748b")
              .font("Helvetica-Bold")
              .fontSize(7.5)
              .text("AMKA EduLink - Bulk Front ID Cards Sheet (10 per A4)", marginX, 16);

            const slice = cards.slice(i, i + perPage);
            slice.forEach((card, idx) => {
              const qr = qrBuffers[i + idx];
              const col = idx % 2;
              const row = Math.floor(idx / 2);
              const x = marginX + col * (CR80_LONG + gapX);
              const y = marginY + row * (CR80_SHORT + 10);
              drawFrontCard(doc, card, x, y, CR80_LONG, CR80_SHORT);
              drawCropMarks(doc, x, y, CR80_LONG, CR80_SHORT);
              void qr;
            });
          }
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    })();
  });
}
