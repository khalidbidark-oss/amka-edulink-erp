import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { verifyRegistrationReceiptToken } from "@/lib/registration-receipt-token";
import { detectProgramCategory } from "@/lib/registration-level";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { generateRegistrationReceiptPdf } from "@/lib/pdf/registration-receipt";
import { getSiteSettings } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/registration-receipt?ref=AMKA-2026-XXXXXX&token=<hmac>
 * Public, HMAC-signed download route so students can download ONLY their own
 * Provisional Registration Confirmation Receipt PDF immediately after submitting.
 */
export async function GET(req: NextRequest) {
  try {
    const ref = (req.nextUrl.searchParams.get("ref") ?? "").trim().toUpperCase();
    const token = (req.nextUrl.searchParams.get("token") ?? "").trim();

    if (!ref || !token) {
      return NextResponse.json(
        { error: "Missing registration reference ID or download token." },
        { status: 400 }
      );
    }

    const [lead, logoSetting, siteSettings] = await Promise.all([
      db.lead.findFirst({
        where: {
          OR: [
            { referenceNo: ref },
            { id: { endsWith: ref.split("-").pop() ?? "__none__", mode: "insensitive" } },
          ],
        },
        include: {
          college: {
            select: {
              name: true,
              address: true,
              city: true,
              state: true,
              contactPhone: true,
              contactEmail: true,
            },
          },
          course: { select: { name: true, level: true } },
        },
      }),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }),
      getSiteSettings(),
    ]);

    if (!lead) {
      return NextResponse.json({ error: "Registration receipt not found." }, { status: 404 });
    }

    const effectiveRef =
      lead.referenceNo ||
      `AMKA-${lead.createdAt.getFullYear()}-${lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;

    if (!verifyRegistrationReceiptToken(lead.id, effectiveRef, token)) {
      return NextResponse.json(
        { error: "Forbidden: invalid or expired receipt download token." },
        { status: 403 }
      );
    }

    const customLogoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting
        ? {
            driver: logoSetting.driver || "blob",
            storageKey: logoSetting.value,
            mimeType: logoSetting.mimeType || "image/png",
          }
        : null
    );

    const courseName = lead.course?.name ?? "Selected Course";
    const programCategory = detectProgramCategory(courseName, lead.course?.level);
    const officeAddress = [
      lead.college?.address?.trim(),
      lead.college?.city?.trim(),
      lead.college?.state?.trim(),
    ]
      .filter(Boolean)
      .join(", ");

    const statusLabel =
      lead.approvalStatus === "APPROVED"
        ? "APPROVED & ADMITTED  —  ORIGINAL VERIFICATION COMPLETED"
        : lead.approvalStatus === "REJECTED"
          ? "REGISTRATION CLOSED / NOT APPROVED"
          : "PROVISIONAL REGISTRATION  —  PENDING DOCUMENT VERIFICATION";

    const settingsOfficeAddress = [
      siteSettings.officeAddress?.trim(),
      siteSettings.cityState?.trim(),
    ]
      .filter(Boolean)
      .join(", ");

    const pdfBuf = await generateRegistrationReceiptPdf({
      referenceId: effectiveRef,
      submittedAt: lead.createdAt,
      programCategory,
      statusLabel,
      officeAddress: settingsOfficeAddress || officeAddress || `${siteSettings.brandName} Head Office`,
      officePhone: siteSettings.primaryPhone || siteSettings.whatsappNumber || lead.college?.contactPhone || "",
      officeEmail: siteSettings.officialEmail || lead.college?.contactEmail || "",
      receiptOfficeNote: siteSettings.receiptOfficeNote,
      receiptVisitTimings: siteSettings.receiptVisitTimings,
      brandName: siteSettings.brandName,
      studentName: lead.fullName,
      fatherName: lead.fatherName,
      motherName: lead.motherName,
      dob: lead.dob,
      phone: lead.phone,
      email: lead.email,
      aadhaarMasked: maskAadhaar(lead.aadhaarLast4),
      address: lead.aadhaarAddress,
      courseName,
      tenthPercent: lead.tenthPercent !== null ? Number(lead.tenthPercent) : null,
      englishMarks: lead.englishMarks !== null ? Number(lead.englishMarks) : null,
      physicsMarks: lead.physicsMarks !== null ? Number(lead.physicsMarks) : null,
      chemistryMarks: lead.chemistryMarks !== null ? Number(lead.chemistryMarks) : null,
      biologyMarks: lead.biologyMarks !== null ? Number(lead.biologyMarks) : null,
      twelfthPercent: lead.twelfthPercent !== null ? Number(lead.twelfthPercent) : null,
      eligibilityStatus: lead.eligibilityStatus,
      neetRank: lead.neetRank,
      customLogoBuffer,
    });

    const safeFile = effectiveRef.replace(/[^A-Za-z0-9_-]/g, "_");
    return new NextResponse(new Uint8Array(pdfBuf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFile}_Registration_Receipt.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
