import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { feeStructureSchema } from "@/lib/validators/phase1";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees_structure:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const courseId = searchParams.get("courseId");

    const tenantWhere = buildCollegeWhere(ctx, requestedCollegeId);
    const where = {
      ...tenantWhere,
      ...(courseId ? { courseId } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              { course: { name: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      db.feeStructure.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true } },
          session: { select: { id: true, label: true, isCurrent: true } },
        },
      }),
      db.feeStructure.count({ where }),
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
    const ctx = await requirePermission("fees_structure:write");
    const body = await req.json();
    const parsed = feeStructureSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    // Cross-tenant FK verification inside server
    const [course, session] = await Promise.all([
      db.course.findUnique({ where: { id: parsed.courseId } }),
      db.academicSession.findUnique({ where: { id: parsed.sessionId } }),
    ]);

    if (!course || course.collegeId !== collegeId) {
      return NextResponse.json(
        { error: "Course does not belong to the selected college." },
        { status: 400 }
      );
    }
    if (!session || (session.collegeId !== null && session.collegeId !== collegeId)) {
      return NextResponse.json(
        { error: "Academic session does not belong to the selected college." },
        { status: 400 }
      );
    }

    const totalAmount = parsed.breakdown.reduce((sum, item) => sum + Number(item.amount), 0);

    const created = await db.feeStructure.create({
      data: {
        collegeId,
        courseId: parsed.courseId,
        sessionId: parsed.sessionId,
        title: parsed.title,
        totalAmount,
        installmentsCount: parsed.installmentsCount,
        breakdown: parsed.breakdown,
        notes: parsed.notes || null,
        isActive: parsed.isActive ?? true,
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        session: { select: { id: true, label: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "FEE_STRUCTURES",
      action: "CREATE",
      entityType: "FeeStructure",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
