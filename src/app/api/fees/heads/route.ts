import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { feeHeadSchema } from "@/lib/validators/phase3";

const STANDARD_FEE_HEADS = [
  { name: "Tuition Fee", code: "TUITION", isRecurring: true, isLateFineEligible: true },
  { name: "Admission Fee", code: "ADMISSION", isRecurring: false, isLateFineEligible: false },
  { name: "Hostel Fee", code: "HOSTEL", isRecurring: true, isLateFineEligible: true },
  { name: "Transport Fee", code: "TRANSPORT", isRecurring: true, isLateFineEligible: true },
  { name: "Exam Fee", code: "EXAM", isRecurring: true, isLateFineEligible: true },
  { name: "Library / Lab Fee", code: "LIB_LAB", isRecurring: true, isLateFineEligible: false },
  { name: "University Registration Fee", code: "UNIV_REG", isRecurring: false, isLateFineEligible: false },
  { name: "Miscellaneous", code: "MISC", isRecurring: false, isLateFineEligible: false },
];

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.feeHead.findMany({
      where,
      orderBy: { name: "asc" },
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
    const body = await req.json();

    if (body.seedStandard) {
      let targetColleges: Array<{ id: string }> = [];
      if (ctx.role === "SUPER_ADMIN") {
        targetColleges = body.collegeId
          ? [{ id: String(body.collegeId) }]
          : await db.college.findMany({ where: { isActive: true }, select: { id: true } });
      } else if (ctx.collegeId) {
        targetColleges = [{ id: ctx.collegeId }];
      }

      let createdCount = 0;
      for (const col of targetColleges) {
        for (const h of STANDARD_FEE_HEADS) {
          const exists = await db.feeHead.findFirst({
            where: { collegeId: col.id, code: h.code },
            select: { id: true },
          });
          if (exists) continue;
          await db.feeHead.create({
            data: { collegeId: col.id, ...h },
          });
          createdCount += 1;
        }
      }
      return NextResponse.json(
        { createdCount, message: `Added ${createdCount} standard fee head(s).` },
        { status: 201 }
      );
    }

    const parsed = feeHeadSchema.parse(body);
    let collegeId = parsed.collegeId?.trim() || ctx.collegeId || "";
    if (!collegeId && ctx.role === "SUPER_ADMIN") {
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
        isRecurring: parsed.isRecurring ?? false,
        isLateFineEligible: parsed.isLateFineEligible ?? true,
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

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
