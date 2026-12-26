import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.whatsAppMessageLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        college: { select: { code: true } },
        student: { select: { fullName: true, enrollmentNo: true } },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}
