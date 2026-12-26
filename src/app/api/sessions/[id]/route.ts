import { NextRequest, NextResponse } from "next/server";
import { SessionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { sessionSchema } from "@/lib/validators/phase1";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("sessions:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const existing = await db.academicSession.findUnique({
      where: { id },
      include: { college: { select: { id: true, name: true, code: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Academic session not found" }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const body = await req.json();
    const parsed = sessionSchema.partial().parse(body);

    // Resolve updated scope (SUPER_ADMIN can convert college-specific <-> Global null!)
    let nextCollegeId = existing.collegeId;
    if (isSuperAdmin && parsed.collegeId !== undefined) {
      nextCollegeId =
        parsed.collegeId && parsed.collegeId.trim() !== "" && parsed.collegeId !== "GLOBAL"
          ? parsed.collegeId.trim()
          : null;
    }

    const nextLabel = parsed.label !== undefined ? parsed.label.trim() : existing.label;

    // Duplicate label check when scope or label changes
    if (nextCollegeId !== existing.collegeId || nextLabel.toLowerCase() !== existing.label.toLowerCase()) {
      const dup = await db.academicSession.findFirst({
        where: {
          id: { not: id },
          collegeId: nextCollegeId,
          label: { equals: nextLabel, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json(
          {
            error: nextCollegeId
              ? `Session "${nextLabel}" already exists for that college.`
              : `A Global session named "${nextLabel}" already exists.`,
          },
          { status: 409 }
        );
      }
    }

    const nextStart = parsed.startDate ? new Date(`${parsed.startDate}T00:00:00.000Z`) : existing.startDate;
    const nextEnd = parsed.endDate ? new Date(`${parsed.endDate}T00:00:00.000Z`) : existing.endDate;
    if (nextEnd <= nextStart) {
      return NextResponse.json(
        { error: "End date must be after start date." },
        { status: 400 }
      );
    }

    // Resolve lifecycle status cleanly without falsely archiving future UPCOMING sessions
    let nextStatus = existing.status;
    let nextIsCurrent = existing.isCurrent;
    if (parsed.status !== undefined) {
      nextStatus = parsed.status;
      nextIsCurrent = parsed.status === SessionStatus.CURRENT;
    } else if (parsed.isCurrent === true) {
      nextStatus = SessionStatus.CURRENT;
      nextIsCurrent = true;
    } else if (parsed.isCurrent === false && existing.isCurrent) {
      const now = new Date();
      nextIsCurrent = false;
      nextStatus = nextStart > now ? SessionStatus.UPCOMING : SessionStatus.COMPLETED;
    }

    const admStart =
      parsed.admissionStartDate === undefined
        ? existing.admissionStartDate
        : parsed.admissionStartDate
          ? new Date(`${parsed.admissionStartDate}T00:00:00.000Z`)
          : null;
    const admEnd =
      parsed.admissionEndDate === undefined
        ? existing.admissionEndDate
        : parsed.admissionEndDate
          ? new Date(`${parsed.admissionEndDate}T00:00:00.000Z`)
          : null;

    const updated = await db.$transaction(async (tx) => {
      if (nextIsCurrent) {
        const prevCurrents = await tx.academicSession.findMany({
          where: {
            id: { not: id },
            collegeId: nextCollegeId,
            OR: [{ isCurrent: true }, { status: SessionStatus.CURRENT }],
          },
          select: { id: true, startDate: true, endDate: true },
        });
        const now = new Date();
        for (const prev of prevCurrents) {
          // NEVER falsely archive future UPCOMING sessions!
          const demotedStatus =
            prev.startDate > now ? SessionStatus.UPCOMING : SessionStatus.COMPLETED;
          await tx.academicSession.update({
            where: { id: prev.id },
            data: { isCurrent: false, status: demotedStatus },
          });
        }
      }

      return tx.academicSession.update({
        where: { id },
        data: {
          collegeId: nextCollegeId,
          label: nextLabel,
          startDate: nextStart,
          endDate: nextEnd,
          status: nextStatus,
          isCurrent: nextIsCurrent,
          admissionsOpen:
            parsed.admissionsOpen !== undefined
              ? parsed.admissionsOpen
              : existing.admissionsOpen,
          admissionStartDate: admStart && !Number.isNaN(admStart.getTime()) ? admStart : null,
          admissionEndDate: admEnd && !Number.isNaN(admEnd.getTime()) ? admEnd : null,
          notes:
            parsed.notes !== undefined ? parsed.notes?.trim() || null : existing.notes,
          isActive: nextStatus !== SessionStatus.ARCHIVED,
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
      collegeId: nextCollegeId,
      module: "SESSIONS",
      action: "UPDATE",
      entityType: "AcademicSession",
      entityId: id,
      oldValue: {
        label: existing.label,
        scope: existing.collegeId ? existing.college?.name : "GLOBAL",
        status: existing.status,
        admissionsOpen: existing.admissionsOpen,
      },
      newValue: {
        label: updated.label,
        scope: updated.collegeId ? updated.college?.name : "GLOBAL",
        status: updated.status,
        admissionsOpen: updated.admissionsOpen,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("sessions:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const existing = await db.academicSession.findUnique({
      where: { id },
      include: {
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
    if (!existing) {
      return NextResponse.json({ error: "Academic session not found" }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const { students, feeStructures, applications, exams } = existing._count;
    if (students > 0 || feeStructures > 0 || applications > 0 || exams > 0) {
      const reasons: string[] = [];
      if (students > 0) reasons.push(`${students} enrolled student(s)`);
      if (feeStructures > 0) reasons.push(`${feeStructures} fee plan(s)`);
      if (applications > 0) reasons.push(`${applications} application(s)`);
      if (exams > 0) reasons.push(`${exams} exam(s)`);
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.label}" because it is linked to ${reasons.join(", ")}. Archive it instead to keep all records safe.`,
          canArchive: true,
        },
        { status: 409 }
      );
    }

    await db.academicSession.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "SESSIONS",
      action: "DELETE",
      entityType: "AcademicSession",
      entityId: id,
      oldValue: { label: existing.label, collegeId: existing.collegeId, status: existing.status },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
