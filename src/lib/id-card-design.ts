export type IdCardFontFamily = "HELVETICA" | "TIMES" | "COURIER";
export type IdCardPhotoPosition = "LEFT" | "RIGHT" | "TOP_CENTER";
export type IdCardPhotoShape = "SQUARE" | "ROUNDED" | "CIRCLE";
export type IdCardTextAlign = "left" | "center" | "right";
export type IdCardQrPosition = "BOTTOM_RIGHT" | "BOTTOM_LEFT";

export interface IdCardDesignConfig {
  orientation: "LANDSCAPE" | "PORTRAIT";
  photoPosition: IdCardPhotoPosition;
  photoWidth: number;
  photoHeight: number;
  photoOffsetX: number;
  photoOffsetY: number;
  photoShape: IdCardPhotoShape;
  photoBorderWidth: number;
  headerAlign: IdCardTextAlign;
  detailsAlign: IdCardTextAlign;
  backAlign: IdCardTextAlign;
  headerHeight: number;
  detailsOffsetX: number;
  detailsOffsetY: number;
  lineSpacing: number;
  qrPosition: IdCardQrPosition;
  qrSize: number;
  cardPadding: number;
  fontFamily: IdCardFontFamily;
  headerTitleSize: number;
  headerSubtitleSize: number;
  studentNameSize: number;
  fieldTextSize: number;
  backTextSize: number;
  footerTextSize: number;
  headerBgColor: string;
  headerTextColor: string;
  accentColor: string;
  cardBgColor: string;
  nameColor: string;
  labelColor: string;
  valueColor: string;
  footerBgColor: string;
  footerTextColor: string;
}

export const DEFAULT_ID_CARD_DESIGN_CONFIG: IdCardDesignConfig = {
  orientation: "LANDSCAPE",
  photoPosition: "LEFT",
  photoWidth: 50,
  photoHeight: 62,
  photoOffsetX: 0,
  photoOffsetY: 0,
  photoShape: "ROUNDED",
  photoBorderWidth: 1.2,
  headerAlign: "left",
  detailsAlign: "left",
  backAlign: "left",
  headerHeight: 28,
  detailsOffsetX: 0,
  detailsOffsetY: 0,
  lineSpacing: 1.15,
  qrPosition: "BOTTOM_RIGHT",
  qrSize: 40,
  cardPadding: 9,
  fontFamily: "HELVETICA",
  headerTitleSize: 8.2,
  headerSubtitleSize: 5.5,
  studentNameSize: 9.0,
  fieldTextSize: 6.0,
  backTextSize: 5.4,
  footerTextSize: 5.4,
  headerBgColor: "#1e3a8a",
  headerTextColor: "#ffffff",
  accentColor: "#1e3a8a",
  cardBgColor: "#ffffff",
  nameColor: "#0f172a",
  labelColor: "#475569",
  valueColor: "#0f172a",
  footerBgColor: "#f8fafc",
  footerTextColor: "#0f172a",
};

export interface IdCardColorPreset {
  id: string;
  name: string;
  headerBgColor: string;
  headerTextColor: string;
  accentColor: string;
  cardBgColor: string;
  nameColor: string;
  labelColor: string;
  valueColor: string;
  footerBgColor: string;
  footerTextColor: string;
}

export const ID_CARD_COLOR_PRESETS: IdCardColorPreset[] = [
  {
    id: "amka_royal_blue",
    name: "AMKA Royal Blue",
    headerBgColor: "#1e3a8a",
    headerTextColor: "#ffffff",
    accentColor: "#1e3a8a",
    cardBgColor: "#ffffff",
    nameColor: "#0f172a",
    labelColor: "#475569",
    valueColor: "#0f172a",
    footerBgColor: "#f8fafc",
    footerTextColor: "#0f172a",
  },
  {
    id: "medical_emerald",
    name: "Medical Emerald",
    headerBgColor: "#065f46",
    headerTextColor: "#ffffff",
    accentColor: "#059669",
    cardBgColor: "#ffffff",
    nameColor: "#064e3b",
    labelColor: "#475569",
    valueColor: "#0f172a",
    footerBgColor: "#ecfdf5",
    footerTextColor: "#065f46",
  },
  {
    id: "academic_maroon",
    name: "Academic Maroon",
    headerBgColor: "#7f1d1d",
    headerTextColor: "#ffffff",
    accentColor: "#991b1b",
    cardBgColor: "#ffffff",
    nameColor: "#450a0a",
    labelColor: "#57534e",
    valueColor: "#1c1917",
    footerBgColor: "#fef2f2",
    footerTextColor: "#7f1d1d",
  },
  {
    id: "navy_gold",
    name: "Executive Navy & Gold",
    headerBgColor: "#0f172a",
    headerTextColor: "#fde68a",
    accentColor: "#b45309",
    cardBgColor: "#ffffff",
    nameColor: "#0f172a",
    labelColor: "#475569",
    valueColor: "#0f172a",
    footerBgColor: "#fffbeb",
    footerTextColor: "#92400e",
  },
  {
    id: "modern_charcoal",
    name: "Modern Charcoal",
    headerBgColor: "#1f2937",
    headerTextColor: "#f9fafb",
    accentColor: "#374151",
    cardBgColor: "#ffffff",
    nameColor: "#111827",
    labelColor: "#6b7280",
    valueColor: "#111827",
    footerBgColor: "#f3f4f6",
    footerTextColor: "#1f2937",
  },
];

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

