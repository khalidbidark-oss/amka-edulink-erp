import { db } from "@/lib/db";
import {
  type AssetSlot,
  CURATED_THEME_PALETTES,
  type CustomStatItem,
  DEFAULT_CUSTOM_STATS,
  DEFAULT_SITE_SETTINGS,
  type PublicSiteSettings,
  sanitizeHexColor,
  sanitizeSafeLinkUrl,
  shiftHexColor,
  type SiteSettingsData,
  type ThemePalettePreset,
} from "@/lib/site-settings-shared";

export {
  type AssetSlot,
  CURATED_THEME_PALETTES,
  type CustomStatItem,
  DEFAULT_CUSTOM_STATS,
  DEFAULT_SITE_SETTINGS,
  type PublicSiteSettings,
  sanitizeHexColor,
  sanitizeSafeLinkUrl,
  shiftHexColor,
  type SiteSettingsData,
  type ThemePalettePreset,
};

export const ASSET_SLOT_CONFIG: Record<
  AssetSlot,
  { dbKey: string; publicSlug: string; label: string; maxBytes: number; allowSvg: boolean }
> = {
  logo_light: {
    dbKey: "custom_logo",
    publicSlug: "site-logo",
    label: "Primary Logo (Light Background)",
    maxBytes: 2 * 1024 * 1024,
    allowSvg: true,
  },
  logo_dark: {
    dbKey: "brand_logo_dark",
    publicSlug: "logo-dark",
    label: "Dark-Mode / Footer Logo",
    maxBytes: 2 * 1024 * 1024,
    allowSvg: true,
  },
  favicon: {
    dbKey: "brand_favicon",
    publicSlug: "favicon",
    label: "Browser Favicon",
    maxBytes: 1 * 1024 * 1024,
    allowSvg: true,
  },
  hero_banner: {
    dbKey: "brand_hero_banner",
    publicSlug: "hero-banner",
    label: "Hero Banner / Campus Cover",
    maxBytes: 2 * 1024 * 1024,
    allowSvg: false,
  },
  og_image: {
    dbKey: "brand_og_image",
    publicSlug: "og-image",
    label: "SEO Share Preview Image (OG)",
    maxBytes: 2 * 1024 * 1024,
    allowSvg: false,
  },
};

export const PUBLIC_SLUG_TO_DB_KEY: Record<string, string> = {
  "site-logo": "custom_logo",
  "logo-dark": "brand_logo_dark",
  favicon: "brand_favicon",
  "hero-banner": "brand_hero_banner",
  "og-image": "brand_og_image",
};

export const SITE_SETTING_KEYS = {
  brandName: "brand_name",
  brandTagline: "brand_tagline",
  primaryColor: "primary_color",
  accentColor: "accent_color",
  announcementEnabled: "announcement_enabled",
  announcementText: "announcement_text",
  announcementCtaLabel: "announcement_cta_label",
  announcementCtaUrl: "announcement_cta_url",
  heroBadge: "hero_badge",
  heroTitle: "hero_title",
  heroSubtitle: "hero_subtitle",
  heroPrimaryCtaLabel: "hero_primary_cta_label",
  heroPrimaryCtaUrl: "hero_primary_cta_url",
  heroSecondaryCtaLabel: "hero_secondary_cta_label",
  heroSecondaryCtaUrl: "hero_secondary_cta_url",
  aboutHeading: "about_heading",
  aboutDescription: "about_description",
  visionText: "vision_text",
  missionText: "mission_text",
  statsMode: "stats_mode",
  customStatsJson: "custom_stats_json",
  officeAddress: "office_address",
  cityState: "city_state",
  primaryPhone: "primary_phone",
  secondaryPhone: "secondary_phone",
  officialEmail: "official_email",
  whatsappNumber: "whatsapp_number",
  whatsappDefaultMessage: "whatsapp_default_message",
  officeTimings: "office_timings",
  googleMapsUrl: "google_maps_url",
  facebookUrl: "facebook_url",
  instagramUrl: "instagram_url",
  youtubeUrl: "youtube_url",
  linkedinUrl: "linkedin_url",
  showCollegesSection: "show_colleges_section",
  showCoursesSection: "show_courses_section",
  showFacultySection: "show_faculty_section",
  showGallerySection: "show_gallery_section",
  enableStudentRegistration: "enable_student_registration",
  enableAgentRegistration: "enable_agent_registration",
  showWhatsappWidget: "show_whatsapp_widget",
  receiptOfficeNote: "receipt_office_note",
  receiptVisitTimings: "receipt_visit_timings",
  footerCopyrightText: "footer_copyright_text",
  seoTitle: "seo_title",
  seoDescription: "seo_description",
  updatedBy: "site_settings_updated_by",
} as const;

