import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma, PromotionAction, StudentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, buildCollegeWhere } from "@/lib/tenant";
import {
  assignYearFeesToStudentInTx,
  findYearFeeStructure,
  formatYearLabel,
  getDefaultCourseYears,
} from "@/lib/year-fees";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

const executePromotionSchema = z.object({
  collegeId: z.string().trim().min(1),
  courseId: z.string().trim().min(1),
  fromSessionId: z.string().trim().min(1),
  fromYear: z.coerce.number().int().min(1).max(6),
  targetSessionId: z.string().trim().optional().nullable(),
  targetYear: z.coerce.number().int().min(1).max(6).optional().nullable(),
  autoAssignNextYearFees: z.boolean().optional().default(true),
  carryForwardPendingDues: z.boolean().optional().default(true),
  allowPromoteWithPendingFees: z.boolean().optional().default(true),
  remarks: z.string().trim().max(300).optional().or(z.literal("")),
  students: z
    .array(
      z.object({
        studentId: z.string().trim().min(1),
        action: z.enum([
          "PROMOTED",
          "PROMOTED_WITH_BACKLOGS",
          "DETAINED",
          "GRADUATED",
          "SKIP",
        ]),
        remarks: z.string().trim().max(240).optional().or(z.literal("")),
      })
    )
    .min(1, "Select at least one student."),
});

