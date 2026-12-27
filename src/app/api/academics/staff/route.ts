import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { staffProfileSchema } from "@/lib/validators/phase4";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const where =
      isSuperAdmin && !requestedCollegeId
        ? { isActive: true }
        : requestedCollegeId
          ? { isActive: true, OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
          : !isSuperAdmin && ctx.collegeId
            ? { isActive: true, OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
            : { isActive: true };
    const data = await db.staffProfile.findMany({
      where,
      orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
      include: { college: { select: { id: true, code: true, name: true } } },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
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
