import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptPasswordVault } from "@/lib/crypto";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Valid login email required"),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  role: z
    .enum([
      UserRole.TEACHER_STAFF,
      UserRole.LIBRARIAN,
      UserRole.HOSTEL_TRANSPORT_MANAGER,
      UserRole.ACCOUNTANT,
      UserRole.ADMISSION_STAFF,
      UserRole.COLLEGE_ADMIN,
    ])
    .default(UserRole.TEACHER_STAFF),
});

/**
 * POST /api/faculty/[id]/create-login
 * STRICTLY SUPER_ADMIN only — creates or resets a linked ERP login account
 * storing the password in the AES-256-GCM encrypted password vault.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can create or manage faculty ERP logins." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const staff = await db.staffProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!staff) {
      return NextResponse.json({ error: "Faculty profile not found." }, { status: 404 });
    }

    const parsed = schema.parse(await req.json());
    const passwordHash = await hashPassword(parsed.password);
    const encryptedPassword = encryptPasswordVault(parsed.password);

    if (staff.userId && staff.user) {
      // Update existing linked user login
      const clash = await db.user.findFirst({
        where: { email: parsed.email, id: { not: staff.userId } },
        select: { id: true },
      });
      if (clash) {
        return NextResponse.json(
          { error: `Email "${parsed.email}" is already used by another user.` },
          { status: 409 }
        );
      }

      const updatedUser = await db.user.update({
        where: { id: staff.userId },
        data: {
          email: parsed.email,
          role: parsed.role,
          passwordHash,
          encryptedPassword,
          fullName: staff.fullName,
          department: staff.department,
          phone: staff.phone,
          collegeId: staff.collegeId,
          isActive: true,
        },
        select: { id: true, email: true, role: true },
      });

      await writeAuditLog({
        ctx,
        collegeId: staff.collegeId,
        module: "FACULTY",
        action: "RESET_FACULTY_LOGIN",
        entityType: "StaffProfile",
        entityId: staff.id,
        newValue: { email: updatedUser.email, role: updatedUser.role },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({
        success: true,
        data: updatedUser,
        message: `Updated ERP login for ${staff.fullName} (${updatedUser.email}).`,
      });
    }

    const dup = await db.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });
    if (dup) {
      return NextResponse.json(
        { error: `Email "${parsed.email}" already has an ERP user account.` },
        { status: 409 }
      );
    }

    const createdUser = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: parsed.email,
          fullName: staff.fullName,
          phone: staff.phone,
          department: staff.department,
          role: parsed.role,
          collegeId: staff.collegeId,
          passwordHash,
          encryptedPassword,
          isActive: true,
        },
        select: { id: true, email: true, role: true },
      });
      await tx.staffProfile.update({
        where: { id: staff.id },
        data: { userId: user.id, email: parsed.email },
      });
      return user;
    });

    await writeAuditLog({
      ctx,
      collegeId: staff.collegeId,
      module: "FACULTY",
      action: "CREATE_FACULTY_LOGIN",
      entityType: "StaffProfile",
      entityId: staff.id,
      newValue: { email: createdUser.email, role: createdUser.role },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        success: true,
        data: createdUser,
        message: `ERP login created for ${staff.fullName} (${createdUser.email}). Password stored safely in Vault.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
