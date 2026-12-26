import { NextRequest, NextResponse } from "next/server";
import { InstallmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { bulkAssignFeeSchema, parseFlexibleDate } from "@/lib/validators/phase3";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can run bulk fee assignment." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = bulkAssignFeeSchema.parse(body);

    if (parsed.discountAmount > parsed.grossAmount) {
      return NextResponse.json(
        { error: "Discount cannot exceed gross fee amount." },
        { status: 400 }
      );
    }

    const netAmount = Math.max(0, parsed.grossAmount - parsed.discountAmount);
    const dueDate = parsed.dueDate
      ? parseFlexibleDate(parsed.dueDate)
      : (() => {
          const d = new Date();
          d.setFullYear(d.getFullYear() + 1);
          return d;
        })();

    const students = await db.student.findMany({
      where: {
        status: "ACTIVE",
        ...(parsed.collegeId ? { collegeId: parsed.collegeId } : {}),
        ...(parsed.courseId ? { courseId: parsed.courseId } : {}),
        ...(parsed.sessionId ? { sessionId: parsed.sessionId } : {}),
      },
      select: { id: true, collegeId: true, fullName: true },
    });

    if (students.length === 0) {
      return NextResponse.json(
        { error: "No active students matched the selected College / Course / Session filter." },
        { status: 404 }
      );
    }

    // Skip students who already have this template or exact fee title assigned!
    const existing = await db.studentFeeAssignment.findMany({
      where: {
        studentId: { in: students.map((s) => s.id) },
        OR: [
          ...(parsed.feeStructureId ? [{ feeStructureId: parsed.feeStructureId }] : []),
          { title: { equals: parsed.title, mode: "insensitive" } },
        ],
      },
      select: { studentId: true },
    });
    const skipIds = new Set(existing.map((e) => e.studentId));
    const targets = students.filter((s) => !skipIds.has(s.id));

    if (targets.length === 0) {
      return NextResponse.json({
        assignedCount: 0,
        skippedCount: students.length,
        message: `All ${students.length} matching student(s) already have "${parsed.title}" assigned.`,
      });
    }

    await db.$transaction(
      async (tx) => {
        for (const s of targets) {
          await tx.studentFeeAssignment.create({
            data: {
              collegeId: s.collegeId,
              studentId: s.id,
              feeStructureId: parsed.feeStructureId || null,
              title: parsed.title,
              grossAmount: parsed.grossAmount,
              discountAmount: parsed.discountAmount,
              discountReason: parsed.discountReason || null,
              netAmount,
              installments: {
                create: {
                  collegeId: s.collegeId,
                  installmentNo: 1,
                  label: "Flexible Fee Balance",
                  dueDate,
                  amountDue: netAmount,
                  status: InstallmentStatus.PENDING,
                },
              },
            },
          });
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId || null,
      module: "FEES",
      action: "BULK_ASSIGN_FEE",
      entityType: "StudentFeeAssignment",
      entityId: parsed.feeStructureId || "bulk",
      newValue: {
        title: parsed.title,
        netAmount,
        assignedCount: targets.length,
        skippedCount: skipIds.size,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        assignedCount: targets.length,
        skippedCount: skipIds.size,
        message: `Assigned "${parsed.title}" to ${targets.length} student(s). Skipped ${skipIds.size} duplicate(s).`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
