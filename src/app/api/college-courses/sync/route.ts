import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { buildDurationLabel } from "@/lib/course-duration";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

const syncItemSchema = z.object({
  masterCourseId: z.string().trim().min(1),
  assigned: z.boolean(),
  totalSeats: z.coerce.number().int().min(1).max(2000).optional().default(60),
  customDurationYears: z.coerce.number().int().min(0).max(6).optional().nullable(),
  customDurationMonthsExtra: z.coerce.number().int().min(0).max(11).optional().nullable(),
  affiliationCourseCode: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  isActive: z.boolean().optional().default(true),
  admissionsOpen: z.boolean().optional().default(true),
});

const syncSchema = z.object({
  collegeId: z.string().trim().min(1),
  items: z.array(syncItemSchema).min(1),
});

/**
 * POST /api/college-courses/sync
 * Atomically saves the tick-mark checklist of Master Courses assigned to a College.
 * - Ticked courses create/update Course offering records with seats & optional duration override.
 * - Unticked courses with 0 students/admissions/fees are cleanly removed.
 * - Unticked courses with linked records are safely preserved & marked Inactive / Admissions Closed.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin or College Admin can assign college courses." },
        { status: 403 }
      );
    }

    const parsed = syncSchema.parse(await req.json());
    if (!isSuperAdmin) assertCollegeAccess(ctx, parsed.collegeId);
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const college = await tx.college.findUnique({
        where: { id: parsed.collegeId },
        select: { id: true, name: true, code: true, universityId: true },
      });
      if (!college) {
        return { error: "College not found.", status: 404 as const };
      }

      const masterIds = parsed.items.map((i) => i.masterCourseId);
      const masters = await tx.masterCourse.findMany({
        where: { id: { in: masterIds } },
      });
      const masterMap = new Map(masters.map((m) => [m.id, m]));

      const existingMappings = await tx.course.findMany({
        where: { collegeId: college.id, masterCourseId: { in: masterIds } },
        include: {
          _count: {
            select: {
              students: true,
              applications: true,
              leads: true,
              feeStructures: true,
              yearFeeStructures: true,
              subjects: true,
              exams: true,
            },
          },
        },
      });
      const mappingByMaster = new Map(
        existingMappings.map((m) => [m.masterCourseId!, m])
      );

      let addedCount = 0;
      let updatedCount = 0;
      let removedCount = 0;
      const protectedDeactivated: string[] = [];

      for (const item of parsed.items) {
        const mc = masterMap.get(item.masterCourseId);
        if (!mc) continue;
        const current = mappingByMaster.get(mc.id);

        if (item.assigned) {
          const hasOverride =
            item.customDurationYears !== null &&
            item.customDurationYears !== undefined &&
            item.customDurationYears * 12 + (item.customDurationMonthsExtra ?? 0) >= 1;

          const effYears = hasOverride ? item.customDurationYears! : mc.durationYears;
          const effExtra = hasOverride ? (item.customDurationMonthsExtra ?? 0) : mc.durationMonthsExtra;
          const effTotalMonths = Math.max(1, effYears * 12 + effExtra);
          const customLabel = hasOverride
            ? buildDurationLabel(effYears, effExtra)
            : null;

          if (current) {
            await tx.course.update({
              where: { id: current.id },
              data: {
                name: mc.name,
                department: mc.department,
                level: mc.level,
                totalSeats: item.totalSeats,
                durationMonths: effTotalMonths,
                customDurationYears: hasOverride ? effYears : null,
                customDurationMonthsExtra: hasOverride ? effExtra : null,
                customDurationLabel: customLabel,
                affiliationCourseCode: item.affiliationCourseCode || null,
                isActive: item.isActive,
                admissionsOpen: item.admissionsOpen,
                eligibility: mc.eligibility,
                description: mc.description,
              },
            });
            updatedCount += 1;
          } else {
            // Avoid collision with legacy unlinked Course row sharing same (collegeId, code)
            let codeToUse = mc.code;
            const codeClash = await tx.course.findFirst({
              where: { collegeId: college.id, code: codeToUse },
              select: { id: true, masterCourseId: true },
            });
            if (codeClash && !codeClash.masterCourseId) {
              // Link the existing legacy row cleanly instead of creating a duplicate!
              await tx.course.update({
                where: { id: codeClash.id },
                data: {
                  masterCourseId: mc.id,
                  name: mc.name,
                  department: mc.department,
                  level: mc.level,
                  totalSeats: item.totalSeats,
                  durationMonths: effTotalMonths,
                  customDurationYears: hasOverride ? effYears : null,
                  customDurationMonthsExtra: hasOverride ? effExtra : null,
                  customDurationLabel: customLabel,
                  affiliationCourseCode: item.affiliationCourseCode || null,
                  isActive: item.isActive,
                  admissionsOpen: item.admissionsOpen,
                },
              });
              updatedCount += 1;
            } else {
              if (codeClash) {
                codeToUse = `${mc.code}-${Date.now().toString().slice(-3)}`;
              }
              await tx.course.create({
                data: {
                  collegeId: college.id,
                  universityId: college.universityId,
                  masterCourseId: mc.id,
                  code: codeToUse,
                  name: mc.name,
                  department: mc.department,
                  level: mc.level,
                  durationMonths: effTotalMonths,
                  customDurationYears: hasOverride ? effYears : null,
                  customDurationMonthsExtra: hasOverride ? effExtra : null,
                  customDurationLabel: customLabel,
                  affiliationCourseCode: item.affiliationCourseCode || null,
                  totalSeats: item.totalSeats,
                  eligibility: mc.eligibility,
                  description: mc.description,
                  isActive: item.isActive,
                  admissionsOpen: item.admissionsOpen,
                },
              });
              addedCount += 1;
            }
          }
        } else if (current) {
          const linkedCount =
            current._count.students +
            current._count.applications +
            current._count.leads +
            current._count.feeStructures +
            current._count.yearFeeStructures +
            current._count.subjects +
            current._count.exams;

          if (linkedCount === 0) {
            await tx.course.delete({ where: { id: current.id } });
            removedCount += 1;
          } else {
            // Safe guard: preserve student/fee data and disable new admissions instead
            await tx.course.update({
              where: { id: current.id },
              data: { isActive: false, admissionsOpen: false },
            });
            protectedDeactivated.push(mc.name);
          }
        }
      }

      await tx.auditLog.create({
        data: {
          collegeId: college.id,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "COLLEGE_COURSES",
          action: "SYNC_COLLEGE_COURSES",
          entityType: "College",
          entityId: college.id,
          newValue: {
            collegeName: college.name,
            addedCount,
            updatedCount,
            removedCount,
            protectedDeactivated,
          } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      return {
        collegeName: college.name,
        addedCount,
        updatedCount,
        removedCount,
        protectedDeactivated,
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const parts: string[] = [];
    if (result.addedCount > 0) parts.push(`${result.addedCount} added`);
    if (result.updatedCount > 0) parts.push(`${result.updatedCount} updated`);
    if (result.removedCount > 0) parts.push(`${result.removedCount} removed`);
    if (result.protectedDeactivated.length > 0) {
      parts.push(
        `${result.protectedDeactivated.length} kept safe & marked Inactive (${result.protectedDeactivated.join(", ")}) because students/fees exist`
      );
    }

    return NextResponse.json({
      success: true,
      data: result,
      message: `Saved courses for ${result.collegeName}: ${parts.join(" · ") || "no changes"}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
