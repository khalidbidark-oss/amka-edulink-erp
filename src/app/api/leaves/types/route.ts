import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { ensureDefaultLeaveTypes } from "@/lib/finance-helpers";

export const dynamic = "force-dynamic";

const ltSchema = z.object({
  id: z.string().optional(),
  collegeId: z.string().optional(),
  code: z.string().trim().toUpperCase().min(1).max(12),
  name: z.string().trim().min(2).max(80),
  annualQuota: z.coerce.number().int().min(1).max(366).default(12),
  isPaid: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    let data = await db.leaveType.findMany({ where, orderBy: [{ isPaid: "desc" }, { name: "asc" }], include: { college: { select: { name: true, code: true } } } });
    if (data.length === 0) {
      const colId = req.nextUrl.searchParams.get("collegeId") || ctx.collegeId || (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
      if (colId) {
        await ensureDefaultLeaveTypes(colId);
        data = await db.leaveType.findMany({ where, orderBy: [{ isPaid: "desc" }, { name: "asc" }], include: { college: { select: { name: true, code: true } } } });
      }
    }
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    const parsed = ltSchema.parse(await req.json());
    if (parsed.id) {
      const updated = await db.leaveType.update({
        where: { id: parsed.id },
        data: { code: parsed.code, name: parsed.name, annualQuota: parsed.annualQuota, isPaid: parsed.isPaid },
      });
      return NextResponse.json({ data: updated, message: "Leave policy updated!" });
    }
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const created = await db.leaveType.upsert({
      where: { collegeId_name: { collegeId, name: parsed.name } },
      update: { code: parsed.code, annualQuota: parsed.annualQuota, isPaid: parsed.isPaid },
      create: { collegeId, code: parsed.code, name: parsed.name, annualQuota: parsed.annualQuota, isPaid: parsed.isPaid },
    });
    return NextResponse.json({ data: created, message: `Leave type "${created.name}" saved!` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete leave policies." }, { status: 403 });
    }
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    const used = await db.leaveRequest.count({ where: { leaveTypeId: id } });
    if (used > 0) return NextResponse.json({ error: `Cannot delete — ${used} leave request(s) use this policy.` }, { status: 409 });
    await db.leaveType.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Leave policy deleted." });
  } catch (err) {
    return handleApiError(err);
  }
}
