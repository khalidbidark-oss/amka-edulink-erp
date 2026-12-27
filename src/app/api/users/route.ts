import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { encryptPasswordVault } from "@/lib/crypto";
import { generateNextAgentCode } from "@/lib/agent-code";
import {
  ALL_MODULE_KEYS,
  resolveEffectiveModules,
  sanitizeAssignedCollegeIds,
  sanitizeAssignedModules,
  sanitizeModuleActions,
} from "@/lib/module-access";
import { createUserSchema } from "@/lib/validators/phase1";
import type { UserRole } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:read");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may access user management." },
        { status: 403 }
      );
    }

    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId")?.trim() || null;
    const roleFilter = searchParams.get("role") as UserRole | null;

    const where = {
      ...(requestedCollegeId ? { collegeId: requestedCollegeId } : {}),
      ...(roleFilter ? { role: roleFilter } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { department: { contains: search, mode: "insensitive" as const } },
              { workTitle: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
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
          lastLoginAt: true,
          collegeId: true,
          encryptedPassword: true, // NEVER returned directly; mapped to boolean below
          createdAt: true,
          college: { select: { id: true, name: true, code: true } },
        },
      }),
      db.user.count({ where }),
    ]);

    const data = rows.map(({ encryptedPassword, assignedModules, moduleActions, assignedCollegeIds, ...safe }) => ({
      ...safe,
      hasStoredPassword: Boolean(encryptedPassword),
      assignedModules:
        safe.role === "SUPER_ADMIN"
          ? ALL_MODULE_KEYS
          : resolveEffectiveModules(safe.role, assignedModules),
      hasExplicitModules: Array.isArray(assignedModules),
      moduleActions: sanitizeModuleActions(moduleActions),
      assignedCollegeIds: sanitizeAssignedCollegeIds(assignedCollegeIds),
    }));

    return NextResponse.json(
      {
        data,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:write");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may create user accounts." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = createUserSchema.parse(body);

    const existingEmail = await db.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });
    if (existingEmail) {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 409 }
      );
    }

    // Resolve single or multi-college scope cleanly while maintaining collegeId FK compat
    let collegeId: string | null = null;
    let assignedCollegeIds: string[] = [];

    if (parsed.role === "SUPER_ADMIN" || parsed.role === "AGENT") {
      collegeId = null;
      assignedCollegeIds = ["ALL"];
    } else if (parsed.assignedCollegeIds && parsed.assignedCollegeIds.length > 0) {
      if (parsed.assignedCollegeIds.includes("ALL")) {
        collegeId = null;
        assignedCollegeIds = ["ALL"];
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
        assignedCollegeIds = foundColleges.map((c) => c.id);
        collegeId = assignedCollegeIds[0];
      }
    } else {
      const targetCollegeId = parsed.collegeId?.trim() || "";
      if (!targetCollegeId) {
        return NextResponse.json(
          { error: "Please select All Affiliated Colleges or at least one college." },
          { status: 400 }
        );
      }
      if (targetCollegeId === "ALL") {
        collegeId = null;
        assignedCollegeIds = ["ALL"];
      } else {
        const college = await db.college.findUnique({
          where: { id: targetCollegeId },
          select: { id: true },
        });
        if (!college) {
          return NextResponse.json({ error: "Selected college not found." }, { status: 404 });
        }
        collegeId = college.id;
        assignedCollegeIds = [college.id];
      }
    }

    const sanitizedModules =
      parsed.role === "SUPER_ADMIN"
        ? null
        : sanitizeAssignedModules(parsed.assignedModules);
    const sanitizedActions =
      parsed.role === "SUPER_ADMIN"
        ? null
        : sanitizeModuleActions(parsed.moduleActions);

    const [passwordHash, encryptedPassword] = await Promise.all([
      hashPassword(parsed.password),
      Promise.resolve(encryptPasswordVault(parsed.password)),
    ]);

    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: parsed.fullName,
          workTitle: parsed.workTitle?.trim() || null,
          email: parsed.email,
          phone: parsed.phone || null,
          passwordHash,
          encryptedPassword,
          role: parsed.role,
          collegeId,
          assignedCollegeIds: assignedCollegeIds as unknown as object,
          assignedModules:
            sanitizedModules !== null ? (sanitizedModules as unknown as object) : undefined,
          moduleActions:
            sanitizedActions !== null ? (sanitizedActions as unknown as object) : undefined,
          showInLoginDropdown: parsed.showInLoginDropdown ?? true,
          department: parsed.department || null,
          isActive: parsed.isActive ?? true,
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
          createdAt: true,
          college: { select: { id: true, name: true, code: true } },
        },
      });

      if (parsed.role === "AGENT") {
        const agentCode =
          parsed.agentCode?.trim().toUpperCase() || (await generateNextAgentCode(tx));
        await tx.agentProfile.create({
          data: {
            userId: user.id,
            agentCode,
            agencyName: parsed.department || parsed.fullName,
          },
        });
      }

      return user;
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "USERS",
      action: "CREATE",
      entityType: "User",
      entityId: created.id,
      newValue: {
        fullName: created.fullName,
        workTitle: created.workTitle,
        email: created.email,
        role: created.role,
        showInLoginDropdown: created.showInLoginDropdown,
        assignedModules: sanitizedModules,
        assignedCollegeIds,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        data: {
          ...created,
          hasStoredPassword: true,
          assignedModules:
            created.role === "SUPER_ADMIN"
              ? ALL_MODULE_KEYS
              : resolveEffectiveModules(created.role, created.assignedModules),
          moduleActions: sanitizeModuleActions(created.moduleActions),
          assignedCollegeIds,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
