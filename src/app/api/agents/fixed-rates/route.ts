import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureThreeLedgerAgent2026Schema, toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const createFixedRateSchema = z.object({
  agentId: z.string().trim().optional().nullable(),
  collegeId: z.string().trim().optional().nullable(),
  academicSessionId: z.string().trim().optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  masterCourseId: z.string().trim().min(1, "Master Course is required"),
  year1FixedRateInr: z.coerce.number().min(0, "1st Year Fixed Rate must be >= 0"),
  subsequentYearRateInr: z.coerce.number().min(0).optional().nullable(),
  totalPackageRateInr: z.coerce.number().min(0).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  try {
    await requirePermission("agents:read");
    await ensureThreeLedgerAgent2026Schema();

    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agentId")?.trim() || undefined;
    const collegeId = searchParams.get("collegeId")?.trim() || undefined;
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;
    const department = searchParams.get("department")?.trim() || undefined;

    const where: Record<string, unknown> = {};
    if (agentId === "GLOBAL") {
      where.agentId = null;
    } else if (agentId) {
      where.agentId = agentId;
    }
    if (collegeId === "ANY") {
      where.collegeId = null;
    } else if (collegeId) {
      where.collegeId = collegeId;
    }
    if (sessionId) {
      where.academicSessionId = sessionId;
    }
    if (department) {
      where.department = department;
    }

    const [rates, agents] = await Promise.all([
      db.agentCourseFixedRate.findMany({
        where,
        include: {
          agent: {
            select: {
              id: true,
              agentCode: true,
              agencyName: true,
              user: { select: { fullName: true } },
            },
          },
          college: { select: { id: true, name: true, code: true } },
          academicSession: { select: { id: true, label: true, isCurrent: true } },
          masterCourse: {
            select: {
              id: true,
              name: true,
              code: true,
              department: true,
              level: true,
              durationYears: true,
            },
          },
        },
        orderBy: [{ agentId: "asc" }, { masterCourse: { department: "asc" } }, { masterCourse: { name: "asc" } }],
      }),
      db.agentProfile.findMany({
        select: {
          id: true,
          agentCode: true,
          agencyName: true,
          status: true,
          user: { select: { fullName: true } },
        },
        orderBy: { agentCode: "asc" },
      }),
    ]);

    return NextResponse.json(
      {
        rates: rates.map((r) => ({
          id: r.id,
          agentId: r.agentId,
          agentLabel: r.agent
            ? `${r.agent.agencyName} (${r.agent.agentCode})`
            : "Global Default (All Agents)",
          collegeId: null,
          collegeLabel: "AMKA EduLink",
          organizationLabel: "AMKA EduLink",
          academicSessionId: r.academicSessionId,
          sessionLabel: r.academicSession?.label ?? "All Sessions",
          department: r.department || r.masterCourse.department,
          masterCourseId: r.masterCourseId,
          courseName: r.masterCourse.name,
          courseCode: r.masterCourse.code,
          durationYears: r.masterCourse.durationYears,
          year1FixedRateInr: toNum(r.year1FixedRateInr),
          subsequentYearRateInr:
            r.subsequentYearRateInr !== null ? toNum(r.subsequentYearRateInr) : null,
          totalPackageRateInr:
            r.totalPackageRateInr !== null ? toNum(r.totalPackageRateInr) : null,
          remarks: r.remarks,
          isActive: r.isActive,
          updatedAt: r.updatedAt,
        })),
        agents: agents.map((a) => ({
          id: a.id,
          agentCode: a.agentCode,
          agencyName: a.agencyName,
          agentName: a.user.fullName,
          status: a.status,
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
    await ensureThreeLedgerAgent2026Schema();

    const parsed = createFixedRateSchema.parse(await req.json());
    const agentId = parsed.agentId || null;
    const collegeId = null; // Strictly Course-Wise under AMKA EduLink
    const academicSessionId = parsed.academicSessionId || null;

    const course = await db.masterCourse.findUnique({
      where: { id: parsed.masterCourseId },
      select: { id: true, name: true, code: true, department: true },
    });
    if (!course) {
      return NextResponse.json({ error: "Selected Master Course not found." }, { status: 404 });
    }

    const existing = await db.agentCourseFixedRate.findFirst({
      where: {
        agentId,
        collegeId,
        academicSessionId,
        masterCourseId: parsed.masterCourseId,
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "A fixed rate for this Agent + College + Session + Course combination already exists." },
        { status: 409 }
      );
    }

    const created = await db.agentCourseFixedRate.create({
      data: {
        agentId,
        collegeId,
        academicSessionId,
        department: parsed.department || course.department,
        masterCourseId: parsed.masterCourseId,
        year1FixedRateInr: parsed.year1FixedRateInr,
        subsequentYearRateInr: parsed.subsequentYearRateInr ?? null,
        totalPackageRateInr: parsed.totalPackageRateInr ?? null,
        remarks: parsed.remarks || null,
        isActive: parsed.isActive,
        createdBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "CREATE_AGENT_FIXED_RATE",
      entityType: "AgentCourseFixedRate",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: {
        agentId,
        masterCourseId: course.id,
        courseName: course.name,
        year1FixedRateInr: parsed.year1FixedRateInr,
      },
    });

    return NextResponse.json({ rate: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
