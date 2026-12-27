import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("lms:manage");
    const { id } = await context.params;
    const body = await req.json();
    const updated = await db.studyMaterial.update({
      where: { id },
      data: {
        ...(typeof body.isPublished === "boolean" ? { isPublished: body.isPublished } : {}),
        ...(body.title ? { title: String(body.title).trim() } : {}),
      },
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
    const ctx = await requirePermission("lms:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete study materials." }, { status: 403 });
    }
    const { id } = await context.params;
    const existing = await db.studyMaterial.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });
    await db.studyMaterial.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "LMS",
      action: "DELETE_MATERIAL",
      entityType: "StudyMaterial",
      entityId: id,
      oldValue: { title: existing.title },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
