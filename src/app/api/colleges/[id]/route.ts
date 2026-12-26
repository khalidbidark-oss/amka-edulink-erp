import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { collegeSchema } from "@/lib/validators/phase1";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("colleges:read");
    const { id } = await context.params;
    assertCollegeAccess(ctx, id);

    const college = await db.college.findUnique({
      where: { id },
      include: {
        university: true,
        _count: { select: { courses: true, users: true, sessions: true } },
      },
    });
    if (!college) {
      return NextResponse.json({ error: "College not found" }, { status: 404 });
    }
    return NextResponse.json({ data: college });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("colleges:write");
    const { id } = await context.params;
    const existing = await db.college.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "College not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = collegeSchema.partial().parse(body);

    const updated = await db.college.update({
      where: { id },
      data: {
        ...(parsed.universityId !== undefined ? { universityId: parsed.universityId } : {}),
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
        ...(parsed.city !== undefined ? { city: parsed.city } : {}),
        ...(parsed.state !== undefined ? { state: parsed.state } : {}),
        ...(parsed.pincode !== undefined ? { pincode: parsed.pincode || null } : {}),
        ...(parsed.contactEmail !== undefined ? { contactEmail: parsed.contactEmail } : {}),
        ...(parsed.contactPhone !== undefined ? { contactPhone: parsed.contactPhone } : {}),
        ...(parsed.website !== undefined ? { website: parsed.website || null } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
      include: { university: { select: { id: true, name: true, code: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId: id,
      module: "COLLEGES",
      action: "UPDATE",
      entityType: "College",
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
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("colleges:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const hardDelete = req.nextUrl.searchParams.get("hard") === "1";

    const existing = await db.college.findUnique({
      where: { id },
      include: {
        _count: { select: { students: true, applications: true, courses: true, payments: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "College not found" }, { status: 404 });
    }

    if (hardDelete && isSuperAdmin) {
      if (existing._count.students > 0 || existing._count.payments > 0) {
        return NextResponse.json(
          {
            error: `Cannot permanently delete "${existing.name}" because it has ${existing._count.students} student(s) / ${existing._count.payments} payment(s). Deactivate it instead.`,
          },
          { status: 409 }
        );
      }
      await db.college.delete({ where: { id } });
      await writeAuditLog({
        ctx,
        collegeId: null,
        module: "COLLEGES",
        action: "HARD_DELETE",
        entityType: "College",
        entityId: id,
        oldValue: { name: existing.name, code: existing.code },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, message: `Deleted "${existing.name}".` });
    }

    // Safe soft-deactivation instead of destructive cascading delete
    const updated = await db.college.update({
      where: { id },
      data: { isActive: false },
    });

    await writeAuditLog({
      ctx,
      collegeId: id,
      module: "COLLEGES",
      action: "DEACTIVATE",
      entityType: "College",
      entityId: id,
      oldValue: existing,
      newValue: updated,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: `Deactivated "${existing.name}".` });
  } catch (err) {
    return handleApiError(err);
  }
}
