import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { cleanupOrDeleteStudentInTx, TX_OPTIONS } from "@/lib/student-cleanup";

export const dynamic = "force-dynamic";

const schema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(200),
  mode: z.enum(["only", "with_student"]).default("only"),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:write");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can bulk delete applications." },
        { status: 403 }
      );
    }

    const parsed = schema.parse(await req.json());
    const ids = Array.from(new Set(parsed.ids));
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const apps = await tx.application.findMany({
        where: { id: { in: ids } },
        include: { student: { select: { id: true, enrollmentNo: true } } },
      });
      if (apps.length === 0) return { deletedCount: 0, keptStudents: 0 };

      let keptStudents = 0;
      for (const app of apps) {
        if (app.student) {
          if (parsed.mode === "with_student") {
            await cleanupOrDeleteStudentInTx(tx, {
              studentId: app.student.id,
              mode: "force_delete",
              reason: parsed.reason || `Bulk deleted with ${app.applicationNo}`,
              actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
              ipAddress,
            });
          } else {
            await tx.student.update({
              where: { id: app.student.id },
              data: { applicationId: null },
            });
            keptStudents += 1;
          }
        }
      }

      await tx.auditLog.create({
        data: {
          collegeId: null,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "ADMISSIONS",
          action: "BULK_DELETE_APPLICATIONS",
          entityType: "Application",
          entityId: `bulk:${apps.length}`,
          oldValue: {
            count: apps.length,
            mode: parsed.mode,
            apps: apps.map((a) => ({
              id: a.id,
              applicationNo: a.applicationNo,
              applicantName: a.applicantName,
              status: a.status,
            })),
          } as Prisma.InputJsonValue,
          newValue: { deleted: true, reason: parsed.reason || null } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      const del = await tx.application.deleteMany({
        where: { id: { in: apps.map((a) => a.id) } },
      });
      return { deletedCount: del.count, keptStudents };
    }, TX_OPTIONS);

    return NextResponse.json({
      success: true,
      ...result,
      message:
        result.keptStudents > 0
          ? `Deleted ${result.deletedCount} application(s). ${result.keptStudents} enrolled student(s) kept intact.`
          : `Deleted ${result.deletedCount} application(s).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
