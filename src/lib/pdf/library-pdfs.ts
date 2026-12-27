import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/logo-emblem";

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export async function generateBookLabelsPdf(
  labels: Array<{ accessionNo: string; title: string; author: string; rack: string; collegeCode: string }>
): Promise<Buffer> {
  const qrs = await Promise.all(
    labels.map((l) => QRCode.toBuffer(`${l.collegeCode}:${l.accessionNo}`, { width: 90, margin: 0 }))
  );
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 20, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // 3 cols x 8 rows = 24 sticker labels per A4 sheet
    const w = 178;
    const h = 92;
    const gapX = 10;
    const gapY = 8;

    labels.forEach((l, i) => {
      const slot = i % 24;
      if (slot === 0) doc.addPage();
      const col = slot % 3;
      const row = Math.floor(slot / 3);
      const x = 20 + col * (w + gapX);
      const y = 24 + row * (h + gapY);

      doc.roundedRect(x, y, w, h, 4).strokeColor("#cbd5e1").lineWidth(0.6).stroke();
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(7.5).text(l.collegeCode, x + 6, y + 6, { width: w - 62, lineBreak: false });
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10).text(l.accessionNo, x + 6, y + 18, { width: w - 62, lineBreak: false });
      doc.fillColor("#334155").font("Helvetica-Bold").fontSize(6.8).text(l.title, x + 6, y + 36, { width: w - 64, height: 26, ellipsis: true });
      doc.fillColor("#64748b").font("Helvetica").fontSize(6).text(l.author, x + 6, y + 65, { width: w - 64, lineBreak: false, ellipsis: true });
      doc.fillColor("#475569").font("Helvetica").fontSize(6).text(l.rack ? `Rack: ${l.rack}` : "General", x + 6, y + 77);
      if (qrs[i]) doc.image(qrs[i], x + w - 52, y + 20, { width: 46, height: 46 });
    });

    doc.end();
  });
}

export async function generateAccessionRegisterPdf(
  collegeName: string,
  rows: Array<{
    accessionNo: string;
    date: Date | string | null;
    author: string;
    title: string;
    publisher: string;
    edition: string;
    billNo: string;
    price: number;
    status: string;
  }>,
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
    doc.roundedRect(m, 18, w, 50, 5).fill("#1e3a8a");
    if (logoBuffer) {
      try { doc.image(logoBuffer, m + 10, 23, { fit: [40, 40] }); } catch { drawAmkaPdfEmblem(doc, m + 10, 23, 40); }
    } else drawAmkaPdfEmblem(doc, m + 10, 23, 40);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(12).text(collegeName.toUpperCase(), m + 60, 26, { width: w - 180, lineBreak: false });
    doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(9).text("LIBRARY ACCESSION REGISTER (UNIVERSITY INSPECTION FORMAT)", m + 60, 44);
    doc.fillColor("#dbeafe").font("Helvetica").fontSize(7.5).text(`${rows.length} Volumes · ${fmtDate(new Date())}`, m + w - 140, 36, { width: 130, align: "right" });

    let y = 78;
    const cols = [
      { l: "Acc. No.", w: 68 },
      { l: "Date", w: 62 },
      { l: "Author", w: 112 },
      { l: "Title of Book", w: 196 },
      { l: "Publisher", w: 100 },
      { l: "Ed.", w: 40 },
      { l: "Bill No.", w: 72 },
      { l: "Price (INR)", w: 68 },
      { l: "Status", w: w - 718 },
    ];
    const drawHead = () => {
      doc.rect(m, y, w, 20).fill("#0f172a");
      let x = m;
      cols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.8).text(c.l, x + 3, y + 6.5, { width: c.w - 6 });
        x += c.w;
      });
      y += 20;
    };
    drawHead();
    rows.forEach((r, i) => {
      if (y > 548) { doc.addPage(); y = 26; drawHead(); }
      doc.rect(m, y, w, 19).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      const vals = [r.accessionNo, fmtDate(r.date), r.author, r.title, r.publisher || "—", r.edition || "—", r.billNo || "—", r.price > 0 ? r.price.toFixed(0) : "0", r.status];
      vals.forEach((v, ci) => {
        doc.fillColor("#0f172a").font(ci === 0 || ci === 3 ? "Helvetica-Bold" : "Helvetica").fontSize(6.4).text(v, x + 3, y + 6, { width: cols[ci].w - 6, lineBreak: false, ellipsis: true });
        x += cols[ci].w;
      });
      y += 19;
    });
    doc.end();
  });
}

export async function generateTitlesVsVolumesPdf(
  collegeName: string,
  rows: Array<{ group: string; titles: number; volumes: number; journals: number; valueInr: number }>,
  logoBuffer?: Buffer | null
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 28 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 28;
    const w = doc.page.width - m * 2;
    doc.roundedRect(m, 22, w, 54, 5).fill("#1e3a8a");
    if (logoBuffer) {
      try { doc.image(logoBuffer, m + 10, 29, { fit: [40, 40] }); } catch { drawAmkaPdfEmblem(doc, m + 10, 29, 40); }
    } else drawAmkaPdfEmblem(doc, m + 10, 29, 40);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(12).text(collegeName.toUpperCase(), m + 60, 30, { width: w - 80, lineBreak: false });
    doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(9).text("TITLES VS VOLUMES SUMMARY (RGUHS / INC / NCAHP AUDIT)", m + 60, 48);

    let y = 92;
    const cols = [{ l: "Department / Course", w: 210 }, { l: "Unique Titles", w: 80 }, { l: "Total Volumes", w: 84 }, { l: "Journals", w: 68 }, { l: "Total Value (INR)", w: w - 442 }];
    doc.rect(m, y, w, 22).fill("#0f172a");
    let x = m;
    cols.forEach((c) => { doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.4).text(c.l, x + 6, y + 7, { width: c.w - 12 }); x += c.w; });
    y += 22;

    let tTitles = 0, tVol = 0, tJour = 0, tVal = 0;
    rows.forEach((r, i) => {
      tTitles += r.titles; tVol += r.volumes; tJour += r.journals; tVal += r.valueInr;
      doc.rect(m, y, w, 21).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      x = m;
      [r.group, String(r.titles), String(r.volumes), String(r.journals), `INR ${r.valueInr.toLocaleString("en-IN")}`].forEach((v, ci) => {
        doc.fillColor("#0f172a").font(ci === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(7.5).text(v, x + 6, y + 6.5, { width: cols[ci].w - 12 });
        x += cols[ci].w;
      });
      y += 21;
    });
    doc.rect(m, y, w, 22).fillAndStroke("#dbeafe", "#93c5fd");
    x = m;
    ["GRAND TOTAL", String(tTitles), String(tVol), String(tJour), `INR ${tVal.toLocaleString("en-IN")}`].forEach((v, ci) => {
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8).text(v, x + 6, y + 7, { width: cols[ci].w - 12 });
      x += cols[ci].w;
    });
    doc.end();
  });
}
