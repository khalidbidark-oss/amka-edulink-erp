import { NextRequest, NextResponse } from "next/server";
import { LeaveStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:read");
    const year = Math.min(2050, Math.max(2020, Number(req.nextUrl.searchParams.get("year")) || new Date().getFullYear()));
    const collegeFilter = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const isAdmin =
      ctx.role === "SUPER_ADMIN" ||
      ctx.role === "COLLEGE_ADMIN" ||
      ctx.role === "ACCOUNTANT";

    const yrStart = new Date(Date.UTC(year, 0, 1));
    const yrEnd = new Date(Date.UTC(year, 11, 31));
    const where = buildCollegeWhere(ctx, collegeFilter);

    const [staff, leaveTypes, approvedLeaves] = await Promise.all([
      db.staffProfile.findMany({
        where: {
          isActive: true,
          ...(isAdmin
            ? where.collegeId ? { collegeId: where.collegeId } : {}
            : { userId: ctx.userId }),
        },
        orderBy: { fullName: "asc" },
        select: { id: true, employeeCode: true, fullName: true, department: true, designation: true, collegeId: true, college: { select: { code: true } } },
      }),
      db.leaveType.findMany({ where, orderBy: [{ isPaid: "desc" }, { name: "asc" }] }),
      db.leaveRequest.findMany({
        where: {
          status: LeaveStatus.APPROVED,
          startDate: { gte: yrStart, lte: yrEnd },
        },
        select: { staffId: true, leaveTypeId: true, totalDays: true, isHalfDay: true },
      }),
    ]);

    const usedMap = new Map<string, number>();
    for (const lr of approvedLeaves) {
      const k = `${lr.staffId}::${lr.leaveTypeId}`;
      const days = lr.isHalfDay ? 0.5 : lr.totalDays;
      usedMap.set(k, (usedMap.get(k) ?? 0) + days);
    }

    const data = staff.map((s) => {
      const typesForCol = leaveTypes.filter((lt) => lt.collegeId === s.collegeId);
      const balances = typesForCol.map((lt) => {
        const used = usedMap.get(`${s.id}::${lt.id}`) ?? 0;
        return {
          leaveTypeId: lt.id,
          code: lt.code || lt.name.slice(0, 3).toUpperCase(),
          name: lt.name,
          isPaid: lt.isPaid,
          annualQuota: lt.annualQuota,
          usedDays: used,
          remainingDays: Math.max(0, lt.annualQuota - used),
        };
      });
      return {
        staffId: s.id,
        employeeCode: s.employeeCode,
        fullName: s.fullName,
        designation: s.designation,
        collegeCode: s.college?.code ?? "HQ",
        balances,
      };
    });

    return NextResponse.json({ year, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
