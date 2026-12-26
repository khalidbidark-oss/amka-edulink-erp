import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { generateIdCardsPdf } from "@/lib/pdf/id-card";
import type { IdCardHolderType } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:manage");
    const holderType = req.nextUrl.searchParams.get("holderType") as IdCardHolderType | null;
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const cards = await db.idCard.findMany({
      where: {
        ...baseWhere,
        ...(holderType ? { holderType } : {}),
      },
      orderBy: { issuedAt: "desc" },
      take: 80,
      include: {
        college: { select: { name: true, code: true } },
        student: { select: { fullName: true, enrollmentNo: true, phone: true, course: { select: { name: true } } } },
        staff: { select: { fullName: true, employeeCode: true, phone: true, designation: true, department: true } },
      },
    });

    if (cards.length === 0) {
      return NextResponse.json({ error: "No ID cards found to print." }, { status: 404 });
    }

    const pdf = await generateIdCardsPdf(
      cards.map((card) => ({
        cardNo: card.cardNo,
        qrToken: card.qrToken,
        holderType: card.holderType,
        fullName: card.student?.fullName ?? card.staff?.fullName ?? "Holder",
        identifier: card.student?.enrollmentNo ?? card.staff?.employeeCode ?? "",
        subtitle:
          card.student?.course.name ??
          `${card.staff?.designation ?? ""} · ${card.staff?.department ?? ""}`,
        phone: card.student?.phone ?? card.staff?.phone ?? "",
        validUntil: card.validUntil,
        collegeName: card.college.name,
        collegeCode: card.college.code,
      }))
    );

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="amka-edulink-id-cards-bulk.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
