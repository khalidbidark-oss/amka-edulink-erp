import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FeeHeadFrequency } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, resolveWriteCollegeId } from "@/lib/tenant";
import {
  ensureStandardFeeHeadsForCollege,
  formatYearLabel,
} from "@/lib/year-fees";
import { getEffectiveAcademicYears } from "@/lib/course-duration";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const upsertSchema = z.object({
  collegeId: z.string().trim().optional(),
  courseId: z.string().trim().min(1, "Course is required"),
  sessionId: z.string().trim().min(1, "Academic Session is required"),
  yearNumber: z.coerce.number().int().min(1).max(6),
  channel: z.enum(["COLLEGE_DIRECT", "AMKA_DIRECT"]).optional().default("COLLEGE_DIRECT"),
  notes: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  isActive: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        feeHeadId: z.string().trim().min(1),
        amount: z.coerce.number().min(0).max(5000000),
        frequency: z.nativeEnum(FeeHeadFrequency).optional().default(FeeHeadFrequency.ANNUAL),
        isOptional: z.boolean().optional().default(false),
        eligibilityScope: z.enum(["ALL", "NON_KARNATAKA"]).optional().default("ALL"),
        sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
      })
    )
    .min(1, "Add at least one fee head row."),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees_structure:read");
    await ensureAccountingMaster2026Schema();
    const sp = req.nextUrl.searchParams;
    const courseId = sp.get("courseId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const yearNumberParam = sp.get("yearNumber");
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";

    if (courseId) {
      const course = await db.course.findUnique({
        where: { id: courseId },
        select: {
          id: true,
          name: true,
          code: true,
          collegeId: true,
          durationMonths: true,
          customDurationYears: true,
          level: true,
          masterCourse: { select: { durationYears: true, durationLabel: true } },
          college: { select: { id: true, name: true, code: true } },
        },
      });
      if (!course) {
        return NextResponse.json({ error: "Course not found." }, { status: 404 });
      }
      if (!isSuperAdmin) assertCollegeAccess(ctx, course.collegeId);

      // Auto-seed the 10 standard Indian college fee heads if college has none yet
      await ensureStandardFeeHeadsForCollege(db, course.collegeId);

      const [structures, feeHeads, sessions] = await Promise.all([
        db.courseYearFeeStructure.findMany({
          where: {
            collegeId: course.collegeId,
            courseId: course.id,
            ...(sessionId ? { sessionId } : {}),
            ...(yearNumberParam ? { yearNumber: Number(yearNumberParam) } : {}),
          },
          orderBy: [{ yearNumber: "asc" }],
          include: {
            session: { select: { id: true, label: true } },
            items: {
              orderBy: [{ sortOrder: "asc" }, { headName: "asc" }],
              include: {
                feeHead: {
                  select: { id: true, name: true, code: true, frequency: true, eligibilityScope: true, isActive: true },
                },
              },
            },
          },
        }),
        db.feeHead.findMany({
          where: { collegeId: course.collegeId, isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        }),
        db.academicSession.findMany({
          where: { OR: [{ collegeId: course.collegeId }, { collegeId: null }] },
          orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
          select: { id: true, label: true, collegeId: true, status: true, isCurrent: true },
        }),
      ]);

      return NextResponse.json(
        {
          course,
          defaultYears: getEffectiveAcademicYears(course),
          structures,
          feeHeads,
          sessions,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // List all year-wise fee structures for overview tab
    const collegeWhere =
      !isSuperAdmin && ctx.collegeId
        ? { collegeId: ctx.collegeId }
        : requestedCollegeId
          ? { collegeId: requestedCollegeId }
          : {};

    const data = await db.courseYearFeeStructure.findMany({
      where: {
        ...collegeWhere,
        ...(sessionId ? { sessionId } : {}),
      },
      orderBy: [
        { college: { name: "asc" } },
        { course: { name: "asc" } },
        { yearNumber: "asc" },
      ],
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true, durationMonths: true } },
        session: { select: { id: true, label: true } },
        items: { orderBy: [{ sortOrder: "asc" }, { headName: "asc" }] },
      },
    });

    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

async function handleUpsert(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees_structure:write");
    await ensureAccountingMaster2026Schema();
    const body = await req.json();
    const parsed = upsertSchema.parse(body);

    const course = await db.course.findUnique({
      where: { id: parsed.courseId },
      select: { id: true, name: true, code: true, collegeId: true },
    });
    if (!course) {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId || course.collegeId);
    if (course.collegeId !== collegeId) {
      return NextResponse.json({ error: "Course does not belong to selected college." }, { status: 400 });
    }

    const session = await db.academicSession.findFirst({
      where: {
        id: parsed.sessionId,
        OR: [{ collegeId }, { collegeId: null }],
      },
      select: { id: true, label: true },
    });
    if (!session) {
      return NextResponse.json({ error: "Selected academic session does not apply to this college." }, { status: 400 });
    }

    // Load fee heads for snapshot names/codes
    const headIds = Array.from(new Set(parsed.items.map((i) => i.feeHeadId)));
    const heads = await db.feeHead.findMany({
      where: { id: { in: headIds }, collegeId },
    });
    const headMap = new Map(heads.map((h) => [h.id, h]));

    const validItems = parsed.items
      .filter((i) => i.amount > 0 && headMap.has(i.feeHeadId))
      .reduce<Array<{
        feeHeadId: string;
        headName: string;
        headCode: string;
        amount: number;
        frequency: FeeHeadFrequency;
        isOptional: boolean;
        eligibilityScope: string;
        sortOrder: number;
      }>>((acc, item, idx) => {
        if (acc.some((x) => x.feeHeadId === item.feeHeadId)) return acc;
        const h = headMap.get(item.feeHeadId)!;
        acc.push({
          feeHeadId: h.id,
          headName: h.name,
          headCode: h.code,
          amount: Math.round(item.amount * 100) / 100,
          frequency: item.frequency ?? h.frequency,
          isOptional: Boolean(item.isOptional),
          eligibilityScope: item.eligibilityScope ?? h.eligibilityScope ?? "ALL",
          sortOrder: item.sortOrder ?? idx,
        });
        return acc;
      }, []);

    if (validItems.length === 0) {
      return NextResponse.json(
        { error: "Enter an amount greater than ₹0 for at least one valid fee head." },
        { status: 400 }
      );
    }

    const totalAmount =
      Math.round(validItems.reduce((s, i) => s + i.amount, 0) * 100) / 100;
    const yearLabel = formatYearLabel(parsed.yearNumber);

    const saved = await db.$transaction(async (tx) => {
      const struct = await tx.courseYearFeeStructure.upsert({
        where: {
          collegeId_courseId_sessionId_yearNumber_channel: {
            collegeId,
            courseId: course.id,
            sessionId: session.id,
            yearNumber: parsed.yearNumber,
            channel: parsed.channel,
          },
        },
        update: {
          yearLabel,
          totalAmount,
          notes: parsed.notes || null,
          isActive: parsed.isActive ?? true,
        },
        create: {
          collegeId,
          courseId: course.id,
          sessionId: session.id,
          yearNumber: parsed.yearNumber,
          yearLabel,
          channel: parsed.channel,
          totalAmount,
          notes: parsed.notes || null,
          isActive: parsed.isActive ?? true,
        },
      });

      await tx.courseYearFeeItem.deleteMany({ where: { structureId: struct.id } });
      await tx.courseYearFeeItem.createMany({
        data: validItems.map((i) => ({ ...i, structureId: struct.id })),
      });

      return tx.courseYearFeeStructure.findUnique({
        where: { id: struct.id },
        include: {
          session: { select: { id: true, label: true } },
          items: { orderBy: [{ sortOrder: "asc" }, { headName: "asc" }] },
        },
      });
    }, TX_OPTIONS);

    await writeAuditLog({
      ctx,
      collegeId,
      module: "FEE_STRUCTURES",
      action: "SAVE_YEAR_WISE_FEE_STRUCTURE",
      entityType: "CourseYearFeeStructure",
      entityId: saved?.id ?? course.id,
      newValue: {
        courseName: course.name,
        sessionLabel: session.label,
        yearLabel,
        totalAmount,
        headsCount: validItems.length,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: saved,
      message: `${yearLabel} fee structure saved (${validItems.length} heads, Total ₹${totalAmount.toLocaleString("en-IN")}).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  return handleUpsert(req);
}

export async function PUT(req: NextRequest) {
  return handleUpsert(req);
}
