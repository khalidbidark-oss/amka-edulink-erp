import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { formatYearLabel } from "@/lib/year-fees";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const rollbackSchema = z.object({
  reason: z.string().trim().max(240).optional().or(z.literal("")),
});

/**
 * POST /api/students/promote/[id]/rollback
 * STRICTLY SUPER_ADMIN only — safely reverts a student's mistaken promotion and removes
 * unpaid newly-generated next-year fee rows (never deleting rows that already have payments).
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:confirm");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can undo / rollback promotions." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    let reason = "Rolled back by Super Admin";
    try {
      const parsed = rollbackSchema.parse(await req.json());
      if (parsed.reason) reason = parsed.reason;
    } catch {
      // Allow empty body
    }

    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const promo = await tx.studentPromotion.findUnique({
        where: { id },
        include: {
          student: { select: { id: true, fullName: true, enrollmentNo: true } },
        },
      });
      if (!promo) {
        return { error: "Promotion history record not found.", status: 404 as const };
      }
      if (promo.rolledBackAt) {
        return { error: "This promotion has already been rolled back.", status: 409 as const };
      }

      // Remove ONLY unpaid newly-generated fee rows from this exact promotion batch
      const batchFees = await tx.studentFeeAssignment.findMany({
        where: {
          studentId: promo.studentId,
          promotionBatchId: promo.batchId,
        },
        include: {
          installments: {
            include: {
              allocations: {
                include: { payment: { select: { status: true } } },
              },
            },
          },
        },
      });

      let deletedUnpaidFees = 0;
      let keptPaidFees = 0;
      for (const fee of batchFees) {
        const hasPaid =
          fee.installments.some((i) => Number(i.amountPaid) > 0.009) ||
          fee.installments.some((i) =>
            i.allocations.some((a) => a.payment.status === "CAPTURED")
          );
        if (hasPaid) {
          keptPaidFees += 1;
        } else {
          await tx.studentFeeAssignment.delete({ where: { id: fee.id } });
          deletedUnpaidFees += 1;
        }
      }

      await tx.student.update({
        where: { id: promo.studentId },
        data: {
          currentYear: promo.fromYear,
          currentSemester: formatYearLabel(promo.fromYear),
          sessionId: promo.fromSessionId,
          status: promo.fromStatus,
        },
      });

      await tx.studentPromotion.update({
        where: { id: promo.id },
        data: {
          rolledBackAt: new Date(),
          rolledBackById: ctx.userId,
          rollbackReason: reason,
        },
      });

      await tx.auditLog.create({
        data: {
          collegeId: promo.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "STUDENTS",
          action: "ROLLBACK_PROMOTION",
          entityType: "StudentPromotion",
          entityId: promo.id,
          oldValue: {
            batchId: promo.batchId,
            toYear: promo.toYear,
            toStatus: promo.toStatus,
          } as Prisma.InputJsonValue,
          newValue: {
            revertedToYear: promo.fromYear,
            revertedToStatus: promo.fromStatus,
            deletedUnpaidFees,
            keptPaidFees,
            reason,
          } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      return {
        studentName: promo.student.fullName,
        enrollmentNo: promo.student.enrollmentNo,
        revertedYearLabel: formatYearLabel(promo.fromYear),
        deletedUnpaidFees,
        keptPaidFees,
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const paidNote =
      result.keptPaidFees > 0
        ? ` Note: ${result.keptPaidFees} fee head(s) already had payments recorded and were preserved.`
        : "";

    return NextResponse.json({
      success: true,
      data: result,
      message: `Rolled back ${result.studentName} (${result.enrollmentNo}) to ${result.revertedYearLabel}. Removed ${result.deletedUnpaidFees} unpaid next-year fee row(s).${paidNote}`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
