import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import {
  ensureThreeLedgerAgent2026Schema,
  resolveEffectiveCollegeRate,
  resolveEffectiveFixedRate,
} from "@/lib/agent-fixed-rates";
import { assignYearFeesToStudentInTx } from "@/lib/year-fees";
import { transferCentralIntakeAdvanceInTx } from "@/lib/fee-accounting";

export const dynamic = "force-dynamic";

const assignCollegeSchema = z.object({
  collegeId: z.string().trim().min(1, "Please select target Affiliated College"),
  courseId: z.string().trim().min(1, "Please select mapped Course"),
  sessionId: z.string().trim().optional().nullable(),
  campusId: z.string().trim().optional().nullable(),
  sectionId: z.string().trim().optional().nullable(),
  remarks: z.string().trim().max(400).optional().nullable(),
});

/**
 * POST /api/students/[id]/assign-college
 * Super Admin only: Moves a student from AMKA EduLink (Central Intake) or transfers
 * to a target Affiliated College, locks immutable 3-Ledger Fixed Rates, updates
 * Application/Seats, logs AuditLog, and dispatches an In-App Notification.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can assign or transfer student college." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = assignCollegeSchema.parse(body);

    await ensureThreeLedgerAgent2026Schema();
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id },
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, masterCourseId: true } },
          agent: { select: { id: true, userId: true, agentCode: true, agencyName: true } },
        },
      });
      if (!student) {
        return { error: "Student not found.", status: 404 as const };
      }

      const [targetCollege, targetCourse] = await Promise.all([
        tx.college.findUnique({
          where: { id: parsed.collegeId },
          select: { id: true, name: true, code: true, organizationId: true },
        }),
        tx.course.findFirst({
          where: { id: parsed.courseId, collegeId: parsed.collegeId },
          select: { id: true, name: true, code: true, masterCourseId: true },
        }),
      ]);

      if (!targetCollege) {
        return { error: "Target college not found.", status: 404 as const };
      }
      if (!targetCourse) {
        return {
          error: "Selected course does not belong to the target college.",
          status: 400 as const,
        };
      }

      const nextSessionId = parsed.sessionId || student.sessionId;
      const mcId = targetCourse.masterCourseId ?? student.course.masterCourseId;

      let lockedAmkaRateInr = student.lockedAmkaRateInr ? Number(student.lockedAmkaRateInr) : null;
      let lockedCollegeRateInr = student.lockedCollegeRateInr
        ? Number(student.lockedCollegeRateInr)
        : null;

      if (student.agentId && mcId) {
        if (lockedAmkaRateInr === null) {
          const r = await resolveEffectiveFixedRate({
            agentId: student.agentId,
            collegeId: targetCollege.id,
            masterCourseId: mcId,
            academicSessionId: nextSessionId,
          });
          if (r) lockedAmkaRateInr = Number(r.year1FixedRateInr);
        }
        const cr = await resolveEffectiveCollegeRate({
          collegeId: targetCollege.id,
          masterCourseId: mcId,
          academicSessionId: nextSessionId,
        });
        if (cr) lockedCollegeRateInr = Number(cr.agreedCollegeRateInr);
      }

      const updated = await tx.student.update({
        where: { id: student.id },
        data: {
          collegeId: targetCollege.id,
          organizationId: targetCollege.organizationId ?? student.organizationId,
          courseId: targetCourse.id,
          sessionId: nextSessionId,
          campusId: parsed.campusId || null,
          sectionId: parsed.sectionId || null,
          lockedAmkaRateInr: lockedAmkaRateInr ?? undefined,
          lockedCollegeRateInr: lockedCollegeRateInr ?? undefined,
          rateLockedAt:
            lockedAmkaRateInr !== null || lockedCollegeRateInr !== null
              ? student.rateLockedAt ?? new Date()
              : undefined,
          rateLockedBy:
            lockedAmkaRateInr !== null || lockedCollegeRateInr !== null
              ? student.rateLockedBy ?? ctx.userId
              : undefined,
        },
        select: { id: true, fullName: true, enrollmentNo: true },
      });

      if (student.applicationId) {
        await tx.application.update({
          where: { id: student.applicationId },
          data: {
            collegeId: targetCollege.id,
            courseId: targetCourse.id,
            sessionId: nextSessionId,
          },
        });
      }

      if (student.courseId !== targetCourse.id) {
        await Promise.all([
          tx.course.update({
            where: { id: student.courseId },
            data: { filledSeats: { decrement: 1 } },
          }),
          tx.course.update({
            where: { id: targetCourse.id },
            data: { filledSeats: { increment: 1 } },
          }),
        ]);
      }

      const autoFees = await assignYearFeesToStudentInTx(tx, {
        studentId: student.id,
        collegeId: targetCollege.id,
        courseId: targetCourse.id,
        sessionId: nextSessionId,
        yearNumber: student.currentYear || 1,
        isKarnatakaStudent: student.isKarnatakaStudent,
        actorUserId: ctx.userId,
      });

      if (autoFees.totalNetAmount > 0) {
        await transferCentralIntakeAdvanceInTx(tx, {
          studentId: student.id,
          targetCollegeId: targetCollege.id,
          billedReceivable: autoFees.totalNetAmount,
          isCrossBank: student.collegeId !== targetCollege.id,
          transferDate: new Date(),
          actorUserId: ctx.userId,
        });
      }

      await tx.auditLog.create({
        data: {
          collegeId: targetCollege.id,
          organizationId: targetCollege.organizationId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "STUDENTS",
          action: "ASSIGN_OR_TRANSFER_COLLEGE",
          entityType: "Student",
          entityId: student.id,
          oldValue: {
            collegeId: student.collegeId,
            collegeName: student.college.name,
            courseId: student.courseId,
            courseName: student.course.name,
          } as Prisma.InputJsonValue,
          newValue: {
            collegeId: targetCollege.id,
            collegeName: targetCollege.name,
            courseId: targetCourse.id,
            courseName: targetCourse.name,
            lockedAmkaRateInr,
            lockedCollegeRateInr,
            remarks: parsed.remarks || null,
          } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      return {
        studentId: updated.id,
        fullName: updated.fullName,
        enrollmentNo: updated.enrollmentNo,
        targetCollegeName: targetCollege.name,
        targetCourseName: targetCourse.name,
        agentUserId: student.agent?.userId ?? null,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    if (result.agentUserId) {
      await db.inAppNotification
        .create({
          data: {
            collegeId: parsed.collegeId,
            recipientUserId: result.agentUserId,
            category: "ADMISSION",
            title: "Student College Allocated",
            message: `${result.fullName} (${result.enrollmentNo}) has been allocated to ${result.targetCollegeName} (${result.targetCourseName}).`,
            actionUrl: "/agent-portal/students",
            entityType: "Student",
            entityId: result.studentId,
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      data: result,
      message: `${result.fullName} allocated to ${result.targetCollegeName} (${result.targetCourseName}).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
