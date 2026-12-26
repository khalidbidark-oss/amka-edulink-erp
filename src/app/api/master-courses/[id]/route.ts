import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CourseLevel } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildDurationLabel } from "@/lib/course-duration";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9._ -]+$/)
    .optional(),
  department: z.string().trim().min(2).max(100).optional(),
  level: z.nativeEnum(CourseLevel).optional(),
  durationYears: z.coerce.number().int().min(0).max(6).optional(),
  durationMonthsExtra: z.coerce.number().int().min(0).max(11).optional(),
  durationNote: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  eligibility: z.string().trim().min(2).max(300).optional(),
  description: z.string().trim().max(600).optional().nullable().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("courses:read");
    const { id } = await context.params;
    const item = await db.masterCourse.findUnique({
      where: { id },
      include: {
        collegeOfferings: {
          include: {
            college: { select: { id: true, name: true, code: true } },
            _count: { select: { students: true, applications: true } },
          },
        },
      },
    });
    if (!item) {
      return NextResponse.json({ error: "Master course not found." }, { status: 404 });
    }
    return NextResponse.json({ data: item }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("courses:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can edit master courses." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.masterCourse.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Master course not found." }, { status: 404 });
    }

    const parsed = patchSchema.parse(await req.json());
    const nextYears = parsed.durationYears ?? existing.durationYears;
    const nextExtra = parsed.durationMonthsExtra ?? existing.durationMonthsExtra;
    const totalMonths = Math.max(1, nextYears * 12 + nextExtra);
    const durationLabel = buildDurationLabel(nextYears, nextExtra);
    const nextCode = parsed.code
      ? parsed.code.trim().toUpperCase().replace(/\s+/g, "-")
      : existing.code;

    if (nextCode !== existing.code) {
      const dup = await db.masterCourse.findFirst({
        where: { code: nextCode, id: { not: id } },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Code "${nextCode}" is already used by another Master Course.` },
          { status: 409 }
        );
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const mc = await tx.masterCourse.update({
        where: { id },
        data: {
          ...(parsed.name !== undefined ? { name: parsed.name } : {}),
          code: nextCode,
          ...(parsed.department !== undefined ? { department: parsed.department } : {}),
          ...(parsed.level !== undefined ? { level: parsed.level } : {}),
          durationYears: nextYears,
          durationMonthsExtra: nextExtra,
          totalMonths,
          durationLabel,
          ...(parsed.durationNote !== undefined
            ? { durationNote: parsed.durationNote || null }
            : {}),
          ...(parsed.eligibility !== undefined ? { eligibility: parsed.eligibility } : {}),
          ...(parsed.description !== undefined
            ? { description: parsed.description || null }
            : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
        include: { _count: { select: { collegeOfferings: true } } },
      });

      // Keep core metadata synced on mapped college offerings that haven't overridden duration
      await tx.course.updateMany({
        where: { masterCourseId: id },
        data: {
          name: mc.name,
          department: mc.department,
          level: mc.level,
          eligibility: mc.eligibility,
          description: mc.description,
        },
      });
      await tx.course.updateMany({
        where: { masterCourseId: id, customDurationYears: null },
        data: { durationMonths: totalMonths },
      });

      return mc;
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "MASTER_COURSES",
      action: "UPDATE_MASTER_COURSE",
      entityType: "MasterCourse",
      entityId: id,
      oldValue: {
        name: existing.name,
        code: existing.code,
        durationLabel: existing.durationLabel,
      },
      newValue: {
        name: updated.name,
        code: updated.code,
        durationLabel: updated.durationLabel,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: `Updated "${updated.name}" (${updated.durationLabel}).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("courses:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete master courses." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.masterCourse.findUnique({
      where: { id },
      include: { _count: { select: { collegeOfferings: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Master course not found." }, { status: 404 });
    }

    if (existing._count.collegeOfferings > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.name}" because it is assigned to ${existing._count.collegeOfferings} college(s). Untick it from those colleges first, or mark it Inactive.`,
        },
        { status: 409 }
      );
    }

    await db.masterCourse.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "MASTER_COURSES",
      action: "DELETE_MASTER_COURSE",
      entityType: "MasterCourse",
      entityId: id,
      oldValue: { name: existing.name, code: existing.code },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Deleted "${existing.name}" from Master Course Catalog.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
