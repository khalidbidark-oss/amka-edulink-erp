import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { formatYearLabel } from "@/lib/year-fees";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("students:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const search = (sp.get("search") ?? "").trim();

    const rows = await db.studentPromotion.findMany({
      where: {
        ...buildCollegeWhere(ctx, requestedCollegeId),
        ...(courseId ? { courseId } : {}),
        ...(search
          ? {
              OR: [
                { batchId: { contains: search, mode: "insensitive" } },
                { student: { fullName: { contains: search, mode: "insensitive" } } },
                { student: { enrollmentNo: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      orderBy: { promotedAt: "desc" },
      take: 250,
      include: {
        college: { select: { name: true, code: true } },
        course: { select: { name: true, code: true } },
        student: { select: { id: true, fullName: true, enrollmentNo: true } },
        fromSession: { select: { id: true, label: true } },
        toSession: { select: { id: true, label: true } },
      },
    });

    const data = rows.map((r) => ({
      id: r.id,
      batchId: r.batchId,
      action: r.action,
      fromYear: r.fromYear,
      fromYearLabel: formatYearLabel(r.fromYear),
      toYear: r.toYear,
      toYearLabel: r.toYear ? formatYearLabel(r.toYear) : "Graduated",
      pendingDuesAtPromotion: Number(r.pendingDuesAtPromotion),
      feesAutoAssigned: r.feesAutoAssigned,
      assignedFeeTotal: Number(r.assignedFeeTotal),
      assignedFeeCount: r.assignedFeeCount,
      remarks: r.remarks,
      promotedByName: r.promotedByName,
      promotedAt: r.promotedAt,
      rolledBackAt: r.rolledBackAt,
      rollbackReason: r.rollbackReason,
      college: r.college,
      course: r.course,
      student: r.student,
      fromSession: r.fromSession,
      toSession: r.toSession,
    }));

    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
