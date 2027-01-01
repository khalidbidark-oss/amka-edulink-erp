import { NextRequest, NextResponse } from "next/server";
import { InstallmentStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { AccountingEngineError, postJournalVoucherInTx } from "@/lib/accounting-engine";
import { buildFeeAdjustmentLines } from "@/lib/fee-accounting";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const adjustmentSchema = z.object({
  studentId: z.string().trim().min(1),
  assignmentId: z.string().trim().optional().nullable(),
  adjustmentType: z.enum(["SCHOLARSHIP", "DISCOUNT", "WAIVER", "EXTRA_CHARGE"]),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  reason: z.string().trim().min(3, "Reason is required").max(300),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:read");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const studentId = req.nextUrl.searchParams.get("studentId")?.trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }
    const rows = await db.feeAdjustmentEntry.findMany({
      where: { studentId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      data: rows.map((r) => ({ ...r, amount: String(r.amount) })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = adjustmentSchema.parse(await req.json());
    const student = await db.student.findUnique({
      where: { id: parsed.studentId },
      select: {
        id: true,
        collegeId: true,
        organizationId: true,
        sessionId: true,
        currentYear: true,
        fullName: true,
        college: { select: { isCentralIntake: true } },
      },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, student.collegeId);

    const ipAddress = await getRequestIp();
    const todayDate = new Date(`${getIstDateKey()}T00:00:00.000Z`);

    const result = await db.$transaction(async (tx) => {
      let targetAssignment = parsed.assignmentId
        ? await tx.studentFeeAssignment.findFirst({
            where: { id: parsed.assignmentId, studentId: student.id },
            include: { installments: { orderBy: { installmentNo: "desc" } } },
          })
        : await tx.studentFeeAssignment.findFirst({
            where: { studentId: student.id },
            orderBy: { createdAt: "asc" },
            include: { installments: { orderBy: { installmentNo: "desc" } } },
          });

      if (parsed.adjustmentType === "EXTRA_CHARGE" && !targetAssignment) {
        targetAssignment = await tx.studentFeeAssignment.create({
          data: {
            collegeId: student.collegeId,
            studentId: student.id,
            sessionId: student.sessionId,
            yearNumber: student.currentYear || 1,
            yearLabel: `Year ${student.currentYear || 1}`,
            title: `Extra Charge: ${parsed.reason}`,
            grossAmount: parsed.amount,
            discountAmount: 0,
            netAmount: parsed.amount,
            installments: {
              create: [
                {
                  collegeId: student.collegeId,
                  installmentNo: 1,
                  label: "Extra Charge Balance",
                  dueDate: todayDate,
                  amountDue: parsed.amount,
                  status: InstallmentStatus.PENDING,
                },
              ],
            },
          },
          include: { installments: true },
        });
      } else if (targetAssignment) {
        const isCredit = parsed.adjustmentType !== "EXTRA_CHARGE";
        const newDiscount = isCredit
          ? Math.round((Number(targetAssignment.discountAmount) + parsed.amount) * 100) / 100
          : Number(targetAssignment.discountAmount);
        const newGross = !isCredit
          ? Math.round((Number(targetAssignment.grossAmount) + parsed.amount) * 100) / 100
          : Number(targetAssignment.grossAmount);
        const newNet = Math.max(0, Math.round((newGross - newDiscount) * 100) / 100);

        await tx.studentFeeAssignment.update({
          where: { id: targetAssignment.id },
          data: {
            grossAmount: newGross,
            discountAmount: newDiscount,
            discountReason: isCredit ? parsed.reason : targetAssignment.discountReason,
            netAmount: newNet,
          },
        });

        const firstInst = targetAssignment.installments[0];
        if (firstInst) {
          const nextDue = isCredit
            ? Math.max(0, Math.round((Number(firstInst.amountDue) - parsed.amount) * 100) / 100)
            : Math.round((Number(firstInst.amountDue) + parsed.amount) * 100) / 100;
          const paid = Number(firstInst.amountPaid);
          await tx.feeInstallment.update({
            where: { id: firstInst.id },
            data: {
              amountDue: nextDue,
              status:
                paid >= nextDue - 0.01
                  ? InstallmentStatus.PAID
                  : paid > 0
                    ? InstallmentStatus.PARTIAL
                    : InstallmentStatus.PENDING,
            },
          });
        }
      }

      let voucher = null;
      if (!student.college.isCentralIntake) {
        const lines = buildFeeAdjustmentLines({
          adjustmentType: parsed.adjustmentType,
          amount: parsed.amount,
          studentId: student.id,
          reason: `${parsed.adjustmentType}: ${parsed.reason}`,
        });
        const posted = await postJournalVoucherInTx(tx, {
          organizationId: student.organizationId,
          collegeId: student.collegeId,
          voucherTypeCode: parsed.adjustmentType === "EXTRA_CHARGE" ? "DEBIT_NOTE" : "CREDIT_NOTE",
          voucherDate: todayDate,
          narration: `${parsed.adjustmentType} for ${student.fullName}: ${parsed.reason}`,
          isSystemAutoPost: true,
          createdById: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          lines,
        });
        voucher = posted.voucher;
      }

      const entry = await tx.feeAdjustmentEntry.create({
        data: {
          organizationId: student.organizationId,
          collegeId: student.collegeId,
          studentId: student.id,
          assignmentId: targetAssignment?.id ?? null,
          adjustmentType: parsed.adjustmentType,
          amount: parsed.amount,
          reason: parsed.reason,
          journalVoucherId: voucher?.id ?? null,
          createdById: ctx.userId,
        },
      });

      return { entry, voucher };
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "FEES",
      action: `FEE_ADJUSTMENT_${parsed.adjustmentType}`,
      entityType: "FeeAdjustmentEntry",
      entityId: result.entry.id,
      newValue: {
        studentId: student.id,
        amount: parsed.amount,
        reason: parsed.reason,
        voucherNo: result.voucher?.voucherNo ?? null,
      },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      data: result.entry,
      message: `${parsed.adjustmentType} of ₹${parsed.amount.toLocaleString("en-IN")} applied.`,
    });
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
