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
  resolvedFields?: ResolvedIdCardFieldsResult;
  photoBuffer?: Buffer | null;
  logoBuffer?: Buffer | null;
  signatureBuffer?: Buffer | null;
}

/**
 * Normalizes any uploaded image buffer (WebP, HEIC, AVIF, PNG with alpha, EXIF rotated JPEG)
 * into a crisp, PDFKit-compatible 300x360 JPEG buffer.
 */
export async function normalizePhotoBufferForPdf(raw: Buffer | null | undefined): Promise<Buffer | null> {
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

/**
 * Reliably resolves student/staff photo from URL, Cloudinary, Vercel Blob, or local private storage,
 * and normalizes it with sharp so PDFKit never falls back to initials when a photo exists.
 */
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
      // Default "blob" or unspecified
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
  const resolved = resolveCardFieldsForPrint(card);

  // Outer card background
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke("#ffffff", "#cbd5e1");
  doc.restore();

  // Header bar
  const headerH = isPortrait ? 40 : 28;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, headerH).fill(accent);
  doc.restore();

  // Logo
  const logoSize = isPortrait ? 22 : 18;
  if (card.logoBuffer && card.logoBuffer.length > 0) {
    try {
      doc.save();
      doc.roundedRect(x + 7, y + 5, logoSize, logoSize, 3).fill("#ffffff");
      doc.image(card.logoBuffer, x + 8, y + 6, { fit: [logoSize - 2, logoSize - 2] });
      doc.restore();
    } catch {
      drawAmkaPdfEmblem(doc, x + 7, y + 5, logoSize);
    }
  } else {
    drawAmkaPdfEmblem(doc, x + 7, y + 5, logoSize);
  }

  // Header text
  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(isPortrait ? 7.0 : 7.2)
    .text(card.collegeName.toUpperCase(), x + 7 + logoSize + 5, y + (isPortrait ? 7 : 5), {
      width: w - logoSize - 56,
      height: 11,
      ellipsis: true,
    });

  doc
    .fillColor("#dbeafe")
    .font("Helvetica")
    .fontSize(5.4)
    .text(
      card.holderType === "STUDENT" ? "STUDENT IDENTITY CARD" : "FACULTY / STAFF ID CARD",
      x + 7 + logoSize + 5,
      y + (isPortrait ? 19 : 15),
      { width: w - logoSize - 56, height: 8, ellipsis: true }
    );

  // Role pill
  doc.save();
  doc
    .roundedRect(x + w - 40, y + 6, 34, 12, 3)
    .fill(card.holderType === "STUDENT" ? "#3b82f6" : "#f59e0b");
  doc.restore();
  doc
    .fillColor(card.holderType === "STUDENT" ? "#ffffff" : "#0f172a")
    .font("Helvetica-Bold")
    .fontSize(5.0)
    .text(card.holderType === "STUDENT" ? "STUDENT" : "FACULTY", x + w - 40, y + 9.5, {
      width: 34,
      align: "center",
    });

  if (isPortrait) {
    const pSize = 54;
    const px = x + (w - pSize) / 2;
    const py = y + headerH + 7;
    doc.save();
    doc.roundedRect(px, py, pSize, pSize + 8, 5).fillAndStroke("#f1f5f9", accent);
    doc.restore();

    if (card.photoBuffer && card.photoBuffer.length > 0) {
      try {
        doc.save();
        doc.roundedRect(px + 1, py + 1, pSize - 2, pSize + 6, 4).clip();
        doc.image(card.photoBuffer, px + 1, py + 1, {
          width: pSize - 2,
          height: pSize + 6,
          fit: [pSize - 2, pSize + 6],
        });
        doc.restore();
      } catch {
        doc
          .fillColor("#64748b")
          .font("Helvetica-Bold")
          .fontSize(14)
          .text(initialsOf(card.fullName), px, py + 22, { width: pSize, align: "center" });
      }
    } else {
      doc
        .fillColor("#64748b")
        .font("Helvetica-Bold")
        .fontSize(14)
        .text(initialsOf(card.fullName), px, py + 22, { width: pSize, align: "center" });
    }

    let ty = py + pSize + 13;
    const nameField = resolved.frontFields.find((f) => f.key === "fullName");
    if (nameField) {
      doc
        .fillColor("#0f172a")
        .font("Helvetica-Bold")
        .fontSize(8.2)
        .text(nameField.value, x + 8, ty, { width: w - 16, height: 11, align: "center", ellipsis: true });
      ty += 11;
    }

    for (const f of resolved.frontFields.filter((x) => x.key !== "fullName").slice(0, 5)) {
      doc
        .fillColor("#475569")
        .font("Helvetica-Bold")
        .fontSize(5.5)
        .text(`${f.label}: `, x + 8, ty, { width: w - 16, continued: true })
        .fillColor("#0f172a")
        .font("Helvetica")
        .text(f.value, { width: w - 16, height: 9, ellipsis: true });
      ty += 8.5;
    }

    if (card.showHostelBusBadge && card.hostelBusTag) {
      doc
        .fillColor("#065f46")
        .font("Helvetica-Bold")
        .fontSize(5.4)
        .text(card.hostelBusTag.replace(/·/g, "|"), x + 8, ty, { width: w - 16, align: "center" });
    }

    if (resolved.showValidUpto) {
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(5.2).text(card.cardNo, x + 6, y + h - 16, {
        width: w - 12,
        align: "center",
      });
      doc
        .fillColor("#64748b")
        .font("Helvetica")
        .fontSize(4.9)
        .text(card.validityLabel || `Valid Upto: ${formatIdCardDob(card.validUntil)}`, x + 6, y + h - 9, {
          width: w - 12,
          align: "center",
        });
    }
    return;
  }

  // Landscape Front (CR80 standard 85.6mm x 54mm = 242.65pt x 153.07pt)
  const photoW = 50;
  const photoH = 62;
  const px = x + 9;
  const py = y + headerH + 8;

  doc.save();
  doc.roundedRect(px, py, photoW, photoH, 4).fillAndStroke("#f1f5f9", accent);
  doc.restore();

  if (card.photoBuffer && card.photoBuffer.length > 0) {
    try {
      doc.save();
      doc.roundedRect(px + 1, py + 1, photoW - 2, photoH - 2, 3).clip();
      doc.image(card.photoBuffer, px + 1, py + 1, {
        width: photoW - 2,
        height: photoH - 2,
        fit: [photoW - 2, photoH - 2],
      });
      doc.restore();
    } catch {
      doc
        .fillColor("#64748b")
        .font("Helvetica-Bold")
        .fontSize(13)
        .text(initialsOf(card.fullName), px, py + 24, { width: photoW, align: "center" });
    }
  } else {
    doc
      .fillColor("#64748b")
      .font("Helvetica-Bold")
      .fontSize(13)
      .text(initialsOf(card.fullName), px, py + 24, { width: photoW, align: "center" });
  }

  // Right-side student details area (explicit dark ink reset on every line)
  const tx = px + photoW + 9;
  const tw = w - (tx - x) - 9;
  let ty = py;

  const nameField = resolved.frontFields.find((f) => f.key === "fullName");
  if (nameField) {
    doc
      .fillColor("#0f172a")
      .font("Helvetica-Bold")
      .fontSize(8.4)
      .text(nameField.value, tx, ty, { width: tw, height: 11, ellipsis: true });
    ty += 11.5;
  }

  const regField = resolved.frontFields.find((f) => f.key === "registrationNo");
  if (regField) {
    doc
      .fillColor(accent)
      .font("Helvetica-Bold")
      .fontSize(6.8)
      .text(regField.value, tx, ty, { width: tw, height: 9, ellipsis: true });
    ty += 9.5;
  }

  const remainingFront = resolved.frontFields.filter(
    (f) => f.key !== "fullName" && f.key !== "registrationNo"
  );

  for (const f of remainingFront.slice(0, 6)) {
    if (ty > y + h - 26) break;
    const isBlood = f.key === "bloodGroup";
    doc
      .fillColor("#475569")
      .font("Helvetica-Bold")
      .fontSize(5.5)
      .text(`${f.label}: `, tx, ty, { width: tw, continued: true })
      .fillColor(isBlood ? "#991b1b" : "#0f172a")
      .font(isBlood ? "Helvetica-Bold" : "Helvetica")
      .text(f.value, { width: tw, height: 8.5, ellipsis: true });
    ty += 8.8;
  }

  if (card.showHostelBusBadge && card.hostelBusTag && ty <= y + h - 24) {
    doc
      .fillColor("#065f46")
      .font("Helvetica-Bold")
      .fontSize(5.2)
      .text(card.hostelBusTag.replace(/·/g, "|"), tx, ty, { width: tw, height: 8, ellipsis: true });
  }

  // Front Footer Strip (Card No. & Valid Upto)
  if (resolved.showValidUpto) {
    doc.save();
    doc.rect(x + 1, y + h - 18, w - 2, 17).fill("#f8fafc");
    doc.restore();
    doc
      .fillColor("#0f172a")
      .font("Helvetica-Bold")
      .fontSize(5.6)
      .text(`Card No: ${card.cardNo}`, x + 9, y + h - 13, { width: 120, height: 8 });
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(5.4)
      .text(
        card.validityLabel || `Valid Upto: ${formatIdCardDob(card.validUntil)}`,
        x + w - 108,
        y + h - 13,
        { width: 99, height: 8, align: "right" }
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
  const accent = card.accentColor || "#1e3a8a";
  const resolved = resolveCardFieldsForPrint(card);

  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke("#ffffff", "#cbd5e1");
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, 18).fill(accent);
  doc.restore();

  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(6.0)
    .text("TERMS, RULES & RETURN ADDRESS", x + 8, y + 6, { width: w - 16, align: "center" });

  let ty = y + 23;
  const contentW = resolved.showQrCode ? w - 62 : w - 20;

  // Back-side student fields (Mobile, Address, etc.)
  for (const f of resolved.backFields.slice(0, 3)) {
    doc
      .fillColor("#475569")
      .font("Helvetica-Bold")
      .fontSize(5.3)
      .text(`${f.label}: `, x + 10, ty, { width: contentW, continued: true })
      .fillColor("#0f172a")
      .font("Helvetica")
      .text(f.value, { width: contentW, height: 14, ellipsis: true });
    ty += f.key === "address" ? 13 : 8.5;
  }

  const instructions = card.backSideInstructions?.trim() || DEFAULT_BACK_INSTRUCTIONS;
  doc.fillColor("#334155").font("Helvetica").fontSize(5.0).text(instructions, x + 10, ty, {
    width: contentW,
    height: 38,
    lineGap: 1.2,
    ellipsis: true,
  });

  if (card.showEmergencyPhone && (card.emergencyPhone || card.collegePhone)) {
    doc
      .fillColor("#991b1b")
      .font("Helvetica-Bold")
      .fontSize(5.5)
      .text(`Emergency: ${card.emergencyPhone || card.collegePhone}`, x + 10, y + h - 42, {
        width: contentW,
        height: 8,
        ellipsis: true,
      });
  }

  if (card.collegeAddress) {
    doc.fillColor("#475569").font("Helvetica").fontSize(5.0).text(card.collegeAddress, x + 10, y + h - 32, {
      width: contentW,
      height: 16,
      ellipsis: true,
    });
  }

  if (resolved.showPrincipalSignature) {
    if (card.signatureBuffer) {
      try {
        doc.image(card.signatureBuffer, x + 10, y + h - 25, { fit: [38, 11] });
      } catch {
        // ignore invalid signature image
      }
    }
    doc
      .fillColor("#334155")
      .font("Helvetica-Bold")
      .fontSize(4.7)
      .text("Authorised Signatory", x + w - 95, y + h - 11, { width: 44, align: "center" });
  }

  if (resolved.showQrCode) {
    doc.image(qrPng, x + w - 46, y + h - 50, { width: 38, height: 38 });
    doc
      .fillColor("#475569")
      .font("Helvetica-Bold")
      .fontSize(4.5)
      .text("SCAN TO VERIFY", x + w - 50, y + h - 10, { width: 46, align: "center" });
  }

  // Clean ASCII separator (no garbled UTF-8 Â·)
  doc
    .fillColor("#1e3a8a")
    .font("Helvetica-Bold")
    .fontSize(5.3)
    .text(`${card.cardNo} | ${card.collegeCode}`, x + 10, y + h - 11, {
      width: w - 108,
      height: 8,
      ellipsis: true,
    });
}

/**
 * Generates exact CR80 PVC-ready PDF (85.6mm x 54mm): Page 1 = Front, Page 2 = Back.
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
              drawFrontCard(doc, card, qr, marginX, y, CR80_LONG, CR80_SHORT);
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
              drawFrontCard(doc, card, qr, x, y, CR80_LONG, CR80_SHORT);
              drawCropMarks(doc, x, y, CR80_LONG, CR80_SHORT);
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
