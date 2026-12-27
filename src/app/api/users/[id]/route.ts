import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  attachSessionCookie,
  createSession,
  getRequestIp,
  hashPassword,
  requirePermission,
  revokeAllUserSessions,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptPasswordVault } from "@/lib/crypto";
import {
  ALL_MODULE_KEYS,
  resolveEffectiveModules,
  sanitizeAssignedCollegeIds,
  sanitizeAssignedModules,
  sanitizeModuleActions,
} from "@/lib/module-access";
import { updateUserSchema } from "@/lib/validators/phase1";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:write");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may modify user accounts." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateUserSchema.parse(body);

    const nextRole = parsed.role ?? existing.role;
    const nextIsActive = parsed.isActive ?? existing.isActive;

    // Prevent disabling or demoting self or the last active SUPER_ADMIN
    if (existing.role === "SUPER_ADMIN" && (nextRole !== "SUPER_ADMIN" || !nextIsActive)) {
      if (existing.id === ctx.userId) {
        return NextResponse.json(
          { error: "You cannot disable or demote your own Super Admin account." },
          { status: 400 }
        );
      }
      const activeSuperAdminCount = await db.user.count({
        where: { role: "SUPER_ADMIN", isActive: true },
      });
      if (activeSuperAdminCount <= 1 && existing.isActive) {
        return NextResponse.json(
          { error: "Cannot disable or demote the last active Super Admin account." },
          { status: 400 }
        );
      }
    }

    // Email uniqueness check when changing email
    if (parsed.email && parsed.email !== existing.email) {
      const conflict = await db.user.findUnique({
        where: { email: parsed.email },
        select: { id: true },
      });
      if (conflict && conflict.id !== id) {
        return NextResponse.json(
          { error: "This email address is already in use by another account." },
          { status: 409 }
        );
      }
    }

    // Resolve collegeId & multi-college assignedCollegeIds cleanly
    let nextCollegeId: string | null = existing.collegeId;
    let nextAssignedCollegeIds: string[] | undefined = undefined;

    if (nextRole === "SUPER_ADMIN" || nextRole === "AGENT") {
      nextCollegeId = null;
      nextAssignedCollegeIds = ["ALL"];
    } else if (parsed.assignedCollegeIds !== undefined) {
      if (parsed.assignedCollegeIds.includes("ALL")) {
        nextCollegeId = null;
        nextAssignedCollegeIds = ["ALL"];
      } else if (parsed.assignedCollegeIds.length === 0) {
        return NextResponse.json(
          { error: "Please select All Affiliated Colleges or at least one college." },
          { status: 400 }
        );
      } else {
        const foundColleges = await db.college.findMany({
          where: { id: { in: parsed.assignedCollegeIds } },
          select: { id: true },
        });
        if (foundColleges.length === 0) {
          return NextResponse.json(
            { error: "Selected college(s) not found." },
            { status: 404 }
          );
        }
        nextAssignedCollegeIds = foundColleges.map((c) => c.id);
        nextCollegeId = nextAssignedCollegeIds[0];
      }
    } else if (parsed.collegeId !== undefined) {
      const targetCollegeId = parsed.collegeId?.trim() || "";
      if (!targetCollegeId || targetCollegeId === "ALL") {
        nextCollegeId = null;
        nextAssignedCollegeIds = ["ALL"];
      } else {
        const college = await db.college.findUnique({
          where: { id: targetCollegeId },
          select: { id: true },
        });
        if (!college) {
          return NextResponse.json({ error: "Selected college not found." }, { status: 404 });
        }
        nextCollegeId = college.id;
        nextAssignedCollegeIds = [college.id];
      }
    }

    const hasNewPassword = Boolean(parsed.newPassword && parsed.newPassword.length >= 8);
    const passwordHash = hasNewPassword ? await hashPassword(parsed.newPassword!) : undefined;
    const encryptedPassword = hasNewPassword
      ? encryptPasswordVault(parsed.newPassword!)
      : undefined;

    const sanitizedModules =
      parsed.assignedModules === undefined
        ? undefined
        : nextRole === "SUPER_ADMIN" || parsed.assignedModules === null
          ? null
          : sanitizeAssignedModules(parsed.assignedModules);

    const sanitizedActions =
      parsed.moduleActions === undefined
        ? undefined
        : nextRole === "SUPER_ADMIN" || parsed.moduleActions === null
          ? null
          : sanitizeModuleActions(parsed.moduleActions);

    const updated = await db.user.update({
      where: { id },
      data: {
        ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
        ...(parsed.workTitle !== undefined
          ? { workTitle: parsed.workTitle?.trim() || null }
          : {}),
        ...(parsed.email !== undefined ? { email: parsed.email } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone || null } : {}),
        role: nextRole,
        collegeId: nextCollegeId,
        ...(nextAssignedCollegeIds !== undefined
          ? { assignedCollegeIds: nextAssignedCollegeIds as unknown as object }
          : {}),
        ...(sanitizedModules !== undefined
          ? {
              assignedModules:
                sanitizedModules === null
                  ? []
                  : (sanitizedModules as unknown as object),
            }
          : {}),
        ...(sanitizedActions !== undefined
          ? {
              moduleActions:
                sanitizedActions === null
                  ? {}
                  : (sanitizedActions as unknown as object),
            }
          : {}),
        ...(parsed.showInLoginDropdown !== undefined
          ? { showInLoginDropdown: parsed.showInLoginDropdown }
          : {}),
        ...(parsed.department !== undefined ? { department: parsed.department || null } : {}),
        isActive: nextIsActive,
        ...(passwordHash ? { passwordHash, encryptedPassword } : {}),
      },
      select: {
        id: true,
        fullName: true,
        workTitle: true,
        email: true,
        phone: true,
        role: true,
        department: true,
        assignedModules: true,
        moduleActions: true,
        showInLoginDropdown: true,
        assignedCollegeIds: true,
        isActive: true,
        collegeId: true,
        encryptedPassword: true,
        college: { select: { id: true, name: true, code: true } },
      },
    });

    let refreshedSession: { rawToken: string; expiresAt: Date } | null = null;
    if (nextIsActive === false || nextRole !== existing.role || hasNewPassword) {
      await revokeAllUserSessions(id);
      if (id === ctx.userId && nextIsActive) {
        refreshedSession = await createSession(id);
      }
    }

    const { encryptedPassword: enc, assignedModules, moduleActions, assignedCollegeIds, ...safeUpdated } = updated;

    await writeAuditLog({
      ctx,
      collegeId: nextCollegeId,
      module: "USERS",
      action: hasNewPassword
        ? "ADMIN_PASSWORD_UPDATED"
        : sanitizedModules !== undefined
          ? "ASSIGNED_MODULES_UPDATED"
          : nextRole !== existing.role
            ? "PERMISSION_CHANGE"
            : "UPDATE",
      entityType: "User",
      entityId: id,
      oldValue: {
        fullName: existing.fullName,
        workTitle: existing.workTitle,
        email: existing.email,
        role: existing.role,
        collegeId: existing.collegeId,
        isActive: existing.isActive,
        showInLoginDropdown: existing.showInLoginDropdown,
        assignedModules: existing.assignedModules,
      },
      newValue: {
        ...safeUpdated,
        assignedModules: sanitizedModules ?? existing.assignedModules,
        assignedCollegeIds: nextAssignedCollegeIds ?? existing.assignedCollegeIds,
      },
      ipAddress: await getRequestIp(),
    });

    const res = NextResponse.json({
      data: {
        ...safeUpdated,
        hasStoredPassword: Boolean(enc),
        assignedModules:
          safeUpdated.role === "SUPER_ADMIN"
            ? ALL_MODULE_KEYS
            : resolveEffectiveModules(safeUpdated.role, assignedModules),
        moduleActions: sanitizeModuleActions(moduleActions),
        assignedCollegeIds: sanitizeAssignedCollegeIds(assignedCollegeIds),
      },
    });
    if (refreshedSession) {
      attachSessionCookie(res, refreshedSession.rawToken, refreshedSession.expiresAt);
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:write");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may delete user accounts." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    if (existing.id === ctx.userId) {
      return NextResponse.json(
        { error: "You cannot delete your own active Super Admin account." },
        { status: 400 }
      );
    }
    if (existing.role === "SUPER_ADMIN") {
      const count = await db.user.count({ where: { role: "SUPER_ADMIN", isActive: true } });
      if (count <= 1 && existing.isActive) {
        return NextResponse.json(
          { error: "Cannot delete the last active Super Admin account." },
          { status: 400 }
        );
      }
    }

    await revokeAllUserSessions(id);
    await db.user.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "USERS",
      action: "DELETE",
      entityType: "User",
      entityId: id,
      oldValue: { email: existing.email, role: existing.role, fullName: existing.fullName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
