import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "â€”";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "â€”";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtInrPlain(n: number): string {
  return `INR ${Math.round(n).toLocaleString("en-IN")}`;
}

export async function generateBookLabelsPdf(
  labels: Array<{
    accessionNo: string;
    title: string;
    author: string;
    rack: string;
    collegeCode: string;
    courseLabel?: string;
    yearLabel?: string;
  }>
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

    if (labels.length === 0) {
      doc.addPage();
      doc.fillColor("#475569").font("Helvetica").fontSize(11).text("No book copies matched the selected filters.", 40, 80);
    }

    labels.forEach((l, i) => {
      const slot = i % 24;
      if (slot === 0) doc.addPage();
      const col = slot % 3;
      const row = Math.floor(slot / 3);
      const x = 20 + col * (w + gapX);
      const y = 24 + row * (h + gapY);

      doc.roundedRect(x, y, w, h, 4).strokeColor("#cbd5e1").lineWidth(0.6).stroke();
      const topTag = [l.collegeCode, l.courseLabel, l.yearLabel].filter(Boolean).join(" Â· ");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(6.2).text(topTag, x + 6, y + 6, { width: w - 12, lineBreak: false, ellipsis: true });
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9.5).text(l.accessionNo, x + 6, y + 18, { width: w - 60, lineBreak: false });
      doc.fillColor("#334155").font("Helvetica-Bold").fontSize(6.7).text(l.title, x + 6, y + 34, { width: w - 62, height: 26, ellipsis: true });
      doc.fillColor("#64748b").font("Helvetica").fontSize(5.9).text(l.author, x + 6, y + 63, { width: w - 62, lineBreak: false, ellipsis: true });
      doc.fillColor("#475569").font("Helvetica").fontSize(5.9).text(l.rack ? `Rack: ${l.rack}` : "General Shelf", x + 6, y + 76, { width: w - 62, lineBreak: false, ellipsis: true });
      if (qrs[i]) doc.image(qrs[i], x + w - 52, y + 24, { width: 46, height: 46 });
    });

    doc.end();
  });
}

export async function generateAccessionRegisterPdf(
  collegeName: string,
  rows: Array<{
    accessionNo: string;
    date: Date | string | null;
    collegeCode: string;
    courseYear: string;
    subject: string;
    author: string;
    title: string;
    publisher: string;
    edition: string;
    pubYear: string;
    billNo: string;
    vendor: string;
    price: number;
    status: string;
  }>,
  logoBuffer?: Buffer | null,
  filterSubtitle?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 20 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 20;
    const w = doc.page.width - m * 2;
    doc.roundedRect(m, 16, w, 54, 5).fill("#1e3a8a");
    if (logoBuffer) {
      try { doc.image(logoBuffer, m + 10, 23, { fit: [40, 40] }); } catch { drawAmkaPdfEmblem(doc, m + 10, 23, 40); }
    } else drawAmkaPdfEmblem(doc, m + 10, 23, 40);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(12).text(collegeName.toUpperCase(), m + 60, 23, { width: w - 210, lineBreak: false });
    doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(8.5).text("OFFICIAL LIBRARY ACCESSION REGISTER (UNIVERSITY / LIC INSPECTION FORMAT)", m + 60, 39);
    if (filterSubtitle) {
      doc.fillColor("#dbeafe").font("Helvetica").fontSize(6.8).text(filterSubtitle, m + 60, 53, { width: w - 210, lineBreak: false, ellipsis: true });
    }
    const totalValue = rows.reduce((s, r) => s + (r.price > 0 ? r.price : 0), 0);
    doc.fillColor("#dbeafe").font("Helvetica-Bold").fontSize(7.2).text(`${rows.length} Volumes Â· ${fmtInrPlain(totalValue)}`, m + w - 155, 30, { width: 145, align: "right" });
    doc.fillColor("#bfdbfe").font("Helvetica").fontSize(6.6).text(`Generated: ${fmtDate(new Date())}`, m + w - 155, 43, { width: 145, align: "right" });

    let y = 78;
    const cols = [
      { l: "Sl.", w: 24 },
      { l: "Acc. No.", w: 62 },
      { l: "Date", w: 48 },
      { l: "Col.", w: 36 },
      { l: "Course & Yr", w: 76 },
      { l: "Subject", w: 62 },
      { l: "Title of Book", w: 138 },
      { l: "Author", w: 80 },
      { l: "Publisher", w: 64 },
      { l: "Ed./Yr", w: 38 },
      { l: "Bill / Vendor", w: 68 },
      { l: "Price", w: 44 },
      { l: "Status", w: w - 740 },
    ];
    const drawHead = () => {
      doc.rect(m, y, w, 20).fill("#0f172a");
      let x = m;
      cols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.1).text(c.l, x + 2.5, y + 6.5, { width: c.w - 5, lineBreak: false });
        x += c.w;
      });
      y += 20;
    };
    drawHead();

    if (rows.length === 0) {
      doc.rect(m, y, w, 26).fillAndStroke("#ffffff", "#cbd5e1");
      doc.fillColor("#64748b").font("Helvetica").fontSize(8).text("No accession entries matched the selected filters.", m + 10, y + 9);
      y += 26;
    }

    rows.forEach((r, i) => {
      if (y > 546) { doc.addPage(); y = 22; drawHead(); }
      doc.rect(m, y, w, 18).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      const edYr = [r.edition, r.pubYear].filter(Boolean).join("/") || "â€”";
      const billVendor = [r.billNo, r.vendor].filter(Boolean).join(" Â· ") || "â€”";
      const vals = [
        String(i + 1),
        r.accessionNo,
        fmtDate(r.date),
        r.collegeCode,
        r.courseYear,
        r.subject || "â€”",
        r.title,
        r.author,
        r.publisher || "â€”",
        edYr,
        billVendor,
        r.price > 0 ? Math.round(r.price).toLocaleString("en-IN") : "0",
        r.status,
      ];
      vals.forEach((v, ci) => {
        doc.fillColor("#0f172a").font(ci === 1 || ci === 6 ? "Helvetica-Bold" : "Helvetica").fontSize(5.7).text(v, x + 2.5, y + 5.8, {
          width: cols[ci].w - 5,
          lineBreak: false,
          ellipsis: true,
          align: ci === 11 ? "right" : "left",
        });
        x += cols[ci].w;
      });
      y += 18;
    });

    if (rows.length > 0) {
      if (y > 546) { doc.addPage(); y = 22; }
      doc.rect(m, y, w, 20).fillAndStroke("#dbeafe", "#93c5fd");
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(7).text(`GRAND TOTAL â€” ${rows.length} VOLUMES`, m + 6, y + 6.5, { width: 500 });
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(7).text(fmtInrPlain(totalValue), m + w - 180, y + 6.5, { width: 170, align: "right" });
    }
    doc.end();
  });
}

