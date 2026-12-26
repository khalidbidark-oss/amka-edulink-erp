import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { encryptPasswordVault } from "@/lib/crypto";
import { generateNextAgentCode } from "@/lib/agent-code";
import { createUserSchema } from "@/lib/validators/phase1";
import type { UserRole } from "@prisma/client";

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
          email: true,
          phone: true,
          role: true,
          department: true,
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

    const data = rows.map(({ encryptedPassword, ...safe }) => ({
      ...safe,
      hasStoredPassword: Boolean(encryptedPassword),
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

    let collegeId: string | null = null;
    if (parsed.role !== "SUPER_ADMIN" && parsed.role !== "AGENT") {
      const targetCollegeId = parsed.collegeId?.trim() || "";
      if (!targetCollegeId) {
        return NextResponse.json(
          { error: "Please select an Assigned College for this role." },
          { status: 400 }
        );
      }
      const college = await db.college.findUnique({
        where: { id: targetCollegeId },
        select: { id: true },
      });
      if (!college) {
        return NextResponse.json({ error: "Selected college not found." }, { status: 404 });
      }
      collegeId = college.id;
    }

    const [passwordHash, encryptedPassword] = await Promise.all([
      hashPassword(parsed.password),
      Promise.resolve(encryptPasswordVault(parsed.password)),
    ]);

    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: parsed.fullName,
          email: parsed.email,
          phone: parsed.phone || null,
          passwordHash,
          encryptedPassword,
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

    return NextResponse.json(
      { data: { ...created, hasStoredPassword: true } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
