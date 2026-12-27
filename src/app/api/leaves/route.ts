import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { ensureDefaultLeaveTypes } from "@/lib/finance-helpers";
import { leaveRequestSchema } from "@/lib/validators/phase6";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const canViewAll =
      ctx.role === "SUPER_ADMIN" ||
      ctx.role === "COLLEGE_ADMIN" ||
      ctx.role === "ACCOUNTANT";

    let leaveTypes = await db.leaveType.findMany({ where, orderBy: { name: "asc" } });
    if (leaveTypes.length === 0) {
      const targetCollege =
        ctx.collegeId ??
        (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
      if (targetCollege) {
        await ensureDefaultLeaveTypes(targetCollege);
        leaveTypes = await db.leaveType.findMany({ where, orderBy: { name: "asc" } });
      }
    }

    const requests = await db.leaveRequest.findMany({
      where: {
        ...where,
        ...(!canViewAll ? { staff: { userId: ctx.userId } } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        staff: { select: { fullName: true, employeeCode: true, department: true } },
        leaveType: { select: { name: true, isPaid: true } },
      },
    });

    return NextResponse.json(
      { leaveTypes, requests },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("leaves:apply");
    const body = await req.json();
    const parsed = leaveRequestSchema.parse(body);

    const staff = parsed.staffId
      ? await db.staffProfile.findUnique({ where: { id: parsed.staffId } })
      : await db.staffProfile.findFirst({ where: { userId: ctx.userId } });

    if (!staff) {
      return NextResponse.json({ error: "No linked staff profile found for leave request." }, { status: 400 });
    }
    if (ctx.role !== "SUPER_ADMIN" && staff.collegeId && staff.collegeId !== ctx.collegeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const resolvedColId =
      staff.collegeId ??
      ctx.collegeId ??
      (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
    if (!resolvedColId) {
      return NextResponse.json({ error: "No active college found." }, { status: 400 });
    }

    const start = new Date(parsed.startDate);
    const end = new Date(parsed.endDate);
    if (end < start) {
      return NextResponse.json({ error: "End date must be on or after start date." }, { status: 400 });
    }
    const totalDays = Math.floor((end.getTime() - start.getTime()) / (24 * 3600 * 1000)) + 1;

    const created = await db.leaveRequest.create({
      data: {
        collegeId: resolvedColId,
        staffId: staff.id,
        leaveTypeId: parsed.leaveTypeId,
        startDate: start,
        endDate: end,
        totalDays,
        reason: parsed.reason,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
