import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";
import {
  buildCollegeWhere,
  resolveWriteCollegeId,
} from "@/lib/tenant";

export const dynamic = "force-dynamic";

const createCampusSchema = z.object({
  type: z.literal("campus").default("campus"),
  collegeId: z.string().trim().min(1),
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(250).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  isMainCampus: z.boolean().optional().default(false),
});

const createSemesterSchema = z.object({
  type: z.literal("semester"),
  collegeId: z.string().trim().optional().nullable(),
  courseId: z.string().trim().optional().nullable(),
  semesterNumber: z.coerce.number().int().min(1).max(16),
  name: z.string().trim().min(1).max(80),
});

const createSectionSchema = z.object({
  type: z.literal("section"),
  collegeId: z.string().trim().min(1),
  campusId: z.string().trim().optional().nullable(),
  courseId: z.string().trim().optional().nullable(),
  semesterId: z.string().trim().optional().nullable(),
  name: z.string().trim().min(1).max(60),
  capacity: z.coerce.number().int().positive().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    await ensureMultiOrgPhase2Schema();

    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const where = buildCollegeWhere(ctx, collegeId);

    const [campuses, semesters, sections] = await Promise.all([
      db.campus.findMany({
        where,
        include: { college: { select: { id: true, name: true, code: true } } },
        orderBy: [{ isMainCampus: "desc" }, { name: "asc" }],
      }),
      db.semester.findMany({
        where: collegeId ? { OR: [{ collegeId }, { collegeId: null }] } : {},
        orderBy: [{ semesterNumber: "asc" }, { name: "asc" }],
      }),
      db.section.findMany({
        where,
        include: {
          campus: { select: { id: true, name: true } },
          semester: { select: { id: true, name: true } },
        },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json(
      { campuses, semesters, sections },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (!["SUPER_ADMIN", "ORG_ADMIN", "COLLEGE_ADMIN"].includes(String(ctx.role).toUpperCase())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureMultiOrgPhase2Schema();

    const body = await req.json();
    const kind = body?.type ?? "campus";

    if (kind === "semester") {
      const parsed = createSemesterSchema.parse(body);
      const targetCollegeId = parsed.collegeId
        ? resolveWriteCollegeId(ctx, parsed.collegeId)
        : null;
      const sem = await db.semester.create({
        data: {
          organizationId: ctx.organizationId ?? null,
          collegeId: targetCollegeId,
          courseId: parsed.courseId || null,
          semesterNumber: parsed.semesterNumber,
          name: parsed.name,
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: targetCollegeId,
        module: "colleges",
        action: "CREATE_SEMESTER",
        entityType: "Semester",
        entityId: sem.id,
        ipAddress: await getRequestIp(),
        newValue: sem,
      });
      return NextResponse.json({ semester: sem }, { status: 201 });
    }

    if (kind === "section") {
      const parsed = createSectionSchema.parse(body);
      const targetCollegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
      const sec = await db.section.create({
        data: {
          organizationId: ctx.organizationId ?? null,
          collegeId: targetCollegeId,
          campusId: parsed.campusId || null,
          courseId: parsed.courseId || null,
          semesterId: parsed.semesterId || null,
          name: parsed.name,
          capacity: parsed.capacity ?? null,
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: targetCollegeId,
        module: "colleges",
        action: "CREATE_SECTION",
        entityType: "Section",
        entityId: sec.id,
        ipAddress: await getRequestIp(),
        newValue: sec,
      });
      return NextResponse.json({ section: sec }, { status: 201 });
    }

    const parsed = createCampusSchema.parse(body);
    const targetCollegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const campus = await db.campus.create({
      data: {
        organizationId: ctx.organizationId ?? null,
        collegeId: targetCollegeId,
        code: parsed.code.toUpperCase(),
        name: parsed.name,
        address: parsed.address || null,
        city: parsed.city || null,
        phone: parsed.phone || null,
        isMainCampus: parsed.isMainCampus,
      },
    });
    await writeAuditLog({
      ctx,
      collegeId: targetCollegeId,
      module: "colleges",
      action: "CREATE_CAMPUS",
      entityType: "Campus",
      entityId: campus.id,
      ipAddress: await getRequestIp(),
      newValue: campus,
    });
    return NextResponse.json({ campus }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
