import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchExamSchema = z.object({
  name: z.string().trim().min(3).max(140).optional(),
  examType: z
    .enum([
      "INTERNAL_ASSESSMENT",
      "MODEL_PRE_UNIVERSITY",
      "PRACTICAL_CLINICAL",
      "UNIVERSITY_ANNUAL",
      "SUPPLEMENTARY",
    ])
    .optional(),
  academicYear: z.coerce.number().int().min(1).max(5).optional(),
  startDate: z.string().trim().optional().nullable().or(z.literal("")),
  endDate: z.string().trim().optional().nullable().or(z.literal("")),
  minAttendanceTheoryPct: z.coerce.number().min(0).max(100).optional(),
  minAttendancePracticalPct: z.coerce.number().min(0).max(100).optional(),
  requireFeeClearance: z.boolean().optional(),
  status: z.enum(["DRAFT", "SCHEDULED", "MARKS_ENTRY"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:manage");
    const { id } = await context.params;
    const existing = await db.exam.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchExamSchema.parse(await req.json());
    const updated = await db.exam.update({
      where: { id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.examType !== undefined ? { examType: parsed.examType } : {}),
        ...(parsed.academicYear !== undefined ? { academicYear: parsed.academicYear } : {}),
        ...(parsed.startDate !== undefined
          ? { startDate: parsed.startDate ? new Date(`${parsed.startDate}T00:00:00.000Z`) : null }
          : {}),
        ...(parsed.endDate !== undefined
          ? { endDate: parsed.endDate ? new Date(`${parsed.endDate}T00:00:00.000Z`) : null }
          : {}),
        ...(parsed.minAttendanceTheoryPct !== undefined
          ? { minAttendanceTheoryPct: parsed.minAttendanceTheoryPct }
          : {}),
        ...(parsed.minAttendancePracticalPct !== undefined
          ? { minAttendancePracticalPct: parsed.minAttendancePracticalPct }
          : {}),
        ...(parsed.requireFeeClearance !== undefined
          ? { requireFeeClearance: parsed.requireFeeClearance }
          : {}),
        ...(parsed.status !== undefined && !existing.isLocked ? { status: parsed.status } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "EXAMS",
      action: "UPDATE_EXAM_CYCLE",
      entityType: "Exam",
      entityId: id,
      newValue: updated,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: "Exam cycle updated!" });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete exam cycles." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.exam.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Exam not found." }, { status: 404 });

    await db.exam.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "EXAMS",
      action: "DELETE_EXAM_CYCLE",
      entityType: "Exam",
      entityId: id,
      oldValue: { name: existing.name },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
