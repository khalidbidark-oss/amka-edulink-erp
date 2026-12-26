import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  getRequestIp,
  hashPassword,
  requirePermission,
  revokeAllUserSessions,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { canAssignRole } from "@/lib/rbac";
import { updateUserSchema } from "@/lib/validators/phase1";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:write");
    const { id } = await context.params;

    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = updateUserSchema.parse(body);

    if (parsed.role && !canAssignRole(ctx.role, parsed.role)) {
      return NextResponse.json(
        { error: `You are not permitted to assign role '${parsed.role}'.` },
        { status: 403 }
      );
    }

    // Prevent College Admin from disabling/editing another College Admin or Super Admin
    if (
      ctx.role === "COLLEGE_ADMIN" &&
      (existing.role === "SUPER_ADMIN" || existing.role === "COLLEGE_ADMIN") &&
      existing.id !== ctx.userId
    ) {
      return NextResponse.json(
        { error: "Cannot modify an equal or higher privilege administrator." },
        { status: 403 }
      );
    }

    const passwordHash =
      parsed.newPassword && parsed.newPassword.length >= 8
        ? await hashPassword(parsed.newPassword)
        : undefined;

    const updated = await db.user.update({
      where: { id },
      data: {
        ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone || null } : {}),
        ...(parsed.role !== undefined ? { role: parsed.role } : {}),
        ...(parsed.department !== undefined ? { department: parsed.department || null } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        department: true,
        isActive: true,
        collegeId: true,
        college: { select: { id: true, name: true, code: true } },
      },
    });

    if (parsed.isActive === false || parsed.role || passwordHash) {
      await revokeAllUserSessions(id);
    }

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "USERS",
      action: parsed.role && parsed.role !== existing.role ? "PERMISSION_CHANGE" : "UPDATE",
      entityType: "User",
      entityId: id,
      oldValue: {
        fullName: existing.fullName,
        role: existing.role,
        isActive: existing.isActive,
        department: existing.department,
      },
      newValue: updated,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
