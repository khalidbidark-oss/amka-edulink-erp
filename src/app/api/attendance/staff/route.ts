import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { staffAttendanceSchema } from "@/lib/validators/phase4";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.staffAttendance.findMany({
      where,
      orderBy: { date: "desc" },
      take: 60,
      include: {
        staff: { select: { employeeCode: true, fullName: true, department: true } },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:mark");
    const body = await req.json();
    const parsed = staffAttendanceSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const targetDate = new Date(parsed.date);

    await db.$transaction(
      parsed.entries.map((e) =>
        db.staffAttendance.upsert({
          where: { staffId_date: { staffId: e.staffId, date: targetDate } },
          update: { status: e.status, remarks: e.remarks || null, markedById: ctx.userId },
          create: {
            collegeId,
            staffId: e.staffId,
            date: targetDate,
            status: e.status,
            remarks: e.remarks || null,
            markedById: ctx.userId,
          },
        })
      )
    );

    return NextResponse.json({ success: true, count: parsed.entries.length }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
