import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { idCardIssueSchema } from "@/lib/validators/phase4";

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
        student: { select: { fullName: true, enrollmentNo: true, course: { select: { code: true } } } },
        staff: { select: { fullName: true, employeeCode: true, designation: true } },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:manage");
    const body = await req.json();
    const parsed = idCardIssueSchema.parse(body);
    const validUntil = new Date(parsed.validUntil);

    const created: Array<{ id: string; cardNo: string }> = [];

    for (const holderId of parsed.holderIds) {
      if (parsed.holderType === "STUDENT") {
        const student = await db.student.findUnique({
          where: { id: holderId },
          include: { college: { select: { id: true, code: true } } },
        });
        if (!student) continue;
        if (ctx.role !== "SUPER_ADMIN" && student.collegeId !== ctx.collegeId) continue;

        const count = await db.idCard.count({ where: { collegeId: student.collegeId } });
        const cardNo = `${student.college.code}-ID-S-${String(count + 1).padStart(4, "0")}`;
        const qrToken = crypto.randomBytes(12).toString("hex");
        const card = await db.idCard.create({
          data: {
            collegeId: student.collegeId,
            holderType: "STUDENT",
            studentId: student.id,
            cardNo,
            qrToken,
            validUntil,
          },
          select: { id: true, cardNo: true },
        });
        created.push(card);
      } else {
        const staff = await db.staffProfile.findUnique({
          where: { id: holderId },
          include: { college: { select: { id: true, code: true } } },
        });
        if (!staff) continue;
        if (ctx.role !== "SUPER_ADMIN" && staff.collegeId && staff.collegeId !== ctx.collegeId) continue;

        const targetCol =
          staff.college ??
          (await db.college.findFirst({ where: { isActive: true }, select: { id: true, code: true } }));
        if (!targetCol) continue;

        const count = await db.idCard.count({ where: { collegeId: targetCol.id } });
        const cardNo = `${targetCol.code}-ID-E-${String(count + 1).padStart(4, "0")}`;
        const qrToken = crypto.randomBytes(12).toString("hex");
        const card = await db.idCard.create({
          data: {
            collegeId: targetCol.id,
            holderType: "STAFF",
            staffId: staff.id,
            cardNo,
            qrToken,
            validUntil,
          },
          select: { id: true, cardNo: true },
        });
        created.push(card);
      }
    }

    return NextResponse.json({ data: created, count: created.length }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
