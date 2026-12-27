import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, resolveWriteCollegeId } from "@/lib/tenant";
import { DEFAULT_PERIOD_TEMPLATE } from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const saveTemplatesSchema = z.object({
  collegeId: z.string().trim().min(1).optional(),
  slots: z
    .array(
      z.object({
        slotOrder: z.coerce.number().int().min(1).max(20),
        label: z.string().trim().min(1).max(40),
        startTime: z.string().regex(TIME_RE, "Use HH:MM 24-hour format"),
        endTime: z.string().regex(TIME_RE, "Use HH:MM 24-hour format"),
        isBreak: z.boolean().default(false),
      })
    )
    .min(1, "Add at least one period or break row"),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || ctx.collegeId || "";
    if (!collegeId) {
      return NextResponse.json({ data: DEFAULT_PERIOD_TEMPLATE });
    }
    if (ctx.role !== "SUPER_ADMIN") {
      assertCollegeAccess(ctx, collegeId);
    }

    let rows = await db.collegePeriodTemplate.findMany({
      where: { collegeId },
      orderBy: { slotOrder: "asc" },
    });

    if (rows.length === 0) {
      await db.collegePeriodTemplate.createMany({
        data: DEFAULT_PERIOD_TEMPLATE.map((t) => ({ collegeId, ...t })),
        skipDuplicates: true,
      });
      rows = await db.collegePeriodTemplate.findMany({
        where: { collegeId },
        orderBy: { slotOrder: "asc" },
      });
    }

    return NextResponse.json({ data: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const parsed = saveTemplatesSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const normalized = parsed.slots
      .map((s, idx) => ({
        collegeId,
        slotOrder: idx + 1,
        label: s.label,
        startTime: s.startTime,
        endTime: s.endTime,
        isBreak: s.isBreak,
      }));

    await db.$transaction([
      db.collegePeriodTemplate.deleteMany({ where: { collegeId } }),
      db.collegePeriodTemplate.createMany({ data: normalized }),
    ]);

    const rows = await db.collegePeriodTemplate.findMany({
      where: { collegeId },
      orderBy: { slotOrder: "asc" },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TIMETABLE",
      action: "UPDATE_PERIOD_TEMPLATE",
      entityType: "CollegePeriodTemplate",
      entityId: collegeId,
      newValue: { count: rows.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: rows, message: "College bell schedule updated!" });
  } catch (err) {
    return handleApiError(err);
  }
}
