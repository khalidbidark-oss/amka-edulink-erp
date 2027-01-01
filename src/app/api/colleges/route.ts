import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildSelfCollegeWhere } from "@/lib/tenant";
import { collegeSchema } from "@/lib/validators/phase1";
import { slugify } from "@/lib/utils";
import { ensureSingleCollegeAccounts } from "@/lib/accounts-bootstrap";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("colleges:read");
    await ensureMultiOrgPhase2Schema();
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const statusFilter = searchParams.get("status");
    const all = searchParams.get("all") === "true";

    const tenantFilter = buildSelfCollegeWhere(ctx);
    const where = {
      ...tenantFilter,
      ...(statusFilter === "active"
        ? { isActive: true }
        : statusFilter === "inactive"
          ? { isActive: false }
          : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { code: { contains: search, mode: "insensitive" as const } },
              { city: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    if (all) {
      const data = await db.college.findMany({
        where,
        orderBy: [{ isCentralIntake: "desc" }, { name: "asc" }],
        select: { id: true, name: true, code: true, universityId: true, city: true, state: true, isCentralIntake: true },
      });
      return NextResponse.json({ data, total: data.length });
    }

    const [data, total] = await Promise.all([
      db.college.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isCentralIntake: "desc" }, { createdAt: "desc" }],
        include: {
          university: { select: { id: true, name: true, code: true } },
          _count: { select: { courses: true, users: true, sessions: true } },
        },
      }),
      db.college.count({ where }),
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
    // Only SUPER_ADMIN has colleges:write
    const ctx = await requirePermission("colleges:write");
    const body = await req.json();
    const parsed = collegeSchema.parse(body);

    const uni = await db.university.findUnique({ where: { id: parsed.universityId } });
    if (!uni) {
      return NextResponse.json({ error: "Selected university does not exist." }, { status: 400 });
    }

    const baseSlug = slugify(parsed.name) || parsed.code.toLowerCase();
    const existingSlug = await db.college.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${parsed.code.toLowerCase()}` : baseSlug;

    const created = await db.college.create({
      data: {
        universityId: parsed.universityId,
        name: parsed.name,
        code: parsed.code,
        slug,
        address: parsed.address || null,
        city: parsed.city,
        state: parsed.state,
        pincode: parsed.pincode || null,
        contactEmail: parsed.contactEmail,
        contactPhone: parsed.contactPhone,
        website: parsed.website || null,
        isActive: parsed.isActive ?? true,
      },
      include: { university: { select: { id: true, name: true, code: true } } },
    });

    await ensureSingleCollegeAccounts(created.id, created.name);

    await writeAuditLog({
      ctx,
      collegeId: created.id,
      module: "COLLEGES",
      action: "CREATE",
      entityType: "College",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
