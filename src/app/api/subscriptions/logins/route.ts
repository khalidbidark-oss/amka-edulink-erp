import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptPasswordVault } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";
import { ensureCollegeSubscriptions2026Schema } from "@/lib/college-subscriptions";
import { mapCollegeModulesToErpKeys, sanitizeCollegeModuleKeys } from "@/lib/college-modules";

export const dynamic = "force-dynamic";

const createCollegeLoginSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z.string().trim().max(24).optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(["COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT", "TEACHER_STAFF", "LIBRARIAN"]).default("COLLEGE_ADMIN"),
  workTitle: z.string().trim().max(100).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get("collegeId")?.trim() || undefined;

    const [users, colleges] = await Promise.all([
      db.user.findMany({
        where: {
          collegeId: collegeId ? collegeId : { not: null },
          role: { notIn: ["SUPER_ADMIN", "AGENT", "STUDENT"] },
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          workTitle: true,
          collegeId: true,
          isActive: true,
          showInLoginDropdown: true,
          lastLoginAt: true,
          college: { select: { id: true, name: true, code: true } },
        },
        orderBy: [{ createdAt: "desc" }],
      }),
      db.college.findMany({
        where: { isActive: true },
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({ users, colleges }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const parsed = createCollegeLoginSchema.parse(await req.json());
    const existing = await db.user.findUnique({ where: { email: parsed.email }, select: { id: true } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    const sub = await db.collegeSubscription.findUnique({
      where: { collegeId: parsed.collegeId },
      select: { enabledModulesJson: true },
    });
    const erpModules = sub
      ? mapCollegeModulesToErpKeys(sanitizeCollegeModuleKeys(sub.enabledModulesJson))
      : ["dashboard", "courses", "students", "admissions", "fee_collection"];

    const [passwordHash, encryptedPassword] = await Promise.all([
      hashPassword(parsed.password),
      Promise.resolve(encryptPasswordVault(parsed.password)),
    ]);

    const user = await db.user.create({
      data: {
        fullName: parsed.fullName,
        email: parsed.email,
        phone: parsed.phone || null,
        passwordHash,
        encryptedPassword,
        role: parsed.role as UserRole,
        workTitle: parsed.workTitle || (parsed.role === "COLLEGE_ADMIN" ? "College Admin" : null),
        collegeId: parsed.collegeId,
        assignedCollegeIds: [parsed.collegeId],
        assignedModules: erpModules,
        isActive: true,
        showInLoginDropdown: true,
      },
      select: { id: true, fullName: true, email: true, role: true, collegeId: true },
    });

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId,
      module: "subscriptions",
      action: "CREATE_COLLEGE_LOGIN",
      entityType: "User",
      entityId: user.id,
      ipAddress: await getRequestIp(),
      newValue: { email: user.email, role: user.role, collegeId: parsed.collegeId },
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
