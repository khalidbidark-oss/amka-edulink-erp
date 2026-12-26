import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { courseSchema } from "@/lib/validators/phase1";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("courses:read");
    const { id } = await context.params;
    const course = await db.course.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true } },
        university: { select: { id: true, name: true, code: true } },
        feeStructures: {
          orderBy: { createdAt: "desc" },
          include: { session: true },
        },
      },
    });
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, course.collegeId);
    return NextResponse.json({ data: course });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("courses:write");
    const { id } = await context.params;
    const existing = await db.course.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = courseSchema.partial().parse(body);

    const updated = await db.course.update({
      where: { id },
      data: {
        ...(parsed.universityId !== undefined ? { universityId: parsed.universityId } : {}),
        ...(parsed.department !== undefined ? { department: parsed.department } : {}),
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.level !== undefined ? { level: parsed.level } : {}),
        ...(parsed.durationMonths !== undefined ? { durationMonths: parsed.durationMonths } : {}),
        ...(parsed.totalSeats !== undefined ? { totalSeats: parsed.totalSeats } : {}),
        ...(parsed.eligibility !== undefined ? { eligibility: parsed.eligibility } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description || null } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        university: { select: { id: true, name: true, code: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "COURSES",
      action: "UPDATE",
      entityType: "Course",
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
    const ctx = await requirePermission("courses:write");
    const { id } = await context.params;
    const existing = await db.course.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    const updated = await db.course.update({
      where: { id },
      data: { isActive: false },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "COURSES",
      action: "DEACTIVATE",
      entityType: "Course",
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
