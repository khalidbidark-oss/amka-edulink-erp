import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CourseLevel } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildDurationLabel } from "@/lib/course-duration";

export const dynamic = "force-dynamic";

const masterCourseSchema = z
  .object({
    name: z.string().trim().min(2, "Course name is required").max(160),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, "Course code is required")
      .max(32)
      .regex(/^[A-Z0-9._ -]+$/, "Use letters, numbers, spaces, hyphen, dot or underscore"),
    department: z.string().trim().min(2, "Department is required").max(100),
    level: z.nativeEnum(CourseLevel).default(CourseLevel.UG),
    durationYears: z.coerce.number().int().min(0).max(6),
    durationMonthsExtra: z.coerce.number().int().min(0).max(11),
    durationNote: z.string().trim().max(120).optional().nullable().or(z.literal("")),
    eligibility: z.string().trim().min(2, "Eligibility criteria is required").max(300),
    description: z.string().trim().max(600).optional().nullable().or(z.literal("")),
    isActive: z.boolean().optional().default(true),
  })
  .refine((d) => d.durationYears * 12 + d.durationMonthsExtra >= 1, {
    message: "Duration must be at least 1 month.",
  });

export async function GET(req: NextRequest) {
  try {
    await requirePermission("courses:read");
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") ?? "").trim();
    const level = sp.get("level")?.trim() as CourseLevel | null;
    const activeOnly = sp.get("activeOnly") === "true";

    const data = await db.masterCourse.findMany({
      where: {
        ...(activeOnly ? { isActive: true } : {}),
        ...(level && level in CourseLevel ? { level } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { code: { contains: search, mode: "insensitive" } },
                { department: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ level: "asc" }, { name: "asc" }],
      include: {
        _count: { select: { collegeOfferings: true } },
        collegeOfferings: {
          select: {
            id: true,
            collegeId: true,
            isActive: true,
            admissionsOpen: true,
            college: { select: { id: true, name: true, code: true } },
          },
        },
      },
    });

    return NextResponse.json(
      { data },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can manage the Master Course Catalog." },
        { status: 403 }
      );
    }

    const parsed = masterCourseSchema.parse(await req.json());
    const cleanCode = parsed.code.trim().toUpperCase().replace(/\s+/g, "-");
    const totalMonths = parsed.durationYears * 12 + parsed.durationMonthsExtra;
    const durationLabel = buildDurationLabel(
      parsed.durationYears,
      parsed.durationMonthsExtra
    );

    const dup = await db.masterCourse.findUnique({ where: { code: cleanCode } });
    if (dup) {
      const hint =
        parsed.level === "DIPLOMA" && !cleanCode.startsWith("DIP-")
          ? ` Try using a prefix like "DIP-${cleanCode}" for Diploma programs.`
          : parsed.level === "PG" && !cleanCode.startsWith("PG-") && !cleanCode.startsWith("MSC-")
            ? ` Try a distinct PG prefix (e.g. "MSC-${cleanCode.replace(/^BSC-/, "")}").`
            : " Please choose a unique course code.";
      return NextResponse.json(
        { error: `A Master Course with code "${cleanCode}" already exists.${hint}` },
        { status: 409 }
      );
    }

    const created = await db.masterCourse.create({
      data: {
        name: parsed.name,
        code: cleanCode,
        department: parsed.department,
        level: parsed.level,
        durationYears: parsed.durationYears,
        durationMonthsExtra: parsed.durationMonthsExtra,
        totalMonths,
        durationLabel,
        durationNote: parsed.durationNote || null,
        eligibility: parsed.eligibility,
        description: parsed.description || null,
        isActive: parsed.isActive ?? true,
      },
      include: { _count: { select: { collegeOfferings: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "MASTER_COURSES",
      action: "CREATE_MASTER_COURSE",
      entityType: "MasterCourse",
      entityId: created.id,
      newValue: {
        name: created.name,
        code: created.code,
        level: created.level,
        durationLabel: created.durationLabel,
        totalMonths: created.totalMonths,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        success: true,
        data: created,
        message: `Added "${created.name}" (${created.durationLabel}) to Master Course Catalog.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
