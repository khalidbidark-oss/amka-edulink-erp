import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth, requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { feeHeadSchema } from "@/lib/validators/phase3";
import { ensureStandardFeeHeadsForCollege } from "@/lib/year-fees";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (
      !hasPermission(ctx.role, "fees:read") &&
      !hasPermission(ctx.role, "fees_structure:read")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "true";
    const where = {
      ...buildCollegeWhere(ctx, requestedCollegeId),
      ...(includeInactive ? {} : { isActive: true }),
    };

    const data = await db.feeHead.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { college: { select: { id: true, code: true, name: true } } },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const body = await req.json();

    if (body.seedStandard) {
      let targetColleges: Array<{ id: string }> = [];
      if (isSuperAdmin) {
        targetColleges = body.collegeId
          ? [{ id: String(body.collegeId) }]
          : await db.college.findMany({ where: { isActive: true }, select: { id: true } });
      } else if (ctx.collegeId) {
        targetColleges = [{ id: ctx.collegeId }];
      }

      let createdCount = 0;
      for (const col of targetColleges) {
        createdCount += await ensureStandardFeeHeadsForCollege(db, col.id);
      }
      return NextResponse.json(
        {
          createdCount,
          message:
            createdCount > 0
              ? `Added ${createdCount} standard Indian college fee head(s).`
              : "All 10 standard fee heads are already configured.",
        },
        { status: 201 }
      );
    }

    const parsed = feeHeadSchema.parse(body);
    let collegeId = parsed.collegeId?.trim() || ctx.collegeId || "";
    if (!collegeId && isSuperAdmin) {
      const first = await db.college.findFirst({ where: { isActive: true }, select: { id: true } });
      collegeId = first?.id ?? "";
    }
    if (!collegeId) {
      return NextResponse.json({ error: "Please select a college." }, { status: 400 });
    }

    const created = await db.feeHead.create({
      data: {
        collegeId,
        name: parsed.name,
        code: parsed.code,
        frequency: parsed.frequency,
        eligibilityScope: parsed.eligibilityScope,
        description: parsed.description || null,
        sortOrder: parsed.sortOrder ?? 99,
        isRecurring: parsed.frequency === "ANNUAL" ? true : parsed.isRecurring ?? false,
        isLateFineEligible: parsed.isLateFineEligible ?? true,
        isActive: parsed.isActive ?? true,
      },
      include: { college: { select: { id: true, code: true, name: true } } },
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

    return NextResponse.json({ data: created, message: `Fee head "${created.name}" created.` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