export function sanitizeIdCardDesignConfig(
  raw: unknown,
  legacyAccentColor?: string | null,
  legacyOrientation?: "LANDSCAPE" | "PORTRAIT" | null
): IdCardDesignConfig {
  const d = DEFAULT_ID_CARD_DESIGN_CONFIG;
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const fallbackAccent = safeHex(legacyAccentColor, d.accentColor);
  const orientation =
    obj.orientation === "PORTRAIT" || obj.orientation === "LANDSCAPE"
      ? obj.orientation
      : legacyOrientation ?? d.orientation;

  const photoPosition: IdCardPhotoPosition =
    obj.photoPosition === "LEFT" ||
    obj.photoPosition === "RIGHT" ||
    obj.photoPosition === "TOP_CENTER"
      ? obj.photoPosition
      : orientation === "PORTRAIT"
        ? "TOP_CENTER"
        : d.photoPosition;

  const photoShape: IdCardPhotoShape =
    obj.photoShape === "SQUARE" ||
    obj.photoShape === "ROUNDED" ||
    obj.photoShape === "CIRCLE"
      ? obj.photoShape
      : d.photoShape;

  const headerAlign: IdCardTextAlign =
    obj.headerAlign === "left" || obj.headerAlign === "center" || obj.headerAlign === "right"
      ? obj.headerAlign
      : d.headerAlign;
  const detailsAlign: IdCardTextAlign =
    obj.detailsAlign === "left" || obj.detailsAlign === "center" || obj.detailsAlign === "right"
      ? obj.detailsAlign
      : orientation === "PORTRAIT"
        ? "center"
        : d.detailsAlign;
  const backAlign: IdCardTextAlign =
    obj.backAlign === "left" || obj.backAlign === "center" || obj.backAlign === "right"
      ? obj.backAlign
      : d.backAlign;

  const qrPosition: IdCardQrPosition =
    obj.qrPosition === "BOTTOM_LEFT" || obj.qrPosition === "BOTTOM_RIGHT"
      ? obj.qrPosition
      : d.qrPosition;

  const fontFamily: IdCardFontFamily =
    obj.fontFamily === "HELVETICA" ||
    obj.fontFamily === "TIMES" ||
    obj.fontFamily === "COURIER"
      ? obj.fontFamily
      : d.fontFamily;

  return {
    orientation,
    photoPosition,
    photoWidth: clampNum(obj.photoWidth, 42, 72, d.photoWidth),
    photoHeight: clampNum(obj.photoHeight, 42, 76, d.photoHeight),
    photoOffsetX: clampNum(obj.photoOffsetX, -12, 12, d.photoOffsetX),
    photoOffsetY: clampNum(obj.photoOffsetY, -12, 12, d.photoOffsetY),
    photoShape,
    photoBorderWidth: clampNum(obj.photoBorderWidth, 0, 3, d.photoBorderWidth),
    headerAlign,
    detailsAlign,
    backAlign,
    headerHeight: clampNum(obj.headerHeight, 22, 38, d.headerHeight),
    detailsOffsetX: clampNum(obj.detailsOffsetX, -12, 12, d.detailsOffsetX),
    detailsOffsetY: clampNum(obj.detailsOffsetY, -12, 12, d.detailsOffsetY),
    lineSpacing: clampNum(obj.lineSpacing, 1.0, 1.5, d.lineSpacing),
    qrPosition,
    qrSize: clampNum(obj.qrSize, 36, 58, d.qrSize),
    cardPadding: clampNum(obj.cardPadding, 6, 14, d.cardPadding),
    fontFamily,
    headerTitleSize: clampNum(obj.headerTitleSize, 7.5, 12, d.headerTitleSize),
    headerSubtitleSize: clampNum(obj.headerSubtitleSize, 5, 8, d.headerSubtitleSize),
    studentNameSize: clampNum(obj.studentNameSize, 8, 13, d.studentNameSize),
    fieldTextSize: clampNum(obj.fieldTextSize, 5.5, 8.5, d.fieldTextSize),
    backTextSize: clampNum(obj.backTextSize, 5, 7.5, d.backTextSize),
    footerTextSize: clampNum(obj.footerTextSize, 5, 7.5, d.footerTextSize),
    headerBgColor: safeHex(obj.headerBgColor, fallbackAccent),
    headerTextColor: safeHex(obj.headerTextColor, d.headerTextColor),
    accentColor: safeHex(obj.accentColor, fallbackAccent),
    cardBgColor: safeHex(obj.cardBgColor, d.cardBgColor),
    nameColor: safeHex(obj.nameColor, d.nameColor),
    labelColor: safeHex(obj.labelColor, d.labelColor),
    valueColor: safeHex(obj.valueColor, d.valueColor),
    footerBgColor: safeHex(obj.footerBgColor, d.footerBgColor),
    footerTextColor: safeHex(obj.footerTextColor, d.footerTextColor),
  };
}

export function getPdfKitFonts(family: IdCardFontFamily): { regular: string; bold: string } {
  switch (family) {
    case "TIMES":
      return { regular: "Times-Roman", bold: "Times-Bold" };
    case "COURIER":
      return { regular: "Courier", bold: "Courier-Bold" };
    default:
      return { regular: "Helvetica", bold: "Helvetica-Bold" };
  }
}

export function getCssFontFamily(family: IdCardFontFamily): string {
  switch (family) {
    case "TIMES":
      return "Georgia, 'Times New Roman', serif";
    case "COURIER":
      return "'Courier New', Courier, monospace";
    default:
      return "ui-sans-serif, system-ui, -apple-system, sans-serif";
  }
}
