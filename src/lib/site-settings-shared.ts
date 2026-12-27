export type AssetSlot =
  | "logo_light"
  | "logo_dark"
  | "favicon"
  | "hero_banner"
  | "og_image";

export interface CustomStatItem {
  label: string;
  value: string;
}

export interface SiteSettingsData {
  // Branding
  brandName: string;
  brandTagline: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  // Announcement Ticker
  announcementEnabled: boolean;
  announcementText: string;
  announcementCtaLabel: string;
  announcementCtaUrl: string;
  // Homepage Hero & About CMS
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  heroBannerUrl: string | null;
  heroPrimaryCtaLabel: string;
  heroPrimaryCtaUrl: string;
  heroSecondaryCtaLabel: string;
  heroSecondaryCtaUrl: string;
  aboutHeading: string;
  aboutDescription: string;
  visionText: string;
  missionText: string;
  statsMode: "AUTO_FROM_ERP" | "CUSTOM";
  customStats: CustomStatItem[];
  // Contact, WhatsApp & Social
  officeAddress: string;
  cityState: string;
  primaryPhone: string;
  secondaryPhone: string;
  officialEmail: string;
  whatsappNumber: string;
  whatsappDefaultMessage: string;
  officeTimings: string;
  googleMapsUrl: string;
  facebookUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  linkedinUrl: string;
  // Public Portal Toggles & Receipt Footer
  showCollegesSection: boolean;
  showCoursesSection: boolean;
  showFacultySection: boolean;
  showGallerySection: boolean;
  enableStudentRegistration: boolean;
  enableAgentRegistration: boolean;
  showWhatsappWidget: boolean;
  receiptOfficeNote: string;
  receiptVisitTimings: string;
  footerCopyrightText: string;
  // SEO & Link Preview
  seoTitle: string;
  seoDescription: string;
  ogImageUrl: string | null;
  // Metadata (stripped from public payload)
  updatedBy: string | null;
  updatedAt: string | null;
}

export type PublicSiteSettings = Omit<SiteSettingsData, "updatedBy">;

export interface ThemePalettePreset {
  id: string;
  name: string;
  primary: string;
  accent: string;
  description: string;
}

export const CURATED_THEME_PALETTES: ThemePalettePreset[] = [
  {
    id: "royal-blue",
    name: "Royal Blue",
    primary: "#1e3a8a",
    accent: "#059669",
    description: "Classic trust & academic authority (Default)",
  },
  {
    id: "navy-teal",
    name: "Deep Navy & Teal",
    primary: "#0f2942",
    accent: "#0d9488",
    description: "Modern healthcare & medical education tone",
  },
  {
    id: "emerald-academic",
    name: "Emerald Academic",
    primary: "#065f46",
    accent: "#1d4ed8",
    description: "Fresh clinical nursing & allied sciences feel",
  },
  {
    id: "maroon-heritage",
    name: "Maroon Heritage",
    primary: "#7f1d1d",
    accent: "#b45309",
    description: "Prestigious university heritage aesthetic",
  },
  {
    id: "slate-modern",
    name: "Slate Modern",
    primary: "#1e293b",
    accent: "#2563eb",
    description: "Clean minimalist executive SaaS styling",
  },
];

export const DEFAULT_CUSTOM_STATS: CustomStatItem[] = [
  { label: "Partner Colleges", value: "10+" },
  { label: "Active Courses", value: "20+" },
  { label: "Students Guided", value: "1,500+" },
  { label: "Guided Support", value: "100%" },
];

export const DEFAULT_SITE_SETTINGS: SiteSettingsData = {
  brandName: "AMKA EduLink",
  brandTagline: "Trusted Multi-College Admission & ERP Platform",
  logoLightUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  primaryColor: "#1e3a8a",
  accentColor: "#059669",
  announcementEnabled: false,
  announcementText: "Admissions Open for 2026-27 Academic Session — Apply Online Now",
  announcementCtaLabel: "Apply Now",
  announcementCtaUrl: "#register",
  heroBadge: "Admissions Open — University-Affiliated Colleges & Programs",
  heroTitle: "Build Your Future with Trusted Colleges & Guided Admissions",
  heroSubtitle:
    "AMKA EduLink connects students and parents with recognized colleges across healthcare, B.Sc Nursing, M.Sc Nursing, Paramedical, BPT, MPT, B-Pharmacy, D-Pharmacy, GNM Nursing, PBBSC-Nursing, BAMS, management, and degree programs — offering transparent counseling, document verification, and end-to-end admission support.",
  heroBannerUrl: null,
  heroPrimaryCtaLabel: "Apply / Register Now",
  heroPrimaryCtaUrl: "#register",
  heroSecondaryCtaLabel: "Explore Colleges & Courses",
  heroSecondaryCtaUrl: "#colleges",
  aboutHeading: "Transparent, Student-First College Guidance & Campus Support",
  aboutDescription:
    "We help students and families make confident academic decisions by bringing affiliated colleges, verified course eligibility, clear fee structures, and dedicated admission counseling under one trusted platform.",
  visionText:
    "To be India's most transparent and trusted higher-education guidance & multi-college academic network for healthcare, pharmacy, and professional programs.",
  missionText:
    "Deliver honest counseling, verified university affiliations, end-to-end digital records, and dedicated student support from enquiry through graduation.",
  statsMode: "AUTO_FROM_ERP",
  customStats: DEFAULT_CUSTOM_STATS,
  officeAddress: "",
  cityState: "",
  primaryPhone: "",
  secondaryPhone: "",
  officialEmail: "",
  whatsappNumber: "",
  whatsappDefaultMessage: "Hello AMKA EduLink, I would like admission guidance.",
  officeTimings: "Mon – Sat: 9:30 AM to 6:30 PM",
  googleMapsUrl: "",
  facebookUrl: "",
  instagramUrl: "",
  youtubeUrl: "",
  linkedinUrl: "",
  showCollegesSection: true,
  showCoursesSection: true,
  showFacultySection: true,
  showGallerySection: true,
  enableStudentRegistration: true,
  enableAgentRegistration: true,
  showWhatsappWidget: true,
  receiptOfficeNote:
    "To confirm your admission, you MUST visit the college / AMKA EduLink admission office in person and submit your ORIGINAL documents listed below along with this receipt.",
  receiptVisitTimings: "Mon – Sat: 9:30 AM to 6:00 PM (IST)",
  footerCopyrightText: `© ${new Date().getFullYear()} AMKA EduLink. All rights reserved.`,
  seoTitle: "AMKA EduLink — Multi-College Admission & ERP Platform",
  seoDescription:
    "Trusted guidance for university-affiliated healthcare, nursing, pharmacy, physiotherapy, paramedical, management, and degree college admissions.",
  ogImageUrl: null,
  updatedBy: null,
  updatedAt: null,
};

export function sanitizeHexColor(value: string | null | undefined, fallback: string): string {
  const clean = String(value ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeSafeLinkUrl(value: string | null | undefined, fallback = ""): string {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (raw.startsWith("#") || (raw.startsWith("/") && !raw.startsWith("//"))) return raw;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:" ||
      parsed.protocol === "tel:"
    ) {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function shiftHexColor(hex: string, ratio: number): string {
  const clean = sanitizeHexColor(hex, "#1e3a8a").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = (c: number) => {
    const target = ratio >= 0 ? 255 : 0;
    return Math.round(c + (target - c) * Math.abs(ratio));
  };
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${toHex(mix(r))}${toHex(mix(g))}${toHex(mix(b))}`;
}