/**
 * GET /api/students/promote?collegeId=&courseId=&sessionId=&currentYear=&targetSessionId=&targetYear=
 * Loads active batch students with live fee pending status + target year itemized fee preview.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("students:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin or College Admin can access Student Promotion." },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const collegeId = sp.get("collegeId")?.trim() || (!isSuperAdmin ? ctx.collegeId : null);
    const courseId = sp.get("courseId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const currentYear = Number(sp.get("currentYear") || 1);
    const targetSessionId = sp.get("targetSessionId")?.trim() || null;

    if (!collegeId || !courseId || !sessionId) {
      return NextResponse.json({
        data: [],
        courseYears: 4,
        isFinalYear: false,
        suggestedTargetYear: 2,
        targetFeePreview: null,
      });
    }

    if (!isSuperAdmin) assertCollegeAccess(ctx, collegeId);

    const course = await db.course.findFirst({
      where: { id: courseId, collegeId },
      select: { id: true, name: true, code: true, durationMonths: true },
    });
    if (!course) {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }

    const courseYears = getDefaultCourseYears(course.durationMonths);
    const isFinalYear = currentYear >= courseYears;
    const targetYearParam = sp.get("targetYear");
    const suggestedTargetYear = isFinalYear
      ? null
      : Math.min(courseYears, targetYearParam ? Number(targetYearParam) : currentYear + 1);

    const [students, targetFeePreview] = await Promise.all([
      db.student.findMany({
        where: {
          ...buildCollegeWhere(ctx, collegeId),
          courseId,
          sessionId,
          currentYear,
          status: { in: [StudentStatus.ACTIVE, StudentStatus.ON_HOLD] },
        },
        orderBy: [{ fullName: "asc" }],
        select: {
          id: true,
          enrollmentNo: true,
          fullName: true,
          phone: true,
          status: true,
          currentYear: true,
          isKarnatakaStudent: true,
          sessionId: true,
          session: { select: { id: true, label: true } },
          admissionSession: { select: { id: true, label: true } },
          studentFeeAssignments: {
            select: {
              yearNumber: true,
              title: true,
              installments: {
                select: { amountDue: true, lateFine: true, amountPaid: true },
              },
            },
          },
          promotions: {
            where: { rolledBackAt: null },
            orderBy: { promotedAt: "desc" },
            take: 1,
            select: { id: true, fromYear: true, toYear: true, action: true, promotedAt: true },
          },
        },
      }),
      suggestedTargetYear
        ? findYearFeeStructure(db, {
            collegeId,
            courseId,
            sessionId: targetSessionId || sessionId,
            yearNumber: suggestedTargetYear,
          })
        : Promise.resolve(null),
    ]);

    const data = students.map((s) => {
      let totalBilled = 0;
      let totalPaid = 0;
      let currentYearPending = 0;
      let totalPending = 0;
      for (const a of s.studentFeeAssignments) {
        const billed = a.installments.reduce(
          (sum, i) => sum + Number(i.amountDue) + Number(i.lateFine),
          0
        );
        const paid = a.installments.reduce((sum, i) => sum + Number(i.amountPaid), 0);
        const pending = Math.max(0, billed - paid);
        totalBilled += billed;
        totalPaid += paid;
        totalPending += pending;
        if (!a.yearNumber || a.yearNumber === currentYear) {
          currentYearPending += pending;
        }
      }
      return {
        id: s.id,
        enrollmentNo: s.enrollmentNo,
        fullName: s.fullName,
        phone: s.phone,
        status: s.status,
        currentYear: s.currentYear,
        currentYearLabel: formatYearLabel(s.currentYear),
        isKarnatakaStudent: s.isKarnatakaStudent,
        sessionLabel: s.session.label,
        admissionSessionLabel: s.admissionSession?.label ?? s.session.label,
        totalBilled: Math.round(totalBilled * 100) / 100,
        totalPaid: Math.round(totalPaid * 100) / 100,
        currentYearPending: Math.round(currentYearPending * 100) / 100,
        totalPending: Math.round(totalPending * 100) / 100,
        lastPromotion: s.promotions[0] ?? null,
      };
    });

    return NextResponse.json(
      {
        data,
        course,
        courseYears,
        isFinalYear,
        suggestedTargetYear,
        targetFeePreview: targetFeePreview
          ? {
              id: targetFeePreview.id,
              yearNumber: targetFeePreview.yearNumber,
              yearLabel: targetFeePreview.yearLabel,
              sessionLabel: targetFeePreview.session.label,
              totalAmount: Number(targetFeePreview.totalAmount),
              items: targetFeePreview.items.map((i) => ({
                id: i.id,
                headName: i.headName,
                headCode: i.headCode,
                amount: Number(i.amount),
                frequency: i.frequency,
                eligibilityScope: i.eligibilityScope,
              })),
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:confirm");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin or College Admin can execute student promotions." },
        { status: 403 }
      );
    }

    const parsed = executePromotionSchema.parse(await req.json());
    if (!isSuperAdmin) assertCollegeAccess(ctx, parsed.collegeId);

    const activeActions = parsed.students.filter((s) => s.action !== "SKIP");
    if (activeActions.length === 0) {
      return NextResponse.json({ error: "No students selected for promotion." }, { status: 400 });
    }

    const needsTargetSession = activeActions.some((s) => s.action !== "GRADUATED");
    if (needsTargetSession && !parsed.targetSessionId) {
      return NextResponse.json(
        { error: "Please select a Target Academic Session." },
        { status: 400 }
      );
    }

    const batchId = `PRM-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const targetSession = parsed.targetSessionId
        ? await tx.academicSession.findFirst({
            where: {
              id: parsed.targetSessionId,
              OR: [{ collegeId: parsed.collegeId }, { collegeId: null }],
            },
            select: { id: true, label: true },
          })
        : null;

      if (needsTargetSession && !targetSession) {
        return { error: "Target academic session does not apply to this college.", status: 400 as const };
      }

      const course = await tx.course.findFirst({
        where: { id: parsed.courseId, collegeId: parsed.collegeId },
        select: { id: true, name: true, durationMonths: true },
      });
      if (!course) {
        return { error: "Course not found.", status: 404 as const };
      }

      let promotedCount = 0;
      let graduatedCount = 0;
      let detainedCount = 0;
      let skippedPendingCount = 0;
      let totalFeeHeadsAssigned = 0;
      let totalFeeAmountAssigned = 0;

      for (const entry of activeActions) {
        const student = await tx.student.findUnique({
          where: { id: entry.studentId },
          include: {
            studentFeeAssignments: {
              select: {
                installments: {
                  select: { amountDue: true, lateFine: true, amountPaid: true },
                },
              },
            },
          },
        });
        if (!student || student.collegeId !== parsed.collegeId) continue;

        const pendingDues = Math.round(
          student.studentFeeAssignments.reduce((sum, a) => {
            return (
              sum +
              a.installments.reduce(
                (s, i) => s + Math.max(0, Number(i.amountDue) + Number(i.lateFine) - Number(i.amountPaid)),
                0
              )
            );
          }, 0) * 100
        ) / 100;

        if (
          !parsed.allowPromoteWithPendingFees &&
          pendingDues > 0.01 &&
          (entry.action === "PROMOTED" || entry.action === "PROMOTED_WITH_BACKLOGS")
        ) {
          skippedPendingCount += 1;
          continue;
        }

        const isGrad = entry.action === "GRADUATED";
        const isDetain = entry.action === "DETAINED";
        const nextYear = isGrad
          ? null
          : isDetain
            ? student.currentYear
            : Math.min(6, parsed.targetYear ?? student.currentYear + 1);
        const nextSessionId = isGrad ? student.sessionId : targetSession!.id;
        const nextStatus = isGrad ? StudentStatus.GRADUATED : student.status;

        await tx.student.update({
          where: { id: student.id },
          data: {
            admissionSessionId: student.admissionSessionId ?? student.sessionId,
            sessionId: nextSessionId,
            currentYear: isGrad ? student.currentYear : nextYear!,
            currentSemester: isGrad ? "Graduated" : formatYearLabel(nextYear!),
            status: nextStatus,
          },
        });

        let assignedFeeCount = 0;
        let assignedFeeTotal = 0;
        let feesAutoAssigned = false;

        if (!isGrad && parsed.autoAssignNextYearFees && nextYear) {
          const feeRes = await assignYearFeesToStudentInTx(tx, {
            studentId: student.id,
            collegeId: student.collegeId,
            courseId: student.courseId,
            sessionId: nextSessionId,
            yearNumber: nextYear,
            isKarnatakaStudent: student.isKarnatakaStudent,
            promotionBatchId: batchId,
          });
          assignedFeeCount = feeRes.assignedCount;
          assignedFeeTotal = feeRes.totalNetAmount;
          feesAutoAssigned = feeRes.assignedCount > 0;
          totalFeeHeadsAssigned += feeRes.assignedCount;
          totalFeeAmountAssigned =
            Math.round((totalFeeAmountAssigned + feeRes.totalNetAmount) * 100) / 100;
        }

        await tx.studentPromotion.create({
          data: {
            batchId,
            collegeId: student.collegeId,
            courseId: student.courseId,
            studentId: student.id,
            fromYear: student.currentYear,
            toYear: nextYear,
            fromSessionId: student.sessionId,
            toSessionId: isGrad ? null : nextSessionId,
            fromStatus: student.status,
            toStatus: nextStatus,
            action: entry.action as PromotionAction,
            pendingDuesAtPromotion: pendingDues,
            feesAutoAssigned,
            assignedFeeTotal,
            assignedFeeCount,
            remarks: entry.remarks || parsed.remarks || null,
            promotedById: ctx.userId,
            promotedByName: ctx.fullName,
          },
        });

        if (isGrad) graduatedCount += 1;
        else if (isDetain) detainedCount += 1;
        else promotedCount += 1;
      }

      await tx.auditLog.create({
        data: {
          collegeId: parsed.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "STUDENTS",
          action: "BATCH_PROMOTE_STUDENTS",
          entityType: "StudentPromotion",
          entityId: batchId,
          newValue: {
            courseName: course.name,
            fromYear: parsed.fromYear,
            targetYear: parsed.targetYear ?? parsed.fromYear + 1,
            targetSession: targetSession?.label ?? null,
            promotedCount,
            graduatedCount,
            detainedCount,
            skippedPendingCount,
            totalFeeHeadsAssigned,
            totalFeeAmountAssigned,
          } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      return {
        batchId,
        promotedCount,
        graduatedCount,
        detainedCount,
        skippedPendingCount,
        totalFeeHeadsAssigned,
        totalFeeAmountAssigned,
        targetSessionLabel: targetSession?.label ?? null,
        targetYearLabel: parsed.targetYear ? formatYearLabel(parsed.targetYear) : null,
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const parts: string[] = [];
    if (result.promotedCount > 0) {
      parts.push(
        `${result.promotedCount} promoted${result.targetYearLabel ? ` to ${result.targetYearLabel}` : ""}${result.targetSessionLabel ? ` (${result.targetSessionLabel})` : ""}`
      );
    }
    if (result.graduatedCount > 0) parts.push(`${result.graduatedCount} graduated`);
    if (result.detainedCount > 0) parts.push(`${result.detainedCount} detained`);
    if (result.totalFeeHeadsAssigned > 0) {
      parts.push(`${result.totalFeeHeadsAssigned} fee head(s) auto-assigned (₹${result.totalFeeAmountAssigned.toLocaleString("en-IN")})`);
    }
    if (result.skippedPendingCount > 0) {
      parts.push(`${result.skippedPendingCount} skipped due to pending fees`);
    }

    return NextResponse.json({
      success: true,
      data: result,
      message: parts.join(" · ") || "Promotion batch processed.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
