import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const createExamCycleSchema = z.object({
  collegeId: z.string().trim().min(1).optional(),
  courseId: z.string().trim().min(1, "Course is required"),
  sessionId: z.string().trim().min(1, "Academic session is required"),
  name: z.string().trim().min(3, "Exam name is required").max(140),
  examType: z
    .enum([
      "INTERNAL_ASSESSMENT",
      "MODEL_PRE_UNIVERSITY",
      "PRACTICAL_CLINICAL",
      "UNIVERSITY_ANNUAL",
      "SUPPLEMENTARY",
    ])
    .default("INTERNAL_ASSESSMENT"),
  academicYear: z.coerce.number().int().min(1).max(5).default(1),
  startDate: z.string().trim().optional().nullable().or(z.literal("")),
  endDate: z.string().trim().optional().nullable().or(z.literal("")),
  minAttendanceTheoryPct: z.coerce.number().min(0).max(100).default(75),
  minAttendancePracticalPct: z.coerce.number().min(0).max(100).default(80),
  requireFeeClearance: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:read");
    const sp = req.nextUrl.searchParams;
    const baseWhere = buildCollegeWhere(ctx, sp.get("collegeId"));
    const sessionId = sp.get("sessionId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const yearRaw = sp.get("academicYear")?.trim();
    const academicYear = yearRaw ? Number(yearRaw) : null;

    const data = await db.exam.findMany({
      where: {
        ...baseWhere,
        ...(sessionId ? { sessionId } : {}),
        ...(courseId ? { courseId } : {}),
        ...(academicYear && Number.isFinite(academicYear) ? { academicYear } : {}),
        ...(ctx.role === "STUDENT" ? { isPublished: true } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, name: true, durationMonths: true } },
        session: { select: { id: true, label: true } },
        schedules: {
          orderBy: { examDate: "asc" },
          include: {
            subject: { select: { id: true, code: true, name: true, subjectType: true } },
            room: { select: { id: true, roomCode: true, roomName: true } },
            invigilatorFaculty: { select: { id: true, fullName: true, designation: true } },
            _count: { select: { marks: true } },
          },
        },
        admitCards: {
          where: ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {},
          orderBy: { issuedAt: "desc" },
          include: {
            student: { select: { id: true, fullName: true, enrollmentNo: true, phone: true } },
          },
        },
        results: {
          where: ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {},
          orderBy: [{ classRank: "asc" }, { percentage: "desc" }],
          include: {
            student: { select: { id: true, fullName: true, enrollmentNo: true, phone: true } },
          },
        },
      },
    });

    const activeCycles = data.length;
    const hallTicketsIssued = data.reduce(
      (sum, e) =>
        sum +
        e.admitCards.filter(
          (a) => a.eligibilityStatus === "ELIGIBLE" || a.eligibilityStatus === "CONDONED_BY_SUPER_ADMIN"
        ).length,
      0
    );
    const publishedResultsCount = data.reduce((sum, e) => sum + e.results.length, 0);
    const passedResultsCount = data.reduce(
      (sum, e) => sum + e.results.filter((r) => r.resultStatus === "PASS").length,
      0
    );
    const activeBacklogs = data.reduce(
      (sum, e) => sum + e.results.reduce((s, r) => s + Number(r.backlogCount || 0), 0),
      0
    );
    const overallPassPct =
      publishedResultsCount > 0
        ? Math.round((passedResultsCount / publishedResultsCount) * 1000) / 10
        : 0;

    return NextResponse.json(
      {
        data,
        kpis: {
          activeCycles,
          hallTicketsIssued,
          publishedResultsCount,
          overallPassPct,
          activeBacklogs,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:manage");
    const parsed = createExamCycleSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const [course, session] = await Promise.all([
      db.course.findFirst({ where: { id: parsed.courseId, collegeId } }),
      db.academicSession.findFirst({
        where: { id: parsed.sessionId, OR: [{ collegeId }, { collegeId: null }] },
      }),
    ]);
    if (!course) {
      return NextResponse.json({ error: "Course does not belong to this college." }, { status: 400 });
    }
    if (!session) {
      return NextResponse.json({ error: "Academic session not found." }, { status: 400 });
    }

    const created = await db.exam.create({
      data: {
        collegeId,
        courseId: course.id,
        sessionId: session.id,
        name: parsed.name,
        examType: parsed.examType,
        academicYear: parsed.academicYear,
        startDate: parsed.startDate ? new Date(`${parsed.startDate}T00:00:00.000Z`) : null,
        endDate: parsed.endDate ? new Date(`${parsed.endDate}T00:00:00.000Z`) : null,
        minAttendanceTheoryPct: parsed.minAttendanceTheoryPct,
        minAttendancePracticalPct: parsed.minAttendancePracticalPct,
        requireFeeClearance: parsed.requireFeeClearance,
        status: "DRAFT",
        createdById: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "EXAMS",
      action: "CREATE_EXAM_CYCLE",
      entityType: "Exam",
      entityId: created.id,
      newValue: { name: created.name, examType: created.examType, academicYear: created.academicYear },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: "Exam cycle created!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
