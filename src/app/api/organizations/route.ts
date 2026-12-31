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

const createOrgSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(160),
  legalName: z.string().trim().max(200).optional().nullable(),
  contactEmail: z.string().trim().email().optional().or(z.literal("")).nullable(),
  contactPhone: z.string().trim().max(32).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  status: z.enum(["ACTIVE", "TRIAL", "SUSPENDED", "INACTIVE"]).default("ACTIVE"),
  // Optional initial ORG_ADMIN
  adminName: z.string().trim().max(120).optional().nullable(),
  adminEmail: z.string().trim().toLowerCase().email().optional().or(z.literal("")).nullable(),
  adminPassword: z.string().min(8).optional().or(z.literal("")).nullable(),
});

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMultiOrgPhase2Schema();

    const [orgs, colleges, orgAdmins] = await Promise.all([
      db.organization.findMany({
        include: {
          settings: true,
          domains: true,
          _count: {
            select: {
              colleges: true,
              campuses: true,
              users: true,
              students: true,
            },
          },
        },
        orderBy: [{ isPrimary: "desc" }, { name: "asc" }],
      }),
      db.college.findMany({
        select: { id: true, name: true, code: true, organizationId: true },
        orderBy: { name: "asc" },
      }),
      db.user.findMany({
        where: { role: "ORG_ADMIN" },
        select: {
          id: true,
          fullName: true,
          email: true,
          organizationId: true,
          isActive: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json(
      {
        organizations: orgs.map((o) => ({
          id: o.id,
          code: o.code,
          slug: o.slug,
          name: o.name,
          legalName: o.legalName,
          contactEmail: o.contactEmail,
          contactPhone: o.contactPhone,
          address: o.address,
          city: o.city,
          state: o.state,
          isPrimary: o.isPrimary,
          status: o.status,
          counts: o._count,
          domains: o.domains,
          admins: orgAdmins.filter((a) => a.organizationId === o.id),
          collegeIds: colleges
            .filter((c) => c.organizationId === o.id)
            .map((c) => c.id),
        })),
        colleges,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMultiOrgPhase2Schema();

    const parsed = createOrgSchema.parse(await req.json());
    const code = parsed.code.toUpperCase();
    const slug = slugify(parsed.name) || slugify(code);

    const dup = await db.organization.findFirst({
      where: { OR: [{ code }, { slug }] },
      select: { id: true },
    });
    if (dup) {
      return NextResponse.json(
        { error: "Organization with this code or slug already exists." },
        { status: 409 }
      );
    }

    const created = await db.organization.create({
      data: {
        code,
        slug,
        name: parsed.name,
        legalName: parsed.legalName || null,
        contactEmail: parsed.contactEmail || null,
        contactPhone: parsed.contactPhone || null,
        address: parsed.address || null,
        city: parsed.city || null,
        state: parsed.state || null,
        status: parsed.status,
        createdBy: ctx.userId,
        settings: {
          create: {
            defaultTimezone: "Asia/Kolkata",
            currency: "INR",
          },
        },
      },
    });

    if (parsed.adminEmail && parsed.adminPassword) {
      const existingUser = await db.user.findUnique({
        where: { email: parsed.adminEmail },
        select: { id: true },
      });
      if (!existingUser) {
        const [passwordHash, encryptedPassword] = await Promise.all([
          hashPassword(parsed.adminPassword),
          Promise.resolve(encryptPasswordVault(parsed.adminPassword)),
        ]);
        await db.user.create({
          data: {
            organizationId: created.id,
            fullName: parsed.adminName || `${parsed.name} Admin`,
            email: parsed.adminEmail,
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
    }

    await writeAuditLog({
      ctx,
      organizationId: created.id,
      module: "organizations",
      action: "CREATE_ORGANIZATION",
      entityType: "Organization",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: { code: created.code, name: created.name, status: created.status },
    });

    return NextResponse.json({ organization: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
