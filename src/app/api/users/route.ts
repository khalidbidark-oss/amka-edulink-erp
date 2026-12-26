import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { canAssignRole } from "@/lib/rbac";
import { generateNextAgentCode } from "@/lib/agent-code";
import { createUserSchema } from "@/lib/validators/phase1";
import type { UserRole } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const roleFilter = searchParams.get("role") as UserRole | null;

    const tenantWhere = buildCollegeWhere(ctx, requestedCollegeId);
    const where = {
      ...tenantWhere,
      ...(roleFilter ? { role: roleFilter } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { department: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      db.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          department: true,
          isActive: true,
          lastLoginAt: true,
          collegeId: true,
          createdAt: true,
          college: { select: { id: true, name: true, code: true } },
        },
      }),
      db.user.count({ where }),
    ]);

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:write");
    const body = await req.json();
    const parsed = createUserSchema.parse(body);

    if (!canAssignRole(ctx.role, parsed.role)) {
      return NextResponse.json(
        { error: `You are not permitted to assign the role '${parsed.role}'.` },
        { status: 403 }
      );
    }

    const collegeId =
      parsed.role === "SUPER_ADMIN" || parsed.role === "AGENT"
        ? null
        : resolveWriteCollegeId(ctx, parsed.collegeId);

    const passwordHash = await hashPassword(parsed.password);

    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: parsed.fullName,
          email: parsed.email,
          phone: parsed.phone || null,
          passwordHash,
          role: parsed.role,
          collegeId,
          department: parsed.department || null,
          isActive: parsed.isActive ?? true,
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
          createdAt: true,
          college: { select: { id: true, name: true, code: true } },
        },
      });

      if (parsed.role === "AGENT") {
        const agentCode =
          parsed.agentCode?.trim().toUpperCase() ||
          (await generateNextAgentCode(tx));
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
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
