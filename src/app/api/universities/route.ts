import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { universitySchema } from "@/lib/validators/phase1";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("universities:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const all = searchParams.get("all") === "true";

    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { code: { contains: search, mode: "insensitive" as const } },
            { state: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    if (all) {
      const data = await db.university.findMany({
        where: { ...where, isActive: true },
        orderBy: { name: "asc" },
      });
      return NextResponse.json({ data, total: data.length });
    }

    const [data, total] = await Promise.all([
      db.university.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          _count: { select: { colleges: true, courses: true } },
        },
      }),
      db.university.count({ where }),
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
    const ctx = await requirePermission("universities:write");
    const body = await req.json();
    const parsed = universitySchema.parse(body);

    const created = await db.university.create({
      data: {
        name: parsed.name,
        code: parsed.code,
        city: parsed.city || null,
        state: parsed.state,
        website: parsed.website || null,
        isActive: parsed.isActive ?? true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "UNIVERSITIES",
      action: "CREATE",
      entityType: "University",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