export function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === null || val === "") return fallback;
  return val.toLowerCase() === "true" || val === "1";
}

function parseCustomStats(raw: string | undefined): CustomStatItem[] {
  if (!raw) return DEFAULT_CUSTOM_STATS;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_CUSTOM_STATS;
    const cleaned = parsed
      .slice(0, 4)
      .map((item) => ({
        label: String(item?.label ?? "").trim().slice(0, 40),
        value: String(item?.value ?? "").trim().slice(0, 20),
      }))
      .filter((item) => item.label && item.value);
    return cleaned.length > 0 ? cleaned : DEFAULT_CUSTOM_STATS;
  } catch {
    return DEFAULT_CUSTOM_STATS;
  }
}

export function parseDbDataUri(value: string): { mimeType: string; buffer: Buffer } | null {
  const match = value.match(/^data:([a-zA-Z0-9+/.-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  try {
    return {
      mimeType: match[1],
      buffer: Buffer.from(match[2], "base64"),
    };
  } catch {
    return null;
  }
}

export function validateBrandingImage(
  buffer: Buffer,
  mimeType: string,
  options: { maxBytes: number; allowSvg: boolean }
): { valid: boolean; ext?: string; normalizedMime?: string; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "Uploaded image file is empty." };
  }
  if (buffer.length > options.maxBytes) {
    const mb = Math.round((options.maxBytes / (1024 * 1024)) * 10) / 10;
    return { valid: false, error: `File size must be ${mb} MB or smaller.` };
  }

  const lower = (mimeType || "").toLowerCase();
  if (lower === "image/png") {
    const ok =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    return ok
      ? { valid: true, ext: "png", normalizedMime: "image/png" }
      : { valid: false, error: "File content does not match PNG format." };
  }
  if (lower === "image/jpeg" || lower === "image/jpg") {
    const ok = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return ok
      ? { valid: true, ext: "jpg", normalizedMime: "image/jpeg" }
      : { valid: false, error: "File content does not match JPG format." };
  }
  if (lower === "image/webp") {
    const ok =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";
    return ok
      ? { valid: true, ext: "webp", normalizedMime: "image/webp" }
      : { valid: false, error: "File content does not match WEBP format." };
  }
  if (lower === "image/x-icon" || lower === "image/vnd.microsoft.icon") {
    const ok =
      buffer.length >= 4 &&
      buffer[0] === 0x00 &&
      buffer[1] === 0x00 &&
      buffer[2] === 0x01 &&
      buffer[3] === 0x00;
    return ok
      ? { valid: true, ext: "ico", normalizedMime: "image/x-icon" }
      : { valid: false, error: "File content does not match ICO format." };
  }
  if (lower === "image/svg+xml" && options.allowSvg) {
    const text = buffer.toString("utf8");
    const trimmed = text.trim();
    if (!/<svg[\s>]/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) {
      return { valid: false, error: "Uploaded SVG file is malformed." };
    }
    const dangerous =
      /<\s*(script|foreignObject|iframe|object|embed|applet)\b/i.test(trimmed) ||
      /\bon[a-z]+\s*=/i.test(trimmed) ||
      /javascript\s*:/i.test(trimmed) ||
      /xlink:href\s*=\s*["']\s*data:text\/html/i.test(trimmed);
    if (dangerous) {
      return {
        valid: false,
        error: "SVG rejected because it contains active scripts or unsafe elements.",
      };
    }
    return { valid: true, ext: "svg", normalizedMime: "image/svg+xml" };
  }

  return {
    valid: false,
    error: options.allowSvg
      ? "Only PNG, JPG, WEBP, or SVG images are allowed."
      : "Only PNG, JPG, or WEBP images are allowed for this slot.",
  };
}

const ALL_SITE_KEYS = [
  ...Object.values(SITE_SETTING_KEYS),
  ...Object.values(ASSET_SLOT_CONFIG).map((s) => s.dbKey),
];

export async function getSiteSettings(): Promise<SiteSettingsData> {
  try {
    const rows = await db.siteSetting.findMany({
      where: { key: { in: ALL_SITE_KEYS } },
      select: { key: true, value: true, updatedAt: true },
    });

    const map = new Map<string, { value: string; updatedAt: Date }>();
    let latest: Date | null = null;
    for (const row of rows) {
      map.set(row.key, { value: row.value, updatedAt: row.updatedAt });
      if (!latest || row.updatedAt > latest) latest = row.updatedAt;
    }

    const str = (k: string, fallback: string) => {
      const entry = map.get(k);
      return entry !== undefined ? entry.value : fallback;
    };
    const assetUrl = (slot: AssetSlot) => {
      const cfg = ASSET_SLOT_CONFIG[slot];
      const entry = map.get(cfg.dbKey);
      return entry ? `/api/public/media/${cfg.publicSlug}?v=${entry.updatedAt.getTime()}` : null;
    };

    const statsModeRaw = str(SITE_SETTING_KEYS.statsMode, DEFAULT_SITE_SETTINGS.statsMode);
    const statsMode = statsModeRaw === "CUSTOM" ? "CUSTOM" : "AUTO_FROM_ERP";

    return {
      brandName:
        str(SITE_SETTING_KEYS.brandName, DEFAULT_SITE_SETTINGS.brandName).trim() ||
        DEFAULT_SITE_SETTINGS.brandName,
      brandTagline: str(SITE_SETTING_KEYS.brandTagline, DEFAULT_SITE_SETTINGS.brandTagline),
      logoLightUrl: assetUrl("logo_light"),
      logoDarkUrl: assetUrl("logo_dark"),
      faviconUrl: assetUrl("favicon"),
      primaryColor: sanitizeHexColor(
        str(SITE_SETTING_KEYS.primaryColor, DEFAULT_SITE_SETTINGS.primaryColor),
        DEFAULT_SITE_SETTINGS.primaryColor
      ),
      accentColor: sanitizeHexColor(
        str(SITE_SETTING_KEYS.accentColor, DEFAULT_SITE_SETTINGS.accentColor),
        DEFAULT_SITE_SETTINGS.accentColor
      ),
      announcementEnabled: parseBool(
        map.get(SITE_SETTING_KEYS.announcementEnabled)?.value,
        DEFAULT_SITE_SETTINGS.announcementEnabled
      ),
      announcementText: str(
        SITE_SETTING_KEYS.announcementText,
        DEFAULT_SITE_SETTINGS.announcementText
      ),
      announcementCtaLabel: str(
        SITE_SETTING_KEYS.announcementCtaLabel,
        DEFAULT_SITE_SETTINGS.announcementCtaLabel
      ),
      announcementCtaUrl: sanitizeSafeLinkUrl(
        str(SITE_SETTING_KEYS.announcementCtaUrl, DEFAULT_SITE_SETTINGS.announcementCtaUrl),
        "#register"
      ),
      heroBadge: str(SITE_SETTING_KEYS.heroBadge, DEFAULT_SITE_SETTINGS.heroBadge),
      heroTitle: str(SITE_SETTING_KEYS.heroTitle, DEFAULT_SITE_SETTINGS.heroTitle),
      heroSubtitle: str(SITE_SETTING_KEYS.heroSubtitle, DEFAULT_SITE_SETTINGS.heroSubtitle),
      heroBannerUrl: assetUrl("hero_banner"),
      heroPrimaryCtaLabel: str(
        SITE_SETTING_KEYS.heroPrimaryCtaLabel,
        DEFAULT_SITE_SETTINGS.heroPrimaryCtaLabel
      ),
      heroPrimaryCtaUrl: sanitizeSafeLinkUrl(
        str(SITE_SETTING_KEYS.heroPrimaryCtaUrl, DEFAULT_SITE_SETTINGS.heroPrimaryCtaUrl),
        "#register"
      ),
      heroSecondaryCtaLabel: str(
        SITE_SETTING_KEYS.heroSecondaryCtaLabel,
        DEFAULT_SITE_SETTINGS.heroSecondaryCtaLabel
      ),
      heroSecondaryCtaUrl: sanitizeSafeLinkUrl(
        str(SITE_SETTING_KEYS.heroSecondaryCtaUrl, DEFAULT_SITE_SETTINGS.heroSecondaryCtaUrl),
        "#colleges"
      ),
      aboutHeading: str(SITE_SETTING_KEYS.aboutHeading, DEFAULT_SITE_SETTINGS.aboutHeading),
      aboutDescription: str(
        SITE_SETTING_KEYS.aboutDescription,
        DEFAULT_SITE_SETTINGS.aboutDescription
      ),
      visionText: str(SITE_SETTING_KEYS.visionText, DEFAULT_SITE_SETTINGS.visionText),
      missionText: str(SITE_SETTING_KEYS.missionText, DEFAULT_SITE_SETTINGS.missionText),
      statsMode,
      customStats: parseCustomStats(map.get(SITE_SETTING_KEYS.customStatsJson)?.value),
      officeAddress: str(SITE_SETTING_KEYS.officeAddress, DEFAULT_SITE_SETTINGS.officeAddress),
      cityState: str(SITE_SETTING_KEYS.cityState, DEFAULT_SITE_SETTINGS.cityState),
      primaryPhone: str(SITE_SETTING_KEYS.primaryPhone, DEFAULT_SITE_SETTINGS.primaryPhone),
      secondaryPhone: str(SITE_SETTING_KEYS.secondaryPhone, DEFAULT_SITE_SETTINGS.secondaryPhone),
      officialEmail: str(SITE_SETTING_KEYS.officialEmail, DEFAULT_SITE_SETTINGS.officialEmail),
      whatsappNumber: str(SITE_SETTING_KEYS.whatsappNumber, DEFAULT_SITE_SETTINGS.whatsappNumber),
      whatsappDefaultMessage: str(
        SITE_SETTING_KEYS.whatsappDefaultMessage,
        DEFAULT_SITE_SETTINGS.whatsappDefaultMessage
      ),
      officeTimings: str(SITE_SETTING_KEYS.officeTimings, DEFAULT_SITE_SETTINGS.officeTimings),
      googleMapsUrl: sanitizeSafeLinkUrl(str(SITE_SETTING_KEYS.googleMapsUrl, ""), ""),
      facebookUrl: sanitizeSafeLinkUrl(str(SITE_SETTING_KEYS.facebookUrl, ""), ""),
      instagramUrl: sanitizeSafeLinkUrl(str(SITE_SETTING_KEYS.instagramUrl, ""), ""),
      youtubeUrl: sanitizeSafeLinkUrl(str(SITE_SETTING_KEYS.youtubeUrl, ""), ""),
      linkedinUrl: sanitizeSafeLinkUrl(str(SITE_SETTING_KEYS.linkedinUrl, ""), ""),
      showCollegesSection: parseBool(map.get(SITE_SETTING_KEYS.showCollegesSection)?.value, true),
      showCoursesSection: parseBool(map.get(SITE_SETTING_KEYS.showCoursesSection)?.value, true),
      showFacultySection: parseBool(map.get(SITE_SETTING_KEYS.showFacultySection)?.value, true),
      showGallerySection: parseBool(map.get(SITE_SETTING_KEYS.showGallerySection)?.value, true),
      enableStudentRegistration: parseBool(
        map.get(SITE_SETTING_KEYS.enableStudentRegistration)?.value,
        true
      ),
      enableAgentRegistration: parseBool(
        map.get(SITE_SETTING_KEYS.enableAgentRegistration)?.value,
        true
      ),
      showWhatsappWidget: parseBool(map.get(SITE_SETTING_KEYS.showWhatsappWidget)?.value, true),
      receiptOfficeNote: str(
        SITE_SETTING_KEYS.receiptOfficeNote,
        DEFAULT_SITE_SETTINGS.receiptOfficeNote
      ),
      receiptVisitTimings: str(
        SITE_SETTING_KEYS.receiptVisitTimings,
        DEFAULT_SITE_SETTINGS.receiptVisitTimings
      ),
      footerCopyrightText: str(
        SITE_SETTING_KEYS.footerCopyrightText,
        DEFAULT_SITE_SETTINGS.footerCopyrightText
      ),
      seoTitle: str(SITE_SETTING_KEYS.seoTitle, DEFAULT_SITE_SETTINGS.seoTitle),
      seoDescription: str(SITE_SETTING_KEYS.seoDescription, DEFAULT_SITE_SETTINGS.seoDescription),
      ogImageUrl: assetUrl("og_image"),
      updatedBy: map.get(SITE_SETTING_KEYS.updatedBy)?.value ?? null,
      updatedAt: latest ? latest.toISOString() : null,
    };
  } catch (err) {
    console.error("[Site Settings Read Error]", err);
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

export async function getPublicSiteSettings(): Promise<PublicSiteSettings> {
  const full = await getSiteSettings();
  const { updatedBy: _omit, ...pub } = full;
  void _omit;
  return pub;
}
