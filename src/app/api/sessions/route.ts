import { NextRequest, NextResponse } from "next/server";
import { SessionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { sessionSchema } from "@/lib/validators/phase1";

export const dynamic = "force-dynamic";

const STATUS_RANK: Record<SessionStatus, number> = {
  CURRENT: 0,
  UPCOMING: 1,
  COMPLETED: 2,
  ARCHIVED: 3,
};

function sortSessions<T extends { status: SessionStatus; startDate: Date }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const rankDiff = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    if (a.status === SessionStatus.UPCOMING) {
      return a.startDate.getTime() - b.startDate.getTime();
    }
    return b.startDate.getTime() - a.startDate.getTime();
  });
}

function inferStatusFromDates(startDate: Date, endDate: Date, isCurrent: boolean): SessionStatus {
  if (isCurrent) return SessionStatus.CURRENT;
  const now = new Date();
  if (startDate > now) return SessionStatus.UPCOMING;
  if (endDate < now) return SessionStatus.COMPLETED;
  return SessionStatus.UPCOMING;
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("sessions:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { searchParams } = req.nextUrl;
    const requestedCollegeId = searchParams.get("collegeId")?.trim() || null;
    const scopeFilter = searchParams.get("scope")?.trim() || "";
    const statusFilter = searchParams.get("status")?.trim() || "";
    const search = (searchParams.get("search") ?? "").trim();
    const all = searchParams.get("all") === "true";

    // Build tenant-aware WHERE that ALWAYS includes Global (collegeId: null) sessions
    const collegeScopeWhere = (() => {
      if (scopeFilter === "GLOBAL") return { collegeId: null };
      if (!isSuperAdmin && ctx.collegeId) {
        return { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] };
      }
      if (requestedCollegeId) {
        return { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] };
      }
      return {};
    })();

    const where = {
      ...collegeScopeWhere,
      ...(statusFilter && statusFilter in SessionStatus
        ? { status: statusFilter as SessionStatus }
        : {}),
      ...(search ? { label: { contains: search, mode: "insensitive" as const } } : {}),
    };

    const rows = await db.academicSession.findMany({
      where,
      include: {
        college: { select: { id: true, name: true, code: true } },
        _count: {
          select: {
            students: true,
            feeStructures: true,
            applications: true,
            exams: true,
          },
        },
      },
    });

    const sorted = sortSessions(rows);

    if (all) {
      return NextResponse.json(
        { data: sorted, total: sorted.length },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // KPI summaries across ALL visible sessions (ignoring search/status filter)
    const kpiRows = await db.academicSession.findMany({
      where:
        !isSuperAdmin && ctx.collegeId
          ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
          : {},
      select: {
        id: true,
        label: true,
        status: true,
        isCurrent: true,
        admissionsOpen: true,
        collegeId: true,
        _count: { select: { students: true } },
      },
    });

    const currentSessions = kpiRows.filter(
      (r) => r.status === SessionStatus.CURRENT || r.isCurrent
    );
    const admissionsOpenLabels = Array.from(
      new Set(kpiRows.filter((r) => r.admissionsOpen).map((r) => r.label))
    );
    const studentsInCurrentSession = currentSessions.reduce(
      (sum, r) => sum + r._count.students,
      0
    );

    return NextResponse.json(
      {
        data: sorted,
        summary: {
          currentLabel: currentSessions[0]?.label ?? "Not Set",
          currentLabels: Array.from(new Set(currentSessions.map((c) => c.label))),
          admissionsOpenLabels,
          totalSessions: kpiRows.length,
          studentsInCurrentSession,
        },
        pagination: {
          page: 1,
          limit: sorted.length || 50,
          total: sorted.length,
          totalPages: 1,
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
    const ctx = await requirePermission("sessions:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const body = await req.json();
    const parsed = sessionSchema.parse(body);

    // Global (collegeId: null) is the default for SUPER_ADMIN
    const rawCollegeId =
      parsed.collegeId && parsed.collegeId.trim() !== "" && parsed.collegeId !== "GLOBAL"
        ? parsed.collegeId.trim()
        : null;
    const collegeId = isSuperAdmin ? rawCollegeId : ctx.collegeId;

    if (!isSuperAdmin && !collegeId) {
      return NextResponse.json(
        { error: "Only Super Admin can create global sessions." },
        { status: 403 }
      );
    }

    const startDate = new Date(`${parsed.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${parsed.endDate}T00:00:00.000Z`);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      return NextResponse.json(
        { error: "End date must be after start date." },
        { status: 400 }
      );
    }

    // Prevent duplicate global or per-college label cleanly
    const duplicate = await db.academicSession.findFirst({
      where: {
        label: { equals: parsed.label, mode: "insensitive" },
        collegeId,
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        {
          error: collegeId
            ? `Session "${parsed.label}" already exists for this college.`
            : `Global session "${parsed.label}" already exists for All Affiliated Colleges.`,
        },
        { status: 409 }
      );
    }

    const finalStatus: SessionStatus =
      parsed.status ??
      inferStatusFromDates(startDate, endDate, Boolean(parsed.isCurrent));
    const isCurrent = finalStatus === SessionStatus.CURRENT || Boolean(parsed.isCurrent);
    const normalizedStatus = isCurrent ? SessionStatus.CURRENT : finalStatus;

    const admStart = parsed.admissionStartDate
      ? new Date(`${parsed.admissionStartDate}T00:00:00.000Z`)
      : null;
    const admEnd = parsed.admissionEndDate
      ? new Date(`${parsed.admissionEndDate}T00:00:00.000Z`)
      : null;

    const created = await db.$transaction(async (tx) => {
      if (isCurrent) {
        // Safely demote previously CURRENT sessions in same scope without touching future UPCOMING sessions!
        const prevCurrents = await tx.academicSession.findMany({
          where: { collegeId, OR: [{ isCurrent: true }, { status: SessionStatus.CURRENT }] },
          select: { id: true, startDate: true, endDate: true },
        });
        const now = new Date();
        for (const prev of prevCurrents) {
          const nextStatus =
            prev.startDate > now
              ? SessionStatus.UPCOMING
              : SessionStatus.COMPLETED;
          await tx.academicSession.update({
            where: { id: prev.id },
            data: { isCurrent: false, status: nextStatus },
          });
        }
      }

      return tx.academicSession.create({
        data: {
          collegeId,
          label: parsed.label,
          startDate,
          endDate,
          status: normalizedStatus,
          isCurrent,
          admissionsOpen: parsed.admissionsOpen ?? false,
          admissionStartDate: admStart && !Number.isNaN(admStart.getTime()) ? admStart : null,
          admissionEndDate: admEnd && !Number.isNaN(admEnd.getTime()) ? admEnd : null,
          notes: parsed.notes?.trim() || null,
          isActive: normalizedStatus !== SessionStatus.ARCHIVED,
        },
        include: {
          college: { select: { id: true, name: true, code: true } },
          _count: {
            select: { students: true, feeStructures: true, applications: true, exams: true },
          },
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "SESSIONS",
      action: "CREATE",
      entityType: "AcademicSession",
      entityId: created.id,
      newValue: {
        label: created.label,
        scope: collegeId ? created.college?.name : "GLOBAL",
        status: created.status,
        admissionsOpen: created.admissionsOpen,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
