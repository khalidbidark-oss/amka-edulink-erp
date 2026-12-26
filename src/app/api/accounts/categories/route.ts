import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { expenseCategorySchema } from "@/lib/validators/phase3";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.expenseCategory.findMany({
      where,
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const body = await req.json();
    const parsed = expenseCategorySchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const created = await db.expenseCategory.create({
      data: { collegeId, name: parsed.name },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