export async function generateTitlesVsVolumesPdf(
  collegeName: string,
  rows: Array<{
    college: string;
    course: string;
    year: string;
    titles: number;
    volumes: number;
    journals: number;
    valueInr: number;
  }>,
  logoBuffer?: Buffer | null,
  filterSubtitle?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 24 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 24;
    const w = doc.page.width - m * 2;
    doc.roundedRect(m, 20, w, 58, 5).fill("#1e3a8a");
    if (logoBuffer) {
      try { doc.image(logoBuffer, m + 10, 29, { fit: [40, 40] }); } catch { drawAmkaPdfEmblem(doc, m + 10, 29, 40); }
    } else drawAmkaPdfEmblem(doc, m + 10, 29, 40);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11.5).text(collegeName.toUpperCase(), m + 60, 27, { width: w - 80, lineBreak: false });
    doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(8.5).text("TITLES VS VOLUMES SUMMARY â€” COURSE & YEAR-WISE AUDIT", m + 60, 43);
    doc.fillColor("#dbeafe").font("Helvetica").fontSize(6.9).text(filterSubtitle || `Generated: ${fmtDate(new Date())}`, m + 60, 57, { width: w - 80, lineBreak: false, ellipsis: true });

    let y = 92;
    const cols = [
      { l: "College", w: 88 },
      { l: "Course", w: 148 },
      { l: "Year", w: 68 },
      { l: "Titles", w: 46 },
      { l: "Volumes", w: 52 },
      { l: "Journals", w: 48 },
      { l: "Total Value (INR)", w: w - 450 },
    ];
    const drawHead = () => {
      doc.rect(m, y, w, 22).fill("#0f172a");
      let x = m;
      cols.forEach((c, ci) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.9).text(c.l, x + 5, y + 7, { width: c.w - 10, align: ci >= 3 ? "right" : "left" });
        x += c.w;
      });
      y += 22;
    };
    drawHead();

    if (rows.length === 0) {
      doc.rect(m, y, w, 26).fillAndStroke("#ffffff", "#cbd5e1");
      doc.fillColor("#64748b").font("Helvetica").fontSize(8).text("No books found for the selected filters.", m + 8, y + 9);
      y += 26;
    }

    let tTitles = 0, tVol = 0, tJour = 0, tVal = 0;
    rows.forEach((r, i) => {
      if (y > 760) { doc.addPage(); y = 26; drawHead(); }
      tTitles += r.titles; tVol += r.volumes; tJour += r.journals; tVal += r.valueInr;
      doc.rect(m, y, w, 20).fillAndStroke(i % 2 === 0 ? "#ffffff" : "#f8fafc", "#cbd5e1");
      let x = m;
      [r.college, r.course, r.year, String(r.titles), String(r.volumes), String(r.journals), fmtInrPlain(r.valueInr)].forEach((v, ci) => {
        doc.fillColor("#0f172a").font(ci === 1 ? "Helvetica-Bold" : "Helvetica").fontSize(6.9).text(v, x + 5, y + 6.5, { width: cols[ci].w - 10, lineBreak: false, ellipsis: true, align: ci >= 3 ? "right" : "left" });
        x += cols[ci].w;
      });
      y += 20;
    });

    if (y > 760) { doc.addPage(); y = 26; }
    doc.rect(m, y, w, 22).fillAndStroke("#dbeafe", "#93c5fd");
    let x = m;
    ["", "GRAND TOTAL", "", String(tTitles), String(tVol), String(tJour), fmtInrPlain(tVal)].forEach((v, ci) => {
      doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(7.4).text(v, x + 5, y + 7, { width: cols[ci].w - 10, align: ci >= 3 ? "right" : "left" });
      x += cols[ci].w;
    });
    doc.end();
  });
}

