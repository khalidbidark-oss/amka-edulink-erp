import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { maskAadhaar } from "@/lib/crypto";
import { detectProgramCategory } from "@/lib/registration-level";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { generateRegistrationReceiptPdf } from "@/lib/pdf/registration-receipt";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.COLLEGE_ADMIN,
  UserRole.ADMISSION_STAFF,
];

/**
 * GET /api/approvals/students/[id]/receipt
 * Authenticated ERP endpoint allowing SUPER_ADMIN / authorized admission staff
 * to download any student's course-smart Registration Confirmation Receipt PDF.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && !ALLOWED_ROLES.includes(ctx.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const [lead, logoSetting] = await Promise.all([
      db.lead.findUnique({
        where: { id },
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
    ]);

    if (!lead) {
      return NextResponse.json({ error: "Registration record not found." }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, lead.collegeId);
    }

    const effectiveRef =
      lead.referenceNo ||
      `AMKA-${lead.createdAt.getFullYear()}-${lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;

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

    const pdfBuf = await generateRegistrationReceiptPdf({
      referenceId: effectiveRef,
      submittedAt: lead.createdAt,
      programCategory,
      statusLabel,
      officeAddress: officeAddress || "AMKA EduLink Head Office",
      officePhone: lead.college?.contactPhone ?? "",
      officeEmail: lead.college?.contactEmail ?? "",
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
