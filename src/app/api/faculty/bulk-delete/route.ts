import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const schema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(100),
  force: z.boolean().optional().default(false),
  reason: z.string().trim().max(240).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can bulk delete faculty." },
        { status: 403 }
      );
    }

    const parsed = schema.parse(await req.json());
    if (parsed.force && (!parsed.reason || parsed.reason.trim().length < 3)) {
      return NextResponse.json(
        { error: "Mandatory reason required for Force Bulk Delete." },
        { status: 400 }
      );
    }

    const ipAddress = await getRequestIp();
    let deletedCount = 0;
    let skippedLinked = 0;

    for (const id of Array.from(new Set(parsed.ids))) {
      const existing = await db.staffProfile.findUnique({
        where: { id },
        include: {
          _count: { select: { payslips: true, timetableSlots: true, staffAttendance: true } },
        },
      });
      if (!existing) continue;
      const hasHistory =
        existing._count.payslips > 0 ||
        existing._count.timetableSlots > 0 ||
        existing._count.staffAttendance > 0;
      if (hasHistory && !parsed.force) {
        skippedLinked += 1;
        continue;
      }

      await db.$transaction(async (tx) => {
        await tx.auditLog.create({
          data: {
            collegeId: existing.collegeId,
            actorUserId: ctx.userId,
            actorEmail: ctx.email,
            actorRole: ctx.role,
            module: "FACULTY",
            action: "BULK_DELETE_FACULTY",
            entityType: "StaffProfile",
            entityId: id,
            oldValue: {
              employeeCode: existing.employeeCode,
              fullName: existing.fullName,
            } as Prisma.InputJsonValue,
            newValue: { deleted: true, reason: parsed.reason || null } as Prisma.InputJsonValue,
            ipAddress,
          },
        });
        await tx.staffProfile.delete({ where: { id } });
      });
      deletedCount += 1;
    }

    return NextResponse.json({
      success: true,
      deletedCount,
      skippedLinked,
      message:
        skippedLinked > 0
          ? `Deleted ${deletedCount} faculty member(s). Skipped ${skippedLinked} with payroll/timetable history.`
          : `Deleted ${deletedCount} faculty member(s).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
