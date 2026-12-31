import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptPasswordVault } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";
import { getDefaultModulesForRole } from "@/lib/module-access";

export const dynamic = "force-dynamic";

const patchOrgSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  legalName: z.string().trim().max(200).optional().nullable(),
  contactEmail: z.string().trim().email().optional().or(z.literal("")).nullable(),
  contactPhone: z.string().trim().max(32).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  status: z.enum(["ACTIVE", "TRIAL", "SUSPENDED", "INACTIVE"]).optional(),
  collegeIds: z.array(z.string()).optional(),
  // Optional new ORG_ADMIN user
  newAdminName: z.string().trim().max(120).optional(),
  newAdminEmail: z.string().trim().toLowerCase().email().optional(),
  newAdminPassword: z.string().min(8).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMultiOrgPhase2Schema();

    const { id } = await context.params;
    const existing = await db.organization.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    }

    const parsed = patchOrgSchema.parse(await req.json());

    if (existing.isPrimary && parsed.status === "SUSPENDED") {
      return NextResponse.json(
        { error: "Primary AMKA EduLink organization cannot be suspended." },
        { status: 400 }
      );
    }

    const updated = await db.organization.update({
      where: { id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.legalName !== undefined ? { legalName: parsed.legalName || null } : {}),
        ...(parsed.contactEmail !== undefined
          ? { contactEmail: parsed.contactEmail || null }
          : {}),
        ...(parsed.contactPhone !== undefined
          ? { contactPhone: parsed.contactPhone || null }
          : {}),
        ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
        ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
        ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      },
    });

    if (Array.isArray(parsed.collegeIds) && parsed.collegeIds.length > 0) {
      await db.college.updateMany({
        where: { id: { in: parsed.collegeIds } },
        data: { organizationId: id },
      });
    }

    if (parsed.newAdminEmail && parsed.newAdminPassword) {
      const dupUser = await db.user.findUnique({
        where: { email: parsed.newAdminEmail },
        select: { id: true },
      });
      if (dupUser) {
        return NextResponse.json(
          { error: "A user account with this email already exists." },
          { status: 409 }
        );
      }
      const [passwordHash, encryptedPassword] = await Promise.all([
        hashPassword(parsed.newAdminPassword),
        Promise.resolve(encryptPasswordVault(parsed.newAdminPassword)),
      ]);
      await db.user.create({
        data: {
          organizationId: id,
          fullName: parsed.newAdminName || `${updated.name} Admin`,
          email: parsed.newAdminEmail,
          passwordHash,
          encryptedPassword,
          role: "ORG_ADMIN",
          workTitle: "Organization Admin",
          assignedModules: getDefaultModulesForRole("ORG_ADMIN"),
          isActive: true,
          showInLoginDropdown: true,
        },
      });
    }

    await writeAuditLog({
      ctx,
      organizationId: id,
      module: "organizations",
      action: "UPDATE_ORGANIZATION",
      entityType: "Organization",
      entityId: id,
      ipAddress: await getRequestIp(),
      oldValue: { status: existing.status, name: existing.name },
      newValue: { status: updated.status, name: updated.name },
    });

    return NextResponse.json({ organization: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
