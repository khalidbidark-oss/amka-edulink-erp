import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const unlockSchema = z.object({
  reason: z.string().trim().min(5, "Reason is required to unlock published marks").max(400),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can unlock published marks." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const parsed = unlockSchema.parse(await req.json());
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found." }, { status: 404 });

    const updated = await db.exam.update({
      where: { id },
      data: { isLocked: false, status: "MARKS_ENTRY" },
    });

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "EXAM_UNLOCKED_BY_SUPER_ADMIN",
      entityType: "Exam",
      entityId: id,
      newValue: { reason: parsed.reason },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: updated,
      message: "Exam unlocked for marks correction. Re-publish once finished.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
