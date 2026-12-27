import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const condoneSchema = z.object({
  studentId: z.string().min(1),
  reason: z.string().trim().min(5, "Condonation reason is required (min 5 characters)").max(400),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can grant eligibility condonation." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const parsed = condoneSchema.parse(await req.json());
    const existing = await db.admitCard.findUnique({
      where: { examId_studentId: { examId: id, studentId: parsed.studentId } },
      include: { student: { select: { fullName: true, enrollmentNo: true } } },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Run Check Eligibility first before granting condonation." },
        { status: 404 }
      );
    }

    let hallTicketNo = existing.hallTicketNo;
    if (!hallTicketNo) {
      const year = new Date().getFullYear();
      const htRegex = new RegExp(`^HT-${year}-(\\d+)$`);
      const allNos = await db.admitCard.findMany({
        where: { hallTicketNo: { not: null } },
        select: { hallTicketNo: true },
      });
      let maxSeq = 0;
      for (const row of allNos) {
        const m = row.hallTicketNo?.match(htRegex);
        if (m) {
          const n = parseInt(m[1], 10);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      }
      hallTicketNo = `HT-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
    }

    const updated = await db.admitCard.update({
      where: { id: existing.id },
      data: {
        eligibilityStatus: "CONDONED_BY_SUPER_ADMIN",
        condonationReason: parsed.reason,
        approvedById: ctx.userId,
        hallTicketNo,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "EXAMS",
      action: "GRANT_HALL_TICKET_CONDONATION",
      entityType: "AdmitCard",
      entityId: existing.id,
      newValue: {
        student: existing.student.fullName,
        enrollmentNo: existing.student.enrollmentNo,
        reason: parsed.reason,
        hallTicketNo,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: updated,
      message: `Condonation granted & Hall Ticket ${hallTicketNo} issued!`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
