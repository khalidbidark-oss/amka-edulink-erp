import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const duplicateSchema = z.object({
  courseId: z.string().trim().min(1, "Course is required"),
  sourceSessionId: z.string().trim().min(1, "Source session is required"),
  targetSessionId: z.string().trim().min(1, "Target session is required"),
  overwrite: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees_structure:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can duplicate fee plans to another session." },
        { status: 403 }
      );
    }

    const parsed = duplicateSchema.parse(await req.json());
    if (parsed.sourceSessionId === parsed.targetSessionId) {
      return NextResponse.json(
        { error: "Source and target academic sessions must be different." },
        { status: 400 }
      );
    }

    const [course, targetSession, sourceStructures] = await Promise.all([
      db.course.findUnique({
        where: { id: parsed.courseId },
        select: { id: true, name: true, collegeId: true },
      }),
      db.academicSession.findUnique({
        where: { id: parsed.targetSessionId },
        select: { id: true, label: true },
      }),
      db.courseYearFeeStructure.findMany({
        where: {
          courseId: parsed.courseId,
          sessionId: parsed.sourceSessionId,
        },
        include: { items: true },
        orderBy: { yearNumber: "asc" },
      }),
    ]);

    if (!course) {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }
    if (!targetSession) {
      return NextResponse.json({ error: "Target session not found." }, { status: 404 });
    }
    if (sourceStructures.length === 0) {
      return NextResponse.json(
        { error: "No saved year-wise fee structures found in the source session." },
        { status: 404 }
      );
    }

    let createdCount = 0;
    let skippedCount = 0;

    await db.$transaction(
      async (tx) => {
        for (const src of sourceStructures) {
          const existing = await tx.courseYearFeeStructure.findUnique({
            where: {
              collegeId_courseId_sessionId_yearNumber_channel: {
                collegeId: course.collegeId,
                courseId: course.id,
                sessionId: targetSession.id,
                yearNumber: src.yearNumber,
                channel: src.channel || "COLLEGE_DIRECT",
              },
            },
          });

          if (existing && !parsed.overwrite) {
            skippedCount += 1;
            continue;
          }

          if (existing && parsed.overwrite) {
            await tx.courseYearFeeItem.deleteMany({ where: { structureId: existing.id } });
            await tx.courseYearFeeStructure.update({
              where: { id: existing.id },
              data: {
                totalAmount: src.totalAmount,
                notes: src.notes,
                isActive: true,
                items: {
                  create: src.items.map((it) => ({
                    feeHeadId: it.feeHeadId,
                    headName: it.headName,
                    headCode: it.headCode,
                    amount: it.amount,
                    frequency: it.frequency,
                    isOptional: it.isOptional,
                    eligibilityScope: it.eligibilityScope,
                    sortOrder: it.sortOrder,
                  })),
                },
              },
            });
            createdCount += 1;
          } else {
            await tx.courseYearFeeStructure.create({
              data: {
                collegeId: course.collegeId,
                courseId: course.id,
                sessionId: targetSession.id,
                yearNumber: src.yearNumber,
                yearLabel: src.yearLabel,
                totalAmount: src.totalAmount,
                notes: src.notes,
                isActive: true,
                items: {
                  create: src.items.map((it) => ({
                    feeHeadId: it.feeHeadId,
                    headName: it.headName,
                    headCode: it.headCode,
                    amount: it.amount,
                    frequency: it.frequency,
                    isOptional: it.isOptional,
                    eligibilityScope: it.eligibilityScope,
                    sortOrder: it.sortOrder,
                  })),
                },
              },
            });
            createdCount += 1;
          }
        }
      },
      { maxWait: 10000, timeout: 25000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: course.collegeId,
      module: "FEE_STRUCTURES",
      action: "DUPLICATE_YEAR_FEE_PLAN",
      entityType: "CourseYearFeeStructure",
      entityId: course.id,
      newValue: {
        courseName: course.name,
        sourceSessionId: parsed.sourceSessionId,
        targetSessionLabel: targetSession.label,
        createdCount,
        skippedCount,
        overwrite: parsed.overwrite,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      createdCount,
      skippedCount,
      message:
        createdCount > 0
          ? `Duplicated ${createdCount} year plan(s) to session ${targetSession.label}${skippedCount > 0 ? ` (${skippedCount} existing skipped)` : ""}.`
          : `All ${skippedCount} year plan(s) already exist in ${targetSession.label}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
