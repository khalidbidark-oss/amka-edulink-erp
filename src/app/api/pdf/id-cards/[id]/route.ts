import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getOfficialPdfBranding } from "@/lib/pdf/officialHeader";
import { ensureIdCardFieldConfigSchema } from "@/lib/id-card-fields";
import {
  dataUriToBuffer,
  generateCr80PvcCardPdf,
  generateIdCardsPdf,
  loadImageBufferForPdf,
} from "@/lib/pdf/id-card";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("idcards:read");
    await ensureIdCardFieldConfigSchema();
    const { id } = await context.params;
    const format = (req.nextUrl.searchParams.get("format") || "cr80").toLowerCase();

    const card = await db.idCard.findUnique({
      where: { id },
      include: {
        college: true,
        student: {
          include: {
            course: { select: { name: true } },
            session: { select: { label: true } },
            campus: { select: { name: true } },
            section: { select: { name: true } },
            hostelAllocations: { where: { isActive: true }, take: 1, select: { id: true } },
            transportAllocations: { where: { isActive: true }, take: 1, select: { id: true } },
          },
        },
        staff: true,
      },
    });
    if (!card) return NextResponse.json({ error: "ID card not found" }, { status: 404 });
    assertCollegeAccess(ctx, card.collegeId);
    if (ctx.role === "STUDENT" && card.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const [logoSetting, tplCollege, tplGlobal, branding] = await Promise.all([
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
      db.idCardTemplate.findFirst({ where: { collegeId: card.collegeId, cardFor: card.holderType } }),
      db.idCardTemplate.findFirst({ where: { collegeId: null, cardFor: card.holderType } }),
      getOfficialPdfBranding(card.collegeId).catch(() => null),
    ]);
    const tpl = tplCollege ?? tplGlobal;

    const customCollegeLogo = branding?.logoLightUrl
      ? await loadImageBufferForPdf("url", branding.logoLightUrl)
      : null;

    const [fallbackLogoBuffer, photoBuffer] = await Promise.all([
      loadCustomLogoBufferForPdf(
        logoSetting
          ? {
              driver: logoSetting.driver || "blob",
              storageKey: logoSetting.value,
              mimeType: logoSetting.mimeType || "image/png",
            }
          : null
      ),
      loadImageBufferForPdf(
        card.student?.photoDriver ?? card.staff?.photoDriver,
        card.student?.photoKey ?? card.staff?.photoKey
      ),
    ]);
    const logoBuffer = customCollegeLogo ?? fallbackLogoBuffer;

    const hostelBusTag = card.student
      ? [
          card.student.hostelAllocations.length > 0 ? "HOSTELLER" : "",
          card.student.transportAllocations.length > 0 ? "BUS PASS" : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "";

    const origin = req.nextUrl.origin;
    const printItem = {
      cardNo: card.cardNo,
      qrToken: card.qrToken,
      verifyUrl: `${origin}/verify/id/${card.qrToken}`,
      holderType: card.holderType,
      fullName: card.student?.fullName ?? card.staff?.fullName ?? "Holder",
      identifier: card.student?.enrollmentNo ?? card.staff?.employeeCode ?? "",
      subtitle: card.student
        ? `${card.student.course.name} (Year ${card.student.currentYear})`
        : `${card.staff?.designation ?? ""} · ${card.staff?.department ?? ""}`,
      phone: card.student?.phone ?? card.staff?.phone ?? "",
      dob: card.student?.dob ?? null,
      fatherName: card.student?.guardianName ?? null,
      bloodGroup: card.student?.bloodGroup ?? card.staff?.bloodGroup ?? null,
      academicSession: card.student?.session?.label ?? null,
      campusSection: card.student
        ? [card.student.campus?.name, card.student.section?.name].filter(Boolean).join(" / ") || null
        : null,
      studentAddress: card.student
        ? [card.student.address, card.student.city, card.student.state].filter(Boolean).join(", ") || null
        : null,
      emergencyPhone: branding?.phone || card.college.contactPhone,
      hostelBusTag,
      validUntil: card.validUntil,
      validityLabel: tpl?.validityLabel ?? null,
      collegeName: branding?.brandName || card.college.name,
      collegeCode: card.college.code,
      collegeAddress: branding?.officeAddress || card.college.address,
      collegePhone: branding?.phone || card.college.contactPhone,
      orientation: tpl?.orientation ?? "LANDSCAPE",
      accentColor: tpl?.accentColor ?? (card.holderType === "STUDENT" ? "#1e3a8a" : "#0f172a"),
      showBloodGroup: tpl?.showBloodGroup ?? true,
      showEmergencyPhone: tpl?.showEmergencyPhone ?? true,
      showHostelBusBadge: tpl?.showHostelBusBadge ?? true,
      backSideInstructions: tpl?.backSideInstructions ?? null,
      fieldConfigJson: tpl?.fieldConfigJson ?? null,
      designConfigJson: tpl?.designConfigJson ?? null,
      photoBuffer,
      logoBuffer,
      signatureBuffer: dataUriToBuffer(tpl?.principalSignatureData),
    };

    const pdf = format === "a4"
      ? await generateIdCardsPdf([printItem], 8)
      : await generateCr80PvcCardPdf(printItem);

    // Track print count safely
    await db.idCard.update({
      where: { id: card.id },
      data: { printedCount: { increment: 1 }, lastPrintedAt: new Date() },
    }).catch(() => {});

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${card.cardNo}_${format.toUpperCase()}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
