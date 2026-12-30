import { getPublicSiteSettings } from "@/lib/site-settings";
import { drawAmkaPdfEmblem } from "@/lib/pdf/logo-emblem";
import { db } from "@/lib/db";

export { drawAmkaPdfEmblem };

export interface OfficialPdfBranding {
  brandName: string;
  tagline: string;
  officeAddress: string;
  cityState: string;
  phone: string;
  email: string;
  primaryColor: string;
  logoLightUrl: string | null;
}

export async function getOfficialPdfBranding(collegeId?: string | null): Promise<OfficialPdfBranding> {
  const s = await getPublicSiteSettings();
  if (collegeId) {
    try {
      const sub = await db.collegeSubscription.findUnique({
        where: { collegeId },
        select: {
          customBrandName: true,
          customLogoUrl: true,
          customHeaderSubtitle: true,
          customAddress: true,
          customPhone: true,
          customEmail: true,
        },
      });
      if (sub && sub.customBrandName) {
        return {
          brandName: sub.customBrandName,
          tagline: sub.customHeaderSubtitle || s.heroBadge || "Campus ERP",
          officeAddress: sub.customAddress || s.officeAddress || "",
          cityState: "",
          phone: sub.customPhone || s.primaryPhone || "",
          email: sub.customEmail || s.officialEmail || "",
          primaryColor: s.primaryColor || "#1d4ed8",
          logoLightUrl: sub.customLogoUrl ?? s.logoLightUrl ?? null,
        };
      }
    } catch {
      // Fallback cleanly to site_settings
    }
  }
  return {
    brandName: s.brandName || "AMKA EduLink",
    tagline: s.heroBadge || "Multi-College Admission & Campus ERP",
    officeAddress: s.officeAddress || "",
    cityState: s.cityState || "",
    phone: s.primaryPhone || "",
    email: s.officialEmail || "",
    primaryColor: s.primaryColor || "#1d4ed8",
    logoLightUrl: s.logoLightUrl ?? null,
  };
}

/**
 * Shared Official PDF Header used across all AMKA EduLink PDF generators.
 * Renders the vector emblem, live site_settings branding, optional college title,
 * and document title banner cleanly.
 */
export function drawOfficialPdfHeader(
  doc: PDFKit.PDFDocument,
  params: {
    branding: OfficialPdfBranding;
    documentTitle: string;
    subtitle?: string;
    collegeName?: string | null;
    collegeLocation?: string | null;
    rightBadge?: string | null;
    x?: number;
    y?: number;
    width?: number;
  }
): number {
  const x = params.x ?? 40;
  const y = params.y ?? 36;
  const width = params.width ?? doc.page.width - x * 2;
  const accent = params.branding.primaryColor || "#1d4ed8";

  // Top brand bar
  drawAmkaPdfEmblem(doc, x, y, 40);

  doc
    .font("Helvetica-Bold")
    .fontSize(15)
    .fillColor("#0f172a")
    .text(params.branding.brandName, x + 50, y + 2, { width: width - 190 });

  const subLine = params.collegeName
    ? `${params.collegeName}${params.collegeLocation ? ` • ${params.collegeLocation}` : ""}`
    : params.branding.tagline;

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#475569")
    .text(subLine, x + 50, y + 20, { width: width - 190 });

  const contactBits = [
    params.branding.officeAddress,
    params.branding.cityState,
    params.branding.phone,
    params.branding.email,
  ]
    .filter(Boolean)
    .join("  |  ");

  if (contactBits) {
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor("#64748b")
      .text(contactBits, x + 50, y + 32, { width: width - 190 });
  }

  // Right document badge
  const badgeW = 140;
  const badgeX = x + width - badgeW;
  doc.roundedRect(badgeX, y + 2, badgeW, 38, 6).fill("#eff6ff");
  doc
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .fillColor(accent)
    .text(params.documentTitle, badgeX + 6, y + 8, {
      width: badgeW - 12,
      align: "center",
    });
  if (params.rightBadge || params.subtitle) {
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor("#334155")
      .text(params.rightBadge || params.subtitle || "", badgeX + 6, y + 23, {
        width: badgeW - 12,
        align: "center",
      });
  }

  const lineY = y + 48;
  doc.moveTo(x, lineY).lineTo(x + width, lineY).strokeColor("#cbd5e1").lineWidth(1).stroke();

  return lineY + 12;
}
