import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const holidaySchema = z.object({
  collegeId: z.string().optional().nullable().or(z.literal("")),
  holidayDate: z.string().min(10),
  title: z.string().trim().min(2).max(120),
  holidayType: z.enum(["NATIONAL", "FESTIVAL", "COLLEGE_EVENT"]).default("FESTIVAL"),
});

export async function GET(req: NextRequest) {
  try {
    await requirePermission("payroll:read");
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const data = await db.collegeHoliday.findMany({
      where: collegeId ? { OR: [{ collegeId }, { collegeId: null }] } : {},
      orderBy: { holidayDate: "asc" },
      include: { college: { select: { name: true, code: true } } },
    });
    return NextResponse.json(
      {
        data: data.map((h) => ({
          id: h.id,
          collegeId: h.collegeId,
          collegeLabel: h.college ? `${h.college.name} (${h.college.code})` : "All Colleges (Global)",
          holidayDate: h.holidayDate.toISOString().slice(0, 10),
          title: h.title,
          holidayType: h.holidayType,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission("payroll:manage");
    const parsed = holidaySchema.parse(await req.json());
    const created = await db.collegeHoliday.create({
      data: {
        collegeId: parsed.collegeId || null,
        holidayDate: new Date(`${parsed.holidayDate.slice(0, 10)}T00:00:00.000Z`),
        title: parsed.title,
        holidayType: parsed.holidayType,
      },
    });
    return NextResponse.json({ data: created, message: `Added holiday "${created.title}"!` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete holidays." }, { status: 403 });
    }
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    await db.collegeHoliday.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Holiday deleted." });
  } catch (err) {
    return handleApiError(err);
  }
}
