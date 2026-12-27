import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeAttendancePercentage } from "@/lib/validators/phase4";

export const dynamic = "force-dynamic";

/**
 * POST /api/exams/[id]/admit-cards
 * Checks live Attendance % (Theory & Practical) and optional Fee Dues for every active
 * student in the Exam Cycle's College + Course + Session + Year, flags holds, and
 * generates unique sequential Hall Ticket numbers (e.g. HT-2026-0001).
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:manage");
    const { id } = await context.params;
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    const students = await db.student.findMany({
      where: {
        collegeId: exam.collegeId,
        courseId: exam.courseId,
        sessionId: exam.sessionId,
        currentYear: exam.academicYear,
        status: "ACTIVE",
      },
      orderBy: { enrollmentNo: "asc" },
      select: { id: true, fullName: true, enrollmentNo: true },
    });

    if (students.length === 0) {
      return NextResponse.json(
        { error: "No active enrolled students found for this College, Course, Session & Year." },
        { status: 400 }
      );
    }

    const stuIds = students.map((s) => s.id);
    const [attRecords, feeAssignments, existingCards, allTicketNos] = await Promise.all([
      db.attendanceRecord.findMany({
        where: { studentId: { in: stuIds } },
        select: {
          studentId: true,
          status: true,
          session: { select: { subject: { select: { subjectType: true } } } },
        },
      }),
      db.studentFeeAssignment.findMany({
        where: { studentId: { in: stuIds } },
        include: {
          installments: {
            select: {
              amountDue: true,
              lateFine: true,
              amountPaid: true,
            },
          },
        },
      }),
      db.admitCard.findMany({ where: { examId: exam.id } }),
      db.admitCard.findMany({ where: { hallTicketNo: { not: null } }, select: { hallTicketNo: true } }),
    ]);

    const year = new Date().getFullYear();
    const htRegex = new RegExp(`^HT-${year}-(\\d+)$`);
    let maxSeq = 0;
    for (const row of allTicketNos) {
      const m = row.hallTicketNo?.match(htRegex);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }

    const existingMap = new Map(existingCards.map((c) => [c.studentId, c]));
    const minTheory = Number(exam.minAttendanceTheoryPct);
    const minPrac = Number(exam.minAttendancePracticalPct);

    let eligibleCount = 0;
    let shortageCount = 0;
    let feeHoldCount = 0;

    for (let i = 0; i < students.length; i++) {
      const stu = students[i];
      const stuAtt = attRecords.filter((r) => r.studentId === stu.id);
      const theoryStatuses = stuAtt
        .filter((r) => !r.session.subject || r.session.subject.subjectType !== "PRACTICAL")
        .map((r) => r.status);
      const pracStatuses = stuAtt
        .filter((r) => r.session.subject && ["PRACTICAL", "CLINICAL", "BOTH"].includes(r.session.subject.subjectType))
        .map((r) => r.status);

      const theoryPct = computeAttendancePercentage(theoryStatuses).percent;
      const pracPct = pracStatuses.length > 0 ? computeAttendancePercentage(pracStatuses).percent : theoryPct;

      const stuFees = feeAssignments.filter((f) => f.studentId === stu.id);
      const feePending = Math.max(
        0,
        Math.round(
          stuFees.reduce(
            (sum, fa) =>
              sum +
              fa.installments.reduce(
                (s, inst) =>
                  s + Number(inst.amountDue) + Number(inst.lateFine) - Number(inst.amountPaid),
                0
              ),
            0
          ) * 100
        ) / 100
      );

      const prev = existingMap.get(stu.id);
      let eligibility: "ELIGIBLE" | "ATTENDANCE_SHORTAGE" | "FEE_HOLD" | "CONDONED_BY_SUPER_ADMIN" = "ELIGIBLE";
      if (prev?.eligibilityStatus === "CONDONED_BY_SUPER_ADMIN") {
        eligibility = "CONDONED_BY_SUPER_ADMIN";
      } else if (theoryPct < minTheory || (pracStatuses.length > 0 && pracPct < minPrac)) {
        eligibility = "ATTENDANCE_SHORTAGE";
        shortageCount++;
      } else if (exam.requireFeeClearance && feePending > 0) {
        eligibility = "FEE_HOLD";
        feeHoldCount++;
      } else {
        eligibleCount++;
      }

      const seatNo = prev?.seatNo || `SEAT-${String(i + 1).padStart(3, "0")}`;
      let hallTicketNo = prev?.hallTicketNo ?? null;
      if (!hallTicketNo && (eligibility === "ELIGIBLE" || eligibility === "CONDONED_BY_SUPER_ADMIN")) {
        maxSeq++;
        hallTicketNo = `HT-${year}-${String(maxSeq).padStart(4, "0")}`;
      }

      await db.admitCard.upsert({
        where: { examId_studentId: { examId: exam.id, studentId: stu.id } },
        create: {
          collegeId: exam.collegeId,
          examId: exam.id,
          studentId: stu.id,
          seatNo,
          hallTicketNo,
          theoryAttendancePct: theoryPct,
          practicalAttendancePct: pracPct,
          feePendingAmount: feePending,
          eligibilityStatus: eligibility,
        },
        update: {
          hallTicketNo: hallTicketNo ?? prev?.hallTicketNo ?? null,
          theoryAttendancePct: theoryPct,
          practicalAttendancePct: pracPct,
          feePendingAmount: feePending,
          eligibilityStatus: eligibility,
        },
      });
    }

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "CHECK_ELIGIBILITY_AND_GENERATE_HALL_TICKETS",
      entityType: "Exam",
      entityId: exam.id,
      newValue: { total: students.length, eligibleCount, shortageCount, feeHoldCount },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        total: students.length,
        eligibleCount,
        shortageCount,
        feeHoldCount,
        message: `Checked ${students.length} students: ${eligibleCount} Eligible, ${shortageCount} Attendance Shortage, ${feeHoldCount} Fee Hold.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
