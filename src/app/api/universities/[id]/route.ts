import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { universitySchema } from "@/lib/validators/phase1";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("universities:write");
    const { id } = await context.params;
    const existing = await db.university.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "University not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = universitySchema.partial().parse(body);

    const updated = await db.university.update({
      where: { id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
        ...(parsed.state !== undefined ? { state: parsed.state } : {}),
        ...(parsed.website !== undefined ? { website: parsed.website || null } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "UNIVERSITIES",
      action: "UPDATE",
      entityType: "University",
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
    const ctx = await requirePermission("universities:write");
    const { id } = await context.params;
    const existing = await db.university.findUnique({
      where: { id },
      include: { _count: { select: { colleges: true, courses: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "University not found" }, { status: 404 });
    }
    if (existing._count.colleges > 0 || existing._count.courses > 0) {
      return NextResponse.json(
        { error: "Cannot delete a university that has linked colleges or courses." },
        { status: 409 }
      );
    }

    await db.university.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "UNIVERSITIES",
      action: "DELETE",
      entityType: "University",
      entityId: id,
      oldValue: existing,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
