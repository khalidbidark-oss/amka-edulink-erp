import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { createFlexibleLinkedFee } from "@/lib/hostel-transport-helpers";

export const dynamic = "force-dynamic";

const patchCardSchema = z.object({
  action: z.enum(["REVOKE", "LOST", "REISSUE"]),
  reason: z.string().trim().max(300).optional().or(z.literal("")),
  issueType: z.enum(["REISSUE_LOST", "REISSUE_DAMAGED", "RENEWAL"]).optional(),
  validUntil: z.string().optional(),
  duplicateCardFee: z.coerce.number().min(0).default(0),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("idcards:manage");
    const { id } = await context.params;
    const existing = await db.idCard.findUnique({
      where: { id },
      include: { student: true, staff: true },
    });
    if (!existing) return NextResponse.json({ error: "ID Card not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchCardSchema.parse(await req.json());

    if (parsed.action === "REVOKE" || parsed.action === "LOST") {
      const updated = await db.idCard.update({
        where: { id },
        data: {
          status: parsed.action === "LOST" ? "LOST" : "REVOKED",
          revokedReason: parsed.reason || `Marked ${parsed.action}`,
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: existing.collegeId,
        module: "ID_CARDS",
        action: parsed.action === "LOST" ? "MARK_CARD_LOST" : "REVOKE_ID_CARD",
        entityType: "IdCard",
        entityId: id,
        oldValue: { status: existing.status, cardNo: existing.cardNo },
        newValue: { status: updated.status, reason: updated.revokedReason },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ data: updated, message: `Card ${existing.cardNo} marked ${updated.status}. Old QR code invalidated.` });
    }

    // REISSUE new card with fresh unguessable token
    const year = new Date().getFullYear();
    const regex = new RegExp(`^AMKA-ID-${year}-(\\d+)$`);
    const existingNos = await db.idCard.findMany({
      where: { cardNo: { startsWith: `AMKA-ID-${year}-` } },
      select: { cardNo: true },
    });
    let maxSeq = 0;
    for (const r of existingNos) {
      const m = r.cardNo.match(regex);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    const newCardNo = `AMKA-ID-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
    const newToken = crypto.randomBytes(16).toString("hex");
    const nextValidUntil = parsed.validUntil
      ? new Date(`${parsed.validUntil.slice(0, 10)}T00:00:00.000Z`)
      : existing.validUntil;

    const newCard = await db.$transaction(async (tx) => {
      await tx.idCard.update({
        where: { id: existing.id },
        data: {
          status: parsed.issueType === "REISSUE_LOST" ? "LOST" : "REVOKED",
          revokedReason: parsed.reason || `Reissued as ${newCardNo}`,
        },
      });
      if (existing.studentId && parsed.duplicateCardFee > 0) {
        await createFlexibleLinkedFee(tx, {
          collegeId: existing.collegeId,
          studentId: existing.studentId,
          title: `Duplicate ID Card Fee (${newCardNo})`,
          amount: parsed.duplicateCardFee,
          dueDate: new Date(),
          label: "Duplicate ID Card Fee",
        });
      }
      return tx.idCard.create({
        data: {
          collegeId: existing.collegeId,
          holderType: existing.holderType,
          studentId: existing.studentId,
          staffId: existing.staffId,
          cardNo: newCardNo,
          qrToken: newToken,
          issueType: parsed.issueType ?? "REISSUE_DAMAGED",
          validFrom: new Date(),
          validUntil: nextValidUntil,
          status: "ACTIVE",
          issuedById: ctx.userId,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ID_CARDS",
      action: "REISSUE_ID_CARD",
      entityType: "IdCard",
      entityId: newCard.id,
      oldValue: { oldCardNo: existing.cardNo },
      newValue: { newCardNo, fee: parsed.duplicateCardFee, reason: parsed.reason },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: newCard,
      message: `Reissued ${newCardNo}! Previous QR invalidated.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("idcards:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete ID card records." }, { status: 403 });
    }
    const { id } = await context.params;
    const existing = await db.idCard.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "ID Card not found." }, { status: 404 });

    await db.idCard.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ID_CARDS",
      action: "DELETE_ID_CARD",
      entityType: "IdCard",
      entityId: id,
      oldValue: { cardNo: existing.cardNo },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
