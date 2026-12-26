import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { sessionSchema } from "@/lib/validators/phase1";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("sessions:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const all = searchParams.get("all") === "true";

    const tenantWhere = buildCollegeWhere(ctx, requestedCollegeId);
    const where = {
      ...tenantWhere,
      ...(search ? { label: { contains: search, mode: "insensitive" as const } } : {}),
    };

    if (all) {
      const data = await db.academicSession.findMany({
        where,
        orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
        include: { college: { select: { id: true, name: true, code: true } } },
      });
      return NextResponse.json({ data, total: data.length });
    }

    const [data, total] = await Promise.all([
      db.academicSession.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          _count: { select: { feeStructures: true } },
        },
      }),
      db.academicSession.count({ where }),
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
    const ctx = await requirePermission("sessions:write");
    const body = await req.json();
    const parsed = sessionSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const startDate = new Date(parsed.startDate);
    const endDate = new Date(parsed.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      return NextResponse.json(
        { error: "End date must be after start date." },
        { status: 400 }
      );
    }

    const created = await db.$transaction(async (tx) => {
      if (parsed.isCurrent) {
        await tx.academicSession.updateMany({
          where: { collegeId, isCurrent: true },
          data: { isCurrent: false },
        });
      }
      return tx.academicSession.create({
        data: {
          collegeId,
          label: parsed.label,
          startDate,
          endDate,
          isCurrent: parsed.isCurrent ?? false,
          isActive: parsed.isActive ?? true,
        },
        include: { college: { select: { id: true, name: true, code: true } } },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "SESSIONS",
      action: "CREATE",
      entityType: "AcademicSession",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
