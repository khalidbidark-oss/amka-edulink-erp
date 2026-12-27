import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchSubjectSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(24).optional(),
  name: z.string().trim().min(2).max(140).optional(),
  academicYear: z.coerce.number().int().min(1).max(5).optional(),
  subjectType: z.enum(["THEORY", "PRACTICAL", "CLINICAL", "BOTH"]).optional(),
  weeklyHoursTarget: z.coerce.number().int().min(1).max(40).optional(),
  teacherId: z.string().trim().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("timetable:write");
    const { id } = await context.params;
    const existing = await db.subject.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchSubjectSchema.parse(await req.json());
    const updated = await db.subject.update({
      where: { id },
      data: {
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.academicYear !== undefined
          ? { academicYear: parsed.academicYear, semester: parsed.academicYear * 2 - 1 }
          : {}),
        ...(parsed.subjectType !== undefined ? { subjectType: parsed.subjectType } : {}),
        ...(parsed.weeklyHoursTarget !== undefined
          ? { weeklyHoursTarget: parsed.weeklyHoursTarget }
          : {}),
        ...(parsed.teacherId !== undefined ? { teacherId: parsed.teacherId || null } : {}),
      },
      include: {
        course: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TIMETABLE",
      action: "UPDATE_SUBJECT",
      entityType: "Subject",
      entityId: id,
      oldValue: existing,
      newValue: updated,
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
    const ctx = await requirePermission("timetable:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete subjects." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.subject.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Subject not found." }, { status: 404 });

    await db.subject.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TIMETABLE",
      action: "DELETE_SUBJECT",
      entityType: "Subject",
      entityId: id,
      oldValue: existing,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
