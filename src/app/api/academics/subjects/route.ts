import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const subjectInputSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  teacherId: z.string().optional().nullable(),
  code: z.string().trim().toUpperCase().min(2, "Subject code required").max(24),
  name: z.string().trim().min(2, "Subject name required").max(140),
  academicYear: z.coerce.number().int().min(1).max(5).default(1),
  semester: z.coerce.number().int().min(1).max(12).optional(),
  subjectType: z.enum(["THEORY", "PRACTICAL", "CLINICAL", "BOTH"]).default("THEORY"),
  weeklyHoursTarget: z.coerce.number().int().min(1).max(40).default(4),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("courses:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const courseId = req.nextUrl.searchParams.get("courseId")?.trim() || null;
    const yearRaw = req.nextUrl.searchParams.get("academicYear")?.trim();
    const academicYear = yearRaw ? Number(yearRaw) : null;

    const data = await db.subject.findMany({
      where: {
        ...where,
        isActive: true,
        ...(courseId ? { courseId } : {}),
        ...(academicYear && Number.isFinite(academicYear) ? { academicYear } : {}),
      },
      orderBy: [{ academicYear: "asc" }, { code: "asc" }],
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true, employeeCode: true, designation: true } },
      },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const body = await req.json();
    const parsed = subjectInputSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const course = await db.course.findFirst({
      where: { id: parsed.courseId, collegeId },
      select: { id: true, masterCourseId: true, name: true },
    });
    if (!course) {
      return NextResponse.json(
        { error: "Course does not belong to the selected college." },
        { status: 400 }
      );
    }

    const semester = parsed.semester ?? parsed.academicYear * 2 - 1;
    const created = await db.subject.create({
      data: {
        collegeId,
        courseId: course.id,
        masterCourseId: course.masterCourseId,
        teacherId: parsed.teacherId || null,
        code: parsed.code,
        name: parsed.name,
        academicYear: parsed.academicYear,
        semester,
        subjectType: parsed.subjectType,
        weeklyHoursTarget: parsed.weeklyHoursTarget,
      },
      include: {
        course: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true, employeeCode: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TIMETABLE",
      action: "CREATE_SUBJECT",
      entityType: "Subject",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
