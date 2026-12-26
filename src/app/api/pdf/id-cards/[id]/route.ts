import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateIdCardsPdf } from "@/lib/pdf/id-card";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("idcards:read");
    const { id } = await context.params;
    const card = await db.idCard.findUnique({
      where: { id },
      include: {
        college: { select: { name: true, code: true } },
        student: { select: { id: true, fullName: true, enrollmentNo: true, phone: true, course: { select: { name: true } } } },
        staff: { select: { id: true, fullName: true, employeeCode: true, phone: true, designation: true, department: true } },
      },
    });
    if (!card) return NextResponse.json({ error: "ID card not found" }, { status: 404 });
    assertCollegeAccess(ctx, card.collegeId);
    if (ctx.role === "STUDENT" && card.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const pdf = await generateIdCardsPdf([
      {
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
      },
    ]);

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${card.cardNo}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
