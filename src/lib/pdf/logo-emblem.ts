/**
 * Draws the official AMKA EduLink vector emblem directly onto a PDFKit document
 * (zero external image I/O required on serverless runtimes).
 */
export function drawAmkaPdfEmblem(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  size: number
) {
  const s = size / 48;
  doc.save();
  doc.translate(x, y);
  doc.scale(s);

  // Rounded badge background
  doc.roundedRect(0, 0, 48, 48, 12).fill("#1d4ed8");
  // Graduation cap diamond
  doc
    .moveTo(24, 9)
    .lineTo(7.5, 17)
    .lineTo(24, 25)
    .lineTo(40.5, 17)
    .closePath()
    .fill("#ffffff");
  // Cap base
  doc
    .moveTo(14, 21.5)
    .lineTo(24, 26.5)
    .lineTo(34, 21.5)
    .lineTo(34, 27.5)
    .quadraticCurveTo(24, 33, 14, 27.5)
    .closePath()
    .fill("#dbeafe");
  // Tassel
  doc.moveTo(37.5, 18.5).lineTo(37.5, 27).strokeColor("#34d399").lineWidth(2).stroke();
  doc.circle(37.5, 28.2, 1.8).fill("#34d399");
  // Healthcare pulse motif
  doc
    .moveTo(13.5, 37.5)
    .lineTo(19, 37.5)
    .lineTo(21, 34.5)
    .lineTo(23.5, 40)
    .lineTo(26, 36)
    .lineTo(28, 37.5)
    .lineTo(34.5, 37.5)
    .strokeColor("#34d399")
    .lineWidth(2)
    .stroke();

  doc.restore();
}
