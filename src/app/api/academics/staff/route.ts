import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { staffProfileSchema } from "@/lib/validators/phase4";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.staffProfile.findMany({
      where: { ...where, isActive: true },
      orderBy: { fullName: "asc" },
      include: { college: { select: { code: true } } },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:write");
    const body = await req.json();
    const parsed = staffProfileSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const created = await db.staffProfile.create({
      data: {
        collegeId,
        employeeCode: parsed.employeeCode,
        fullName: parsed.fullName,
        email: parsed.email,
        phone: parsed.phone || null,
        department: parsed.department,
        designation: parsed.designation,
        joiningDate: new Date(parsed.joiningDate),
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
