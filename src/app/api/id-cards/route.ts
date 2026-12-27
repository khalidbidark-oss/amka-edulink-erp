import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { createFlexibleLinkedFee } from "@/lib/hostel-transport-helpers";

export const dynamic = "force-dynamic";

const issueSchema = z.object({
  holderType: z.enum(["STUDENT", "STAFF"]),
  holderIds: z.array(z.string().min(1)).min(1, "Select at least one holder"),
  validFrom: z.string().optional().nullable(),
  validUntil: z.string().min(1, "Valid until date is required"),
  issueType: z.enum(["NEW", "REISSUE_LOST", "REISSUE_DAMAGED", "RENEWAL"]).default("NEW"),
  duplicateCardFee: z.coerce.number().min(0).default(0),
});

async function nextCardNumber(year: number): Promise<string> {
  const regex = new RegExp(`^AMKA-ID-${year}-(\\d+)$`);
  const existing = await db.idCard.findMany({
    where: { cardNo: { startsWith: `AMKA-ID-${year}-` } },
    select: { cardNo: true },
  });
  let maxSeq = 0;
  for (const r of existing) {
    const m = r.cardNo.match(regex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `AMKA-ID-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.idCard.findMany({
      where: {
        ...baseWhere,
        ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
      },
      orderBy: { issuedAt: "desc" },
      include: {
        college: { select: { code: true, name: true } },
        student: { select: { fullName: true, enrollmentNo: true, course: { select: { code: true, name: true } } } },
        staff: { select: { fullName: true, employeeCode: true, designation: true, department: true } },
      },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:manage");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const parsed = issueSchema.parse(await req.json());
    const validUntil = new Date(`${parsed.validUntil.slice(0, 10)}T00:00:00.000Z`);
    const validFrom = parsed.validFrom
      ? new Date(`${parsed.validFrom.slice(0, 10)}T00:00:00.000Z`)
      : new Date();
    const year = new Date().getFullYear();

    const created: Array<{ id: string; cardNo: string; qrToken: string }> = [];

    for (const holderId of parsed.holderIds) {
      if (parsed.holderType === "STUDENT") {
        const student = await db.student.findUnique({
          where: { id: holderId },
          include: { college: { select: { id: true, code: true } } },
        });
        if (!student) continue;
        if (!isSuperAdmin && student.collegeId !== ctx.collegeId) continue;

        const cardNo = await nextCardNumber(year);
        const qrToken = crypto.randomBytes(16).toString("hex");

        const card = await db.$transaction(async (tx) => {
          // Revoke previous active cards when reissuing
          if (parsed.issueType !== "NEW") {
            await tx.idCard.updateMany({
              where: { studentId: student.id, status: "ACTIVE" },
              data: {
                status: parsed.issueType === "REISSUE_LOST" ? "LOST" : "REVOKED",
                revokedReason: `Superseded by ${parsed.issueType}`,
              },
            });
          }
          if (parsed.duplicateCardFee > 0) {
            await createFlexibleLinkedFee(tx, {
              collegeId: student.collegeId,
              studentId: student.id,
              title: `Duplicate ID Card Fee (${cardNo})`,
              amount: parsed.duplicateCardFee,
              dueDate: new Date(),
              label: "Duplicate ID Card Fee",
            });
          }
          return tx.idCard.create({
            data: {
              collegeId: student.collegeId,
              holderType: "STUDENT",
              studentId: student.id,
              cardNo,
              qrToken,
              issueType: parsed.issueType,
              validFrom,
              validUntil,
              status: "ACTIVE",
              issuedById: ctx.userId,
            },
            select: { id: true, cardNo: true, qrToken: true },
          });
        });

        created.push(card);
        await writeAuditLog({
          ctx,
          collegeId: student.collegeId,
          module: "ID_CARDS",
          action: parsed.issueType === "NEW" ? "ISSUE_ID_CARD" : "REISSUE_ID_CARD",
          entityType: "IdCard",
          entityId: card.id,
          newValue: { cardNo, student: student.fullName, issueType: parsed.issueType, fee: parsed.duplicateCardFee },
          ipAddress: await getRequestIp(),
        });
      } else {
        const staff = await db.staffProfile.findUnique({
          where: { id: holderId },
          include: { college: { select: { id: true, code: true } } },
        });
        if (!staff) continue;
        if (!isSuperAdmin && staff.collegeId && staff.collegeId !== ctx.collegeId) continue;

        const targetCol =
          staff.college ??
          (await db.college.findFirst({ where: { isActive: true }, select: { id: true, code: true } }));
        if (!targetCol) continue;

        const cardNo = await nextCardNumber(year);
        const qrToken = crypto.randomBytes(16).toString("hex");

        const card = await db.$transaction(async (tx) => {
          if (parsed.issueType !== "NEW") {
            await tx.idCard.updateMany({
              where: { staffId: staff.id, status: "ACTIVE" },
              data: {
                status: parsed.issueType === "REISSUE_LOST" ? "LOST" : "REVOKED",
                revokedReason: `Superseded by ${parsed.issueType}`,
              },
            });
          }
          return tx.idCard.create({
            data: {
              collegeId: targetCol.id,
              holderType: "STAFF",
              staffId: staff.id,
              cardNo,
              qrToken,
              issueType: parsed.issueType,
              validFrom,
              validUntil,
              status: "ACTIVE",
              issuedById: ctx.userId,
            },
            select: { id: true, cardNo: true, qrToken: true },
          });
        });
        created.push(card);
        await writeAuditLog({
          ctx,
          collegeId: targetCol.id,
          module: "ID_CARDS",
          action: "ISSUE_FACULTY_ID_CARD",
          entityType: "IdCard",
          entityId: card.id,
          newValue: { cardNo, staff: staff.fullName, issueType: parsed.issueType },
          ipAddress: await getRequestIp(),
        });
      }
    }

    return NextResponse.json(
      { data: created, count: created.length, message: `Issued ${created.length} Smart QR ID Card(s)!` },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
