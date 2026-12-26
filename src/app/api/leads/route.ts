import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { buildAgentScopedWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { leadSchema } from "@/lib/validators/phase2";
import type { LeadSource, LeadStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("leads:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const status = searchParams.get("status") as LeadStatus | null;
    const source = searchParams.get("source") as LeadSource | null;

    const scopedWhere = buildAgentScopedWhere(ctx, requestedCollegeId);
    const where = {
      ...scopedWhere,
      ...(status ? { status } : {}),
      ...(source ? { source } : {}),
      ...(search
        ? {
            OR: [
              { referenceNo: { contains: search, mode: "insensitive" as const } },
              { fullName: { contains: search, mode: "insensitive" as const } },
              { fatherName: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { city: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.lead.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          collegeId: true,
          courseId: true,
          fullName: true,
          fatherName: true,
          motherName: true,
          dob: true,
          phone: true,
          email: true,
          city: true,
          state: true,
          source: true,
          status: true,
          notes: true,
          nextFollowUpAt: true,
          tenthPercent: true,
          englishMarks: true,
          physicsMarks: true,
          chemistryMarks: true,
          biologyMarks: true,
          twelfthPercent: true,
          eligibilityStatus: true,
          neetRank: true,
          aadhaarLast4: true, // NEVER expose aadhaarEncrypted in list responses
          aadhaarAddress: true,
          referenceNo: true,
          approvalStatus: true,
          createdAt: true,
          college: { select: { id: true, name: true, code: true, slug: true } },
          course: { select: { id: true, name: true, code: true } },
          assignedStaff: { select: { id: true, fullName: true } },
          agent: { select: { id: true, agentCode: true, agencyName: true } },
          followUps: { orderBy: { createdAt: "desc" }, take: 3 },
          application: { select: { id: true, applicationNo: true, status: true } },
        },
      }),
      db.lead.count({ where }),
    ]);

    const data = rows.map((r) => ({
      ...r,
      aadhaarMasked: maskAadhaar(r.aadhaarLast4),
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
    const ctx = await requirePermission("leads:write");
    const body = await req.json();
    const parsed = leadSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    if (parsed.courseId) {
      const course = await db.course.findUnique({ where: { id: parsed.courseId } });
      if (!course || course.collegeId !== collegeId) {
        return NextResponse.json(
          { error: "Selected course does not belong to this college." },
          { status: 400 }
        );
      }
    }

    const agentId =
      ctx.role === "AGENT" ? ctx.agentProfileId : parsed.agentId || null;
    if (ctx.role === "AGENT" && !agentId) {
      return NextResponse.json(
        { error: "Agent profile is not configured for this account." },
        { status: 403 }
      );
    }

    const created = await db.lead.create({
      data: {
        collegeId,
        courseId: parsed.courseId || null,
        assignedUserId:
          ctx.role === "AGENT" ? null : parsed.assignedUserId || ctx.userId,
        agentId,
        fullName: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email || null,
        city: parsed.city || null,
        state: parsed.state || null,
        source: ctx.role === "AGENT" ? "AGENT" : parsed.source,
        status: parsed.status,
        notes: parsed.notes || null,
        nextFollowUpAt: parsed.nextFollowUpAt
          ? new Date(parsed.nextFollowUpAt)
          : null,
      },
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "CRM",
      action: "CREATE_LEAD",
      entityType: "Lead",
      entityId: created.id,
      newValue: { fullName: created.fullName, source: created.source, agentId },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
