import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { InstallmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { formatYearLabel } from "@/lib/year-fees";

export const dynamic = "force-dynamic";

const syncSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  courseId: z.string().trim().min(1, "Course is required"),
  sessionId: z.string().trim().min(1, "Academic Session is required"),
  yearNumber: z.coerce.number().int().min(1).max(6),
  defaultTuitionDiscount: z.coerce.number().min(0).max(5000000).optional().default(0),
  discountReason: z.string().trim().max(200).optional().or(z.literal("")),
});

/**
 * POST /api/fees/assignments/sync-plan
 * Safely assigns missing itemized year-wise fee heads to active enrolled students
 * matching College + Course + Session + Year. NEVER modifies or deletes existing
 * assignments or already-paid receipts.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    const parsed = syncSchema.parse(await req.json());
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      assertCollegeAccess(ctx, parsed.collegeId);
    }

    const structure = await db.courseYearFeeStructure.findUnique({
      where: {
        collegeId_courseId_sessionId_yearNumber_channel: {
          collegeId: parsed.collegeId,
          courseId: parsed.courseId,
          sessionId: parsed.sessionId,
          yearNumber: parsed.yearNumber,
          channel: "COLLEGE_DIRECT",
        },
      },
      include: {
        items: { orderBy: [{ sortOrder: "asc" }, { headName: "asc" }] },
        course: { select: { name: true } },
        session: { select: { label: true, endDate: true } },
      },
    });

    if (!structure || structure.items.length === 0) {
      return NextResponse.json(
        {
          error: `No itemized ${formatYearLabel(parsed.yearNumber)} fee structure found for this College, Course & Session. Configure it in Tab 1 first.`,
        },
        { status: 404 }
      );
    }

    const students = await db.student.findMany({
      where: {
        collegeId: parsed.collegeId,
        courseId: parsed.courseId,
        sessionId: parsed.sessionId,
        currentYear: parsed.yearNumber,
        status: "ACTIVE",
      },
      select: { id: true, fullName: true, isKarnatakaStudent: true },
    });

    if (students.length === 0) {
      return NextResponse.json(
        {
          error: `No active students found in ${structure.course.name} · ${structure.session.label} · ${formatYearLabel(parsed.yearNumber)}.`,
        },
        { status: 404 }
      );
    }

    const existingAssignments = await db.studentFeeAssignment.findMany({
      where: {
        studentId: { in: students.map((s) => s.id) },
        yearNumber: parsed.yearNumber,
      },
      select: { studentId: true, headCode: true, title: true },
    });

    const existingSet = new Set<string>();
    for (const a of existingAssignments) {
      if (a.headCode) existingSet.add(`${a.studentId}::${a.headCode}`);
      existingSet.add(`${a.studentId}::TITLE::${a.title.toLowerCase()}`);
    }

    let createdHeads = 0;
    let touchedStudents = 0;
    const dueDate = structure.session.endDate ?? new Date();
    const yearLabel = formatYearLabel(parsed.yearNumber);

    await db.$transaction(
      async (tx) => {
        for (const student of students) {
          let addedForStudent = 0;
          for (const item of structure.items) {
            if (item.isOptional) continue;
            if (
              item.eligibilityScope === "NON_KARNATAKA" &&
              student.isKarnatakaStudent === true
            ) {
              continue;
            }
            const title = `${item.headName} — ${yearLabel}`;
            if (
              existingSet.has(`${student.id}::${item.headCode}`) ||
              existingSet.has(`${student.id}::TITLE::${title.toLowerCase()}`)
            ) {
              continue;
            }
            const gross = Number(item.amount);
            if (gross <= 0) continue;
            const discount =
              item.headCode === "TUITION"
                ? Math.min(gross, parsed.defaultTuitionDiscount || 0)
                : 0;
            const net = Math.max(0, gross - discount);

            await tx.studentFeeAssignment.create({
              data: {
                collegeId: parsed.collegeId,
                studentId: student.id,
                yearFeeStructureId: structure.id,
                sessionId: parsed.sessionId,
                yearNumber: parsed.yearNumber,
                yearLabel,
                feeHeadId: item.feeHeadId,
                headCode: item.headCode,
                title,
                grossAmount: gross,
                discountAmount: discount,
                discountReason: discount > 0 ? parsed.discountReason || "Sync Concession" : null,
                netAmount: net,
                installments: {
                  create: {
                    collegeId: parsed.collegeId,
                    installmentNo: 1,
                    label: "Flexible Fee Balance",
                    dueDate,
                    amountDue: net,
                    status: net === 0 ? InstallmentStatus.PAID : InstallmentStatus.PENDING,
                  },
                },
              },
            });
            createdHeads += 1;
            addedForStudent += 1;
          }
          if (addedForStudent > 0) touchedStudents += 1;
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId,
      module: "FEES",
      action: "SYNC_YEAR_FEE_PLAN",
      entityType: "CourseYearFeeStructure",
      entityId: structure.id,
      newValue: {
        courseName: structure.course.name,
        sessionLabel: structure.session.label,
        yearLabel,
        matchedStudents: students.length,
        touchedStudents,
        createdHeads,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      matchedStudents: students.length,
      touchedStudents,
      createdHeads,
      message:
        createdHeads > 0
          ? `Synced ${createdHeads} missing fee head(s) across ${touchedStudents} student(s). Existing assignments & paid receipts were untouched.`
          : `All ${students.length} matching student(s) already have their ${yearLabel} fee heads assigned.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
