import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("fees_structure:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete year-wise fee structures." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.courseYearFeeStructure.findUnique({
      where: { id },
      include: { course: { select: { name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Year fee structure not found." }, { status: 404 });
    }

    await db.courseYearFeeStructure.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "FEE_STRUCTURES",
      action: "DELETE_YEAR_WISE_FEE_STRUCTURE",
      entityType: "CourseYearFeeStructure",
      entityId: id,
      oldValue: {
        courseName: existing.course.name,
        yearLabel: existing.yearLabel,
        totalAmount: Number(existing.totalAmount),
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Deleted ${existing.yearLabel} fee structure for ${existing.course.name}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
