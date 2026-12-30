import PDFDocument from "pdfkit";
import { drawAmkaPdfEmblem } from "@/lib/pdf/officialHeader";
import { CLASS_TYPE_META, DAY_OPTIONS } from "@/lib/timetable-helpers";

export interface TimetablePdfPeriod {
  slotOrder: number;
  label: string;
  startTime: string;
  endTime: string;
  isBreak: boolean;
}

export interface TimetablePdfSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectCode: string;
  subjectName: string;
  courseLabel: string;
  facultyName: string | null;
  roomNo: string;
  batchSection: string;
  classType: string;
}

export interface TimetablePdfInput {
  title: string;
  brandName: string;
  collegeName: string;
  sessionLabel: string;
  subtitle: string;
  effectiveDate?: string;
  customLogoBuffer?: Buffer | null;
  periods: TimetablePdfPeriod[];
  slots: TimetablePdfSlot[];
}

export async function generateTimetableLandscapePdf(
  input: TimetablePdfInput
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // A4 Landscape: 841.89 x 595.28 pt
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 24,
      autoFirstPage: true,
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageW = doc.page.width; // 841.89
    const margin = 24;
    const contentW = pageW - margin * 2; // 793.89

    // Header Banner
    doc.roundedRect(margin, 18, contentW, 56, 6).fill("#1e3a8a");
    if (input.customLogoBuffer && input.customLogoBuffer.length > 0) {
      try {
        doc.roundedRect(margin + 10, 24, 44, 44, 6).fill("#ffffff");
        doc.image(input.customLogoBuffer, margin + 12, 26, {
          fit: [40, 40],
          align: "center",
          valign: "center",
        });
      } catch {
        drawAmkaPdfEmblem(doc, margin + 10, 24, 44);
      }
    } else {
      drawAmkaPdfEmblem(doc, margin + 10, 24, 44);
    }

    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(14)
      .text(input.collegeName.toUpperCase(), margin + 66, 26, {
        width: contentW - 220,
        lineBreak: false,
        ellipsis: true,
      });
    doc
      .fillColor("#dbeafe")
      .font("Helvetica-Bold")
      .fontSize(10)
      .text(input.title, margin + 66, 44, { width: contentW - 220, lineBreak: false });
    doc
      .fillColor("#bfdbfe")
      .font("Helvetica")
      .fontSize(8)
      .text(input.subtitle, margin + 66, 58, {
        width: contentW - 220,
        lineBreak: false,
        ellipsis: true,
      });

    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .text(`Session: ${input.sessionLabel}`, pageW - margin - 155, 32, {
        width: 145,
        align: "right",
        lineBreak: false,
      });
    doc
      .fillColor("#bfdbfe")
      .font("Helvetica")
      .fontSize(7.5)
      .text(
        input.effectiveDate ? `Effective: ${input.effectiveDate}` : `${input.brandName} ERP`,
        pageW - margin - 155,
        46,
        { width: 145, align: "right", lineBreak: false }
      );

    // Monâ€“Sat Matrix Grid
    let y = 84;
    const timeColW = 86;
    const dayColW = (contentW - timeColW) / 6;
    const headerH = 22;

    // Header Row
    doc.rect(margin, y, timeColW, headerH).fillAndStroke("#0f172a", "#334155");
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .text("TIME / PERIOD", margin + 4, y + 7.5, { width: timeColW - 8, align: "center" });

    DAY_OPTIONS.forEach((d, idx) => {
      const dx = margin + timeColW + idx * dayColW;
      doc.rect(dx, y, dayColW, headerH).fillAndStroke("#1e293b", "#334155");
      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(8)
        .text(d.label.toUpperCase(), dx + 4, y + 7, { width: dayColW - 8, align: "center" });
    });
    y += headerH;

    const maxGridHeight = 335;
    const regularCount = input.periods.filter((p) => !p.isBreak).length || 1;
    const breakCount = input.periods.filter((p) => p.isBreak).length;
    const breakH = 18;
    const periodH = Math.min(
      54,
      Math.max(36, Math.floor((maxGridHeight - breakCount * breakH) / regularCount))
    );

    for (const p of input.periods) {
      const h = p.isBreak ? breakH : periodH;
      if (p.isBreak) {
        doc.rect(margin, y, contentW, h).fillAndStroke("#f1f5f9", "#cbd5e1");
        doc
          .fillColor("#475569")
          .font("Helvetica-Bold")
          .fontSize(7)
          .text(`${p.label.toUpperCase()}  (${p.startTime} â€“ ${p.endTime})`, margin + 6, y + 5.5, {
            width: contentW - 12,
            align: "center",
          });
        y += h;
        continue;
      }

      // Time cell
      doc.rect(margin, y, timeColW, h).fillAndStroke("#f8fafc", "#cbd5e1");
      doc
        .fillColor("#0f172a")
        .font("Helvetica-Bold")
        .fontSize(7.5)
        .text(p.label, margin + 4, y + 9, { width: timeColW - 8, align: "center" });
      doc
        .fillColor("#475569")
        .font("Helvetica")
        .fontSize(6.8)
        .text(`${p.startTime} â€“ ${p.endTime}`, margin + 4, y + 21, {
          width: timeColW - 8,
          align: "center",
        });

      DAY_OPTIONS.forEach((d, idx) => {
        const dx = margin + timeColW + idx * dayColW;
        const matches = input.slots.filter(
          (s) =>
            s.dayOfWeek === d.value &&
            s.startTime < p.endTime &&
            p.startTime < s.endTime
        );
        doc.rect(dx, y, dayColW, h).fillAndStroke("#ffffff", "#cbd5e1");

        if (matches.length === 0) {
          doc
            .fillColor("#cbd5e1")
            .font("Helvetica")
            .fontSize(7)
            .text("â€”", dx + 4, y + h / 2 - 4, { width: dayColW - 8, align: "center" });
        } else {
          const item = matches[0];
          const meta = CLASS_TYPE_META[item.classType] ?? CLASS_TYPE_META.THEORY;
          doc.rect(dx + 2, y + 2, dayColW - 4, h - 4).fillAndStroke(meta.pdfBg, meta.pdfBorder);
          const batchTag = item.batchSection && item.batchSection !== "ALL" ? ` [${item.batchSection}]` : "";
          doc
            .fillColor(meta.pdfText)
            .font("Helvetica-Bold")
            .fontSize(6.8)
            .text(`${item.subjectCode}${batchTag}`, dx + 5, y + 5, {
              width: dayColW - 10,
              lineBreak: false,
              ellipsis: true,
            });
          doc
            .fillColor("#0f172a")
            .font("Helvetica-Bold")
            .fontSize(6.5)
            .text(item.subjectName, dx + 5, y + 14, {
              width: dayColW - 10,
              lineBreak: false,
              ellipsis: true,
            });
          doc
            .fillColor("#334155")
            .font("Helvetica")
            .fontSize(6)
            .text(`${item.facultyName || "Faculty TBA"}`, dx + 5, y + 24, {
              width: dayColW - 10,
              lineBreak: false,
              ellipsis: true,
            });
          doc
            .fillColor("#475569")
            .font("Helvetica")
            .fontSize(5.8)
            .text(
              matches.length > 1 ? `${item.roomNo}  (+${matches.length - 1} parallel)` : `${item.roomNo} Â· ${meta.short}`,
              dx + 5,
              y + h - 11,
              { width: dayColW - 10, lineBreak: false, ellipsis: true }
            );
        }
      });

      y += h;
    }

    // Subjectâ€“Faculty Legend Table (compact summary)
    const legendMap = new Map<string, { code: string; name: string; faculty: string; count: number }>();
    for (const s of input.slots) {
      const key = `${s.subjectCode}:${s.facultyName || "TBA"}`;
      const existing = legendMap.get(key) ?? {
        code: s.subjectCode,
        name: s.subjectName,
        faculty: s.facultyName || "TBA",
        count: 0,
      };
      existing.count++;
      legendMap.set(key, existing);
    }
    const legendItems = Array.from(legendMap.values()).slice(0, 8);
    if (legendItems.length > 0 && y < 500) {
      y += 10;
      doc
        .fillColor("#1e3a8a")
        .font("Helvetica-Bold")
        .fontSize(7.5)
        .text("SUBJECT & FACULTY SUMMARY", margin, y);
      y += 11;
      const half = Math.ceil(legendItems.length / 2);
      const colW = contentW / 2 - 6;
      legendItems.forEach((it, idx) => {
        const col = idx < half ? 0 : 1;
        const row = idx < half ? idx : idx - half;
        const lx = margin + col * (colW + 12);
        const ly = y + row * 12;
        doc
          .fillColor("#0f172a")
          .font("Helvetica-Bold")
          .fontSize(6.5)
          .text(`${it.code}`, lx, ly, { width: 48, lineBreak: false, ellipsis: true });
        doc
          .fillColor("#334155")
          .font("Helvetica")
          .fontSize(6.5)
          .text(`${it.name} â€” ${it.faculty} (${it.count} slot/wk)`, lx + 50, ly, {
            width: colW - 52,
            lineBreak: false,
            ellipsis: true,
          });
      });
    }

    // Official Signature Block anchored cleanly near bottom
    const sigY = 550;
    const sigLabels = ["Timetable Coordinator", "Head of Department (HOD)", "Principal (with Seal)"];
    const sigW = contentW / 3;
    sigLabels.forEach((label, i) => {
      const sx = margin + i * sigW;
      doc
        .moveTo(sx + 30, sigY)
        .lineTo(sx + sigW - 30, sigY)
        .strokeColor("#64748b")
        .lineWidth(0.7)
        .stroke();
      doc
        .fillColor("#334155")
        .font("Helvetica-Bold")
        .fontSize(7.5)
        .text(label, sx + 10, sigY + 5, { width: sigW - 20, align: "center" });
    });

    doc.end();
  });
}
