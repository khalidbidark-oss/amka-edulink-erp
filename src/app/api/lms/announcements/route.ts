import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const noticeSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().optional().nullable().or(z.literal("")),
  academicYear: z.coerce.number().int().min(1).max(5).optional().nullable(),
  title: z.string().trim().min(3).max(160),
  message: z.string().trim().min(3).max(1500),
  priority: z.enum(["NORMAL", "IMPORTANT", "URGENT"]).default("NORMAL"),
  attachmentUrl: z.string().trim().max(400).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.lmsAnnouncement.findMany({
      where: baseWhere,
      orderBy: { createdAt: "desc" },
      include: { college: { select: { name: true, code: true } }, course: { select: { name: true } } },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:manage");
    const parsed = noticeSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const created = await db.lmsAnnouncement.create({
      data: {
        collegeId,
        courseId: parsed.courseId || null,
        academicYear: parsed.academicYear ?? null,
        title: parsed.title,
        message: parsed.message,
        priority: parsed.priority,
        attachmentUrl: parsed.attachmentUrl || null,
        createdById: ctx.userId,
      },
    });
    await writeAuditLog({
      ctx,
      collegeId,
      module: "LMS",
      action: "CREATE_ANNOUNCEMENT",
      entityType: "LmsAnnouncement",
      entityId: created.id,
      newValue: { title: created.title, priority: created.priority },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ data: created, message: "Notice posted!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete notices." }, { status: 403 });
    }
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    await db.lmsAnnouncement.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
