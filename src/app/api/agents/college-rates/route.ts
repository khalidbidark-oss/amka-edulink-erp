import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureThreeLedgerAgent2026Schema, toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const createCollegeRateSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  masterCourseId: z.string().trim().min(1, "Master Course is required"),
  academicSessionId: z.string().trim().optional().nullable(),
  agreedCollegeRateInr: z.coerce.number().min(0, "Agreed College Rate must be >= 0"),
  subsequentYearCollegeRateInr: z.coerce.number().min(0).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    if (!["SUPER_ADMIN", "ACCOUNTANT", "COLLEGE_ADMIN"].includes(String(ctx.role).toUpperCase())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureThreeLedgerAgent2026Schema();

    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get("collegeId")?.trim() || undefined;
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;

    const rates = await db.collegeCourseAgreedRate.findMany({
      where: {
        ...(collegeId ? { collegeId } : {}),
        ...(sessionId ? { academicSessionId: sessionId } : {}),
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        masterCourse: { select: { id: true, name: true, code: true, department: true } },
        academicSession: { select: { id: true, label: true } },
      },
      orderBy: [{ college: { name: "asc" } }, { masterCourse: { name: "asc" } }],
    });

    return NextResponse.json(
      {
        rates: rates.map((r) => ({
          id: r.id,
          collegeId: r.collegeId,
          collegeLabel: `${r.college.name} (${r.college.code})`,
          masterCourseId: r.masterCourseId,
          department: r.masterCourse.department,
          courseName: r.masterCourse.name,
          courseCode: r.masterCourse.code,
          academicSessionId: r.academicSessionId,
          sessionLabel: r.academicSession?.label ?? "All Sessions",
          agreedCollegeRateInr: toNum(r.agreedCollegeRateInr),
          subsequentYearCollegeRateInr:
            r.subsequentYearCollegeRateInr !== null ? toNum(r.subsequentYearCollegeRateInr) : null,
          remarks: r.remarks,
          isActive: r.isActive,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:manage");
    if (!["SUPER_ADMIN", "ACCOUNTANT"].includes(String(ctx.role).toUpperCase())) {
      return NextResponse.json(
        { error: "Only Super Admin or Accountant can configure College payout rates." },
        { status: 403 }
      );
    }
    await ensureThreeLedgerAgent2026Schema();

    const parsed = createCollegeRateSchema.parse(await req.json());
    const academicSessionId = parsed.academicSessionId || null;

    const existing = await db.collegeCourseAgreedRate.findFirst({
      where: {
        collegeId: parsed.collegeId,
        masterCourseId: parsed.masterCourseId,
        academicSessionId,
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "A College payout rate for this College + Course + Session already exists." },
        { status: 409 }
      );
    }

    const created = await db.collegeCourseAgreedRate.create({
      data: {
        collegeId: parsed.collegeId,
        masterCourseId: parsed.masterCourseId,
        academicSessionId,
        agreedCollegeRateInr: parsed.agreedCollegeRateInr,
        subsequentYearCollegeRateInr: parsed.subsequentYearCollegeRateInr ?? null,
        remarks: parsed.remarks || null,
        isActive: true,
        createdBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "CREATE_COLLEGE_AGREED_RATE",
      entityType: "CollegeCourseAgreedRate",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: parsed,
    });

    return NextResponse.json({ rate: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
