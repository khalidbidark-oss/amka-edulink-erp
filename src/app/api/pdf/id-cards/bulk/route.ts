import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { ensureIdCardFieldConfigSchema } from "@/lib/id-card-fields";
import {
  dataUriToBuffer,
  generateIdCardsPdf,
  loadImageBufferForPdf,
} from "@/lib/pdf/id-card";
import type { IdCardHolderType } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:manage");
    await ensureIdCardFieldConfigSchema();
    const sp = req.nextUrl.searchParams;
    const holderType = sp.get("holderType") as IdCardHolderType | null;
    const idsParam = sp.get("ids")?.trim() || "";
    const ids = idsParam ? idsParam.split(",").map((x) => x.trim()).filter(Boolean) : [];
    const layout: 8 | 10 = sp.get("layout") === "10" ? 10 : 8;
    const baseWhere = buildCollegeWhere(ctx, sp.get("collegeId"));

    const cards = await db.idCard.findMany({
      where: {
        ...baseWhere,
        status: "ACTIVE",
        ...(ids.length > 0 ? { id: { in: ids } } : {}),
        ...(holderType ? { holderType } : {}),
      },
      orderBy: { issuedAt: "desc" },
      take: 80,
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

    if (cards.length === 0) {
      return NextResponse.json({ error: "No active ID cards found to print." }, { status: 404 });
    }

    const [logoSetting, allTemplates] = await Promise.all([
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
      db.idCardTemplate.findMany(),
    ]);
    const logoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting
        ? {
            driver: logoSetting.driver || "blob",
            storageKey: logoSetting.value,
            mimeType: logoSetting.mimeType || "image/png",
          }
        : null
    );

    const origin = req.nextUrl.origin;
    const items = await Promise.all(
      cards.map(async (card) => {
        const tpl =
          allTemplates.find((t) => t.collegeId === card.collegeId && t.cardFor === card.holderType) ??
          allTemplates.find((t) => t.collegeId === null && t.cardFor === card.holderType);
        const photoBuffer = await loadImageBufferForPdf(
          card.student?.photoDriver ?? card.staff?.photoDriver,
          card.student?.photoKey ?? card.staff?.photoKey
        );
        const hostelBusTag = card.student
          ? [
              card.student.hostelAllocations.length > 0 ? "HOSTELLER" : "",
              card.student.transportAllocations.length > 0 ? "BUS PASS" : "",
            ]
              .filter(Boolean)
              .join(" · ")
          : "";
        return {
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
          emergencyPhone: card.college.contactPhone,
          hostelBusTag,
          validUntil: card.validUntil,
          validityLabel: tpl?.validityLabel ?? null,
          collegeName: card.college.name,
          collegeCode: card.college.code,
          collegeAddress: card.college.address,
          collegePhone: card.college.contactPhone,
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
      })
    );

    const pdf = await generateIdCardsPdf(items, layout);

    await db.idCard.updateMany({
      where: { id: { in: cards.map((c) => c.id) } },
      data: { printedCount: { increment: 1 }, lastPrintedAt: new Date() },
    }).catch(() => {});

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="AMKA_ID_Cards_Bulk_A4_${layout}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
