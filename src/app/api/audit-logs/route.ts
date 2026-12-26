import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("audit:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const moduleFilter = searchParams.get("module");

    const tenantWhere = buildCollegeWhere(ctx, requestedCollegeId);
    const where = {
      ...tenantWhere,
      ...(moduleFilter ? { module: moduleFilter } : {}),
      ...(search
        ? {
            OR: [
              { action: { contains: search, mode: "insensitive" as const } },
              { entityType: { contains: search, mode: "insensitive" as const } },
              { actorEmail: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          college: { select: { id: true, name: true, code: true } },
        },
      }),
      db.auditLog.count({ where }),
    ]);

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