export async function generateNoDuesCertificatePdf(params: {
  collegeName: string;
  collegeAddress?: string;
  brandName: string;
  refNo: string;
  borrowerType: "STUDENT" | "STAFF";
  name: string;
  code: string;
  courseOrDesignation: string;
  yearLabel?: string;
  phone?: string;
  sessionLabel?: string;
  activeBooksCount: number;
  pendingFineInr: number;
  totalEverBorrowed: number;
  lostOrDamagedCount: number;
  pendingItems: Array<{ title: string; accessionNo: string; dueDate: string; fine: number; status: string }>;
  logoBuffer?: Buffer | null;
}): Promise<Buffer> {
  const isCleared = params.activeBooksCount === 0 && params.pendingFineInr <= 0;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 34 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const m = 34;
    const w = doc.page.width - m * 2;
    const h = doc.page.height - m * 2;

    // Outer double certificate border
    doc.roundedRect(m - 10, m - 10, w + 20, h + 20, 8).strokeColor("#1e3a8a").lineWidth(1.5).stroke();
    doc.roundedRect(m - 5, m - 5, w + 10, h + 10, 6).strokeColor("#cbd5e1").lineWidth(0.7).stroke();

    // Header band
    doc.roundedRect(m, m, w, 78, 6).fill("#1e3a8a");
    if (params.logoBuffer) {
      try { doc.image(params.logoBuffer, m + 14, m + 16, { fit: [46, 46] }); } catch { drawAmkaPdfEmblem(doc, m + 14, m + 16, 46); }
    } else drawAmkaPdfEmblem(doc, m + 14, m + 16, 46);
    doc.fillColor("#fde68a").font("Helvetica-Bold").fontSize(8).text(params.brandName.toUpperCase(), m + 74, m + 15);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(13.5).text(params.collegeName.toUpperCase(), m + 74, m + 28, { width: w - 90, lineBreak: false, ellipsis: true });
    if (params.collegeAddress) {
      doc.fillColor("#dbeafe").font("Helvetica").fontSize(7.5).text(params.collegeAddress, m + 74, m + 46, { width: w - 90, lineBreak: false, ellipsis: true });
    }
    doc.fillColor("#bfdbfe").font("Helvetica").fontSize(7).text(`Ref: ${params.refNo}   |   Issue Date: ${fmtDate(new Date())}`, m + 74, m + 60);

    // Title
    let y = m + 102;
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(16).text("LIBRARY NO-DUES CLEARANCE CERTIFICATE", m, y, { width: w, align: "center" });
    y += 28;

    // Status pill
    const pillW = 240;
    const pillX = m + (w - pillW) / 2;
    doc.roundedRect(pillX, y, pillW, 28, 14).fillAndStroke(isCleared ? "#dcfce7" : "#fee2e2", isCleared ? "#16a34a" : "#dc2626");
    doc.fillColor(isCleared ? "#166534" : "#991b1b").font("Helvetica-Bold").fontSize(10.5).text(
      isCleared ? "CLEARED â€” NO LIBRARY DUES" : "DUES PENDING â€” HOLD CLEARANCE",
      pillX,
      y + 8.5,
      { width: pillW, align: "center" }
    );
    y += 48;

    // Details card
    doc.roundedRect(m, y, w, 128, 6).fillAndStroke("#f8fafc", "#cbd5e1");
    const fields: Array<[string, string]> = [
      ["Borrower Type", params.borrowerType === "STUDENT" ? "Student" : "Faculty / Staff"],
      [params.borrowerType === "STUDENT" ? "Student Name" : "Faculty Name", params.name],
      [params.borrowerType === "STUDENT" ? "Enrollment / ID No." : "Employee Code", params.code],
      [params.borrowerType === "STUDENT" ? "Course / Program" : "Designation", params.courseOrDesignation || "â€”"],
      ["Academic Year", params.yearLabel || "â€”"],
      ["Academic Session", params.sessionLabel || "â€”"],
      ["Mobile Number", params.phone || "â€”"],
      ["Affiliated College", params.collegeName],
    ];
    fields.forEach(([label, value], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const fx = m + 16 + col * (w / 2 - 8);
      const fy = y + 14 + row * 28;
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7).text(label.toUpperCase(), fx, fy);
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9).text(value, fx, fy + 9, { width: w / 2 - 30, lineBreak: false, ellipsis: true });
    });
    y += 148;

    // KPI summary row
    const boxGap = 10;
    const boxW = (w - boxGap * 3) / 4;
    const stats = [
      { l: "Unreturned Books", v: String(params.activeBooksCount), bad: params.activeBooksCount > 0 },
      { l: "Pending Fines", v: fmtInrPlain(params.pendingFineInr), bad: params.pendingFineInr > 0 },
      { l: "Total Ever Borrowed", v: String(params.totalEverBorrowed), bad: false },
      { l: "Lost / Damaged", v: String(params.lostOrDamagedCount), bad: params.lostOrDamagedCount > 0 },
    ];
    stats.forEach((s, i) => {
      const bx = m + i * (boxW + boxGap);
      doc.roundedRect(bx, y, boxW, 56, 5).fillAndStroke(s.bad ? "#fef2f2" : "#f0fdf4", s.bad ? "#fca5a5" : "#86efac");
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(7).text(s.l.toUpperCase(), bx + 6, y + 12, { width: boxW - 12, align: "center" });
      doc.fillColor(s.bad ? "#b91c1c" : "#166534").font("Helvetica-Bold").fontSize(13).text(s.v, bx + 6, y + 28, { width: boxW - 12, align: "center" });
    });
    y += 78;

    // Statement
    doc.fillColor("#334155").font("Helvetica").fontSize(10).text(
      isCleared
        ? `This is to certify that ${params.name} (${params.code}) has returned all textbooks, reference books, journals, and library materials issued from the Central Library of ${params.collegeName}. There are NO overdue books and NO pending library fines against their account as of ${fmtDate(new Date())}. This certificate is issued for examination, promotion, transfer, or relieving clearance purposes.`
        : `Library clearance for ${params.name} (${params.code}) is currently ON HOLD because of the unreturned book(s) and/or pending library fine(s) detailed below. Please settle all pending items at the Library Counter to receive a cleared No-Dues Certificate.`,
      m + 4,
      y,
      { width: w - 8, align: "justify", lineGap: 4 }
    );
    y += 74;

    if (!isCleared && params.pendingItems.length > 0) {
      doc.fillColor("#991b1b").font("Helvetica-Bold").fontSize(9).text("Pending Library Items / Fines", m, y);
      y += 14;
      const pCols = [{ l: "Book Title", w: 220 }, { l: "Acc. No.", w: 92 }, { l: "Due Date", w: 72 }, { l: "Fine", w: 68 }, { l: "Status", w: w - 452 }];
      doc.rect(m, y, w, 19).fill("#7f1d1d");
      let px = m;
      pCols.forEach((c) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(6.8).text(c.l, px + 4, y + 6, { width: c.w - 8 });
        px += c.w;
      });
      y += 19;
      params.pendingItems.slice(0, 12).forEach((item, idx) => {
        doc.rect(m, y, w, 18).fillAndStroke(idx % 2 === 0 ? "#ffffff" : "#fef2f2", "#fecaca");
        px = m;
        [item.title, item.accessionNo, item.dueDate, fmtInrPlain(item.fine), item.status].forEach((val, ci) => {
          doc.fillColor("#0f172a").font(ci === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(6.7).text(val, px + 4, y + 5.5, { width: pCols[ci].w - 8, lineBreak: false, ellipsis: true });
          px += pCols[ci].w;
        });
        y += 18;
      });
    }

    // Signatures pinned near bottom
    const sigY = m + h - 98;
    const sigW = (w - 40) / 3;
    ["Borrower Signature", "Librarian Signature & Seal", "Principal Signature & Seal"].forEach((lbl, idx) => {
      const sx = m + idx * (sigW + 20);
      doc.moveTo(sx, sigY + 40).lineTo(sx + sigW, sigY + 40).strokeColor("#475569").lineWidth(0.7).stroke();
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8.2).text(lbl, sx, sigY + 46, { width: sigW, align: "center" });
    });

    doc.fillColor("#94a3b8").font("Helvetica").fontSize(6.8).text(
      `Digitally generated by ${params.brandName} ERP Â· Ref: ${params.refNo} Â· ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      m,
      m + h - 22,
      { width: w, align: "center" }
    );

    doc.end();
  });
}
