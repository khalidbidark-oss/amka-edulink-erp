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
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("colleges:write");
    const { id } = await context.params;
    const existing = await db.college.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "College not found" }, { status: 404 });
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

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
