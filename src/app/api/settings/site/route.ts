import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  getSiteSettings,
  sanitizeHexColor,
  sanitizeSafeLinkUrl,
  SITE_SETTING_KEYS,
} from "@/lib/site-settings";

export const dynamic = "force-dynamic";

function isSuperAdmin(role: string) {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

const optionalUrl = z.string().trim().max(500).optional();
const optionalText = (max: number) => z.string().trim().max(max).optional();

const updateSiteSchema = z.object({
  section: z.string().trim().max(60).optional(),
  // Branding
  brandName: optionalText(100),
  brandTagline: optionalText(200),
  primaryColor: optionalText(20),
  accentColor: optionalText(20),
  // Announcement Ticker
  announcementEnabled: z.boolean().optional(),
  announcementText: optionalText(300),
  announcementCtaLabel: optionalText(60),
  announcementCtaUrl: optionalUrl,
  // Hero & About
  heroBadge: optionalText(160),
  heroTitle: optionalText(220),
  heroSubtitle: optionalText(1200),
  heroPrimaryCtaLabel: optionalText(60),
  heroPrimaryCtaUrl: optionalUrl,
  heroSecondaryCtaLabel: optionalText(60),
  heroSecondaryCtaUrl: optionalUrl,
  aboutHeading: optionalText(200),
  aboutDescription: optionalText(1200),
  visionText: optionalText(800),
  missionText: optionalText(800),
  statsMode: z.enum(["AUTO_FROM_ERP", "CUSTOM"]).optional(),
  customStats: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40),
        value: z.string().trim().min(1).max(20),
      })
    )
    .max(4)
    .optional(),
  // Contact, WhatsApp & Social
  officeAddress: optionalText(400),
  cityState: optionalText(120),
  primaryPhone: optionalText(40),
  secondaryPhone: optionalText(40),
  officialEmail: z.string().trim().max(160).optional(),
  whatsappNumber: optionalText(40),
  whatsappDefaultMessage: optionalText(500),
  officeTimings: optionalText(140),
  googleMapsUrl: optionalUrl,
  facebookUrl: optionalUrl,
  instagramUrl: optionalUrl,
  youtubeUrl: optionalUrl,
  linkedinUrl: optionalUrl,
  // Visibility Toggles & Receipt Footer
  showCollegesSection: z.boolean().optional(),
  showCoursesSection: z.boolean().optional(),
  showFacultySection: z.boolean().optional(),
  showGallerySection: z.boolean().optional(),
  enableStudentRegistration: z.boolean().optional(),
  enableAgentRegistration: z.boolean().optional(),
  showWhatsappWidget: z.boolean().optional(),
  receiptOfficeNote: optionalText(800),
  receiptVisitTimings: optionalText(200),
  footerCopyrightText: optionalText(200),
  // SEO
  seoTitle: optionalText(160),
  seoDescription: optionalText(400),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can manage Website & Branding Settings." },
        { status: 403 }
      );
    }
    const settings = await getSiteSettings();
    return NextResponse.json(settings, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

async function saveSiteSettings(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!isSuperAdmin(ctx.role)) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can update Website & Branding Settings." },
        { status: 403 }
      );
    }

    const parsed = updateSiteSchema.parse(await req.json());

    // Validate email format if provided and non-empty
    if (parsed.officialEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed.officialEmail)) {
      return NextResponse.json(
        { error: "Please enter a valid Official Email address." },
        { status: 400 }
      );
    }

    const upserts: Array<{ key: string; value: string }> = [];
    const pushStr = (key: string, val: string | undefined) => {
      if (val !== undefined) upserts.push({ key, value: val });
    };
    const pushBool = (key: string, val: boolean | undefined) => {
      if (val !== undefined) upserts.push({ key, value: val ? "true" : "false" });
    };
    const pushColor = (key: string, val: string | undefined, fallback: string) => {
      if (val !== undefined) upserts.push({ key, value: sanitizeHexColor(val, fallback) });
    };
    const pushUrl = (key: string, val: string | undefined, fallback = "") => {
      if (val !== undefined) upserts.push({ key, value: sanitizeSafeLinkUrl(val, fallback) });
    };

    pushStr(SITE_SETTING_KEYS.brandName, parsed.brandName);
    pushStr(SITE_SETTING_KEYS.brandTagline, parsed.brandTagline);
    pushColor(SITE_SETTING_KEYS.primaryColor, parsed.primaryColor, "#1e3a8a");
    pushColor(SITE_SETTING_KEYS.accentColor, parsed.accentColor, "#059669");

    pushBool(SITE_SETTING_KEYS.announcementEnabled, parsed.announcementEnabled);
    pushStr(SITE_SETTING_KEYS.announcementText, parsed.announcementText);
    pushStr(SITE_SETTING_KEYS.announcementCtaLabel, parsed.announcementCtaLabel);
    pushUrl(SITE_SETTING_KEYS.announcementCtaUrl, parsed.announcementCtaUrl, "#register");

    pushStr(SITE_SETTING_KEYS.heroBadge, parsed.heroBadge);
    pushStr(SITE_SETTING_KEYS.heroTitle, parsed.heroTitle);
    pushStr(SITE_SETTING_KEYS.heroSubtitle, parsed.heroSubtitle);
    pushStr(SITE_SETTING_KEYS.heroPrimaryCtaLabel, parsed.heroPrimaryCtaLabel);
    pushUrl(SITE_SETTING_KEYS.heroPrimaryCtaUrl, parsed.heroPrimaryCtaUrl, "#register");
    pushStr(SITE_SETTING_KEYS.heroSecondaryCtaLabel, parsed.heroSecondaryCtaLabel);
    pushUrl(SITE_SETTING_KEYS.heroSecondaryCtaUrl, parsed.heroSecondaryCtaUrl, "#colleges");

    pushStr(SITE_SETTING_KEYS.aboutHeading, parsed.aboutHeading);
    pushStr(SITE_SETTING_KEYS.aboutDescription, parsed.aboutDescription);
    pushStr(SITE_SETTING_KEYS.visionText, parsed.visionText);
    pushStr(SITE_SETTING_KEYS.missionText, parsed.missionText);
    if (parsed.statsMode !== undefined) {
      upserts.push({ key: SITE_SETTING_KEYS.statsMode, value: parsed.statsMode });
    }
    if (parsed.customStats !== undefined) {
      upserts.push({
        key: SITE_SETTING_KEYS.customStatsJson,
        value: JSON.stringify(parsed.customStats),
      });
    }

    pushStr(SITE_SETTING_KEYS.officeAddress, parsed.officeAddress);
    pushStr(SITE_SETTING_KEYS.cityState, parsed.cityState);
    pushStr(SITE_SETTING_KEYS.primaryPhone, parsed.primaryPhone);
    pushStr(SITE_SETTING_KEYS.secondaryPhone, parsed.secondaryPhone);
    pushStr(SITE_SETTING_KEYS.officialEmail, parsed.officialEmail);
    pushStr(SITE_SETTING_KEYS.whatsappNumber, parsed.whatsappNumber);
    pushStr(SITE_SETTING_KEYS.whatsappDefaultMessage, parsed.whatsappDefaultMessage);
    pushStr(SITE_SETTING_KEYS.officeTimings, parsed.officeTimings);
    pushUrl(SITE_SETTING_KEYS.googleMapsUrl, parsed.googleMapsUrl, "");
    pushUrl(SITE_SETTING_KEYS.facebookUrl, parsed.facebookUrl, "");
    pushUrl(SITE_SETTING_KEYS.instagramUrl, parsed.instagramUrl, "");
    pushUrl(SITE_SETTING_KEYS.youtubeUrl, parsed.youtubeUrl, "");
    pushUrl(SITE_SETTING_KEYS.linkedinUrl, parsed.linkedinUrl, "");

    pushBool(SITE_SETTING_KEYS.showCollegesSection, parsed.showCollegesSection);
    pushBool(SITE_SETTING_KEYS.showCoursesSection, parsed.showCoursesSection);
    pushBool(SITE_SETTING_KEYS.showFacultySection, parsed.showFacultySection);
    pushBool(SITE_SETTING_KEYS.showGallerySection, parsed.showGallerySection);
    pushBool(SITE_SETTING_KEYS.enableStudentRegistration, parsed.enableStudentRegistration);
    pushBool(SITE_SETTING_KEYS.enableAgentRegistration, parsed.enableAgentRegistration);
    pushBool(SITE_SETTING_KEYS.showWhatsappWidget, parsed.showWhatsappWidget);
    pushStr(SITE_SETTING_KEYS.receiptOfficeNote, parsed.receiptOfficeNote);
    pushStr(SITE_SETTING_KEYS.receiptVisitTimings, parsed.receiptVisitTimings);
    pushStr(SITE_SETTING_KEYS.footerCopyrightText, parsed.footerCopyrightText);

    pushStr(SITE_SETTING_KEYS.seoTitle, parsed.seoTitle);
    pushStr(SITE_SETTING_KEYS.seoDescription, parsed.seoDescription);

    if (upserts.length === 0) {
      return NextResponse.json({ error: "No settings fields provided." }, { status: 400 });
    }

    upserts.push({
      key: SITE_SETTING_KEYS.updatedBy,
      value: ctx.fullName || ctx.email || "Super Admin",
    });

    await db.$transaction(
      upserts.map((u) =>
        db.siteSetting.upsert({
          where: { key: u.key },
          create: { key: u.key, value: u.value, driver: "text" },
          update: { value: u.value },
        })
      )
    );

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "SETTINGS",
      action: "UPDATE_SITE_SETTINGS",
      entityType: "SiteSetting",
      entityId: parsed.section || "site_settings",
      newValue: {
        section: parsed.section || "general",
        updatedKeys: upserts.map((u) => u.key),
      },
      ipAddress: await getRequestIp(),
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/our-faculty");
    revalidatePath("/login");
    revalidatePath("/settings");

    const updated = await getSiteSettings();
    return NextResponse.json({
      success: true,
      settings: updated,
      message: "Website & Branding settings saved and published live!",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  return saveSiteSettings(req);
}

export async function PATCH(req: NextRequest) {
  return saveSiteSettings(req);
}
