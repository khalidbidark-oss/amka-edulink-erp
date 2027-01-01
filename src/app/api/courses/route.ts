import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { courseSchema } from "@/lib/validators/phase1";
import { getEffectiveDurationLabel } from "@/lib/course-duration";
import type { CourseLevel } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const level = searchParams.get("level") as CourseLevel | null;
    const department = searchParams.get("department");
    const all = searchParams.get("all") === "true";

    const tenantWhere = buildCollegeWhere(ctx, requestedCollegeId);
    const where = {
      ...tenantWhere,
      ...(level && ["UG", "PG", "DIPLOMA", "CERTIFICATE"].includes(level) ? { level } : {}),
      ...(department ? { department: { equals: department, mode: "insensitive" as const } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { code: { contains: search, mode: "insensitive" as const } },
              { department: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    if (all) {
      const raw = await db.course.findMany({
        where: { ...where, isActive: true },
        orderBy: { name: "asc" },
        include: {
          college: { select: { id: true, name: true, code: true } },
          masterCourse: {
            select: { id: true, durationYears: true, durationMonthsExtra: true, durationLabel: true },
          },
        },
      });
      const data = raw.map((c) => ({
        ...c,
        effectiveDurationLabel: getEffectiveDurationLabel(c),
      }));
      return NextResponse.json({ data, total: data.length }, { headers: { "Cache-Control": "no-store" } });
    }

    const [data, total] = await Promise.all([
      db.course.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          college: { select: { id: true, name: true, code: true } },
          university: { select: { id: true, name: true, code: true } },
          feeStructures: {
            where: { isActive: true },
            orderBy: { createdAt: "desc" },
            take: 1,
            include: { session: { select: { id: true, label: true } } },
          },
        },
      }),
      db.course.count({ where }),
    ]);

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:write");
    const body = await req.json();
    const parsed = courseSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const college = await db.college.findUnique({ where: { id: collegeId } });
    if (!college) {
      return NextResponse.json({ error: "Target college not found." }, { status: 404 });
    }

    const universityId = parsed.universityId || college.universityId;

    const existingDup = await db.course.findFirst({
      where: {
        collegeId,
        code: { equals: parsed.code.trim(), mode: "insensitive" },
      },
      select: { id: true, name: true, code: true },
    });
    if (existingDup) {
      return NextResponse.json(
        { error: `Course "${existingDup.name}" (${existingDup.code}) is already mapped to ${college.name}.` },
        { status: 409 }
      );
    }

    const created = await db.course.create({
      data: {
        collegeId,
        universityId,
        department: parsed.department,
        code: parsed.code,
        name: parsed.name,
        level: parsed.level,
        durationMonths: parsed.durationMonths,
        totalSeats: parsed.totalSeats,
        eligibility: parsed.eligibility,
        description: parsed.description || null,
        isActive: parsed.isActive ?? true,
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        university: { select: { id: true, name: true, code: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "COURSES",
      action: "CREATE",
      entityType: "Course",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
