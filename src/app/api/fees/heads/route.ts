import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { feeHeadSchema } from "@/lib/validators/phase3";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.feeHead.findMany({
      where,
      orderBy: { name: "asc" },
      include: { college: { select: { id: true, code: true, name: true } } },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    const body = await req.json();
    const parsed = feeHeadSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const created = await db.feeHead.create({
      data: {
        collegeId,
        name: parsed.name,
        code: parsed.code,
        isRecurring: parsed.isRecurring ?? false,
        isLateFineEligible: parsed.isLateFineEligible ?? true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "FEES",
      action: "CREATE_FEE_HEAD",
      entityType: "FeeHead",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
