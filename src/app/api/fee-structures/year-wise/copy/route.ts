import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FeeHeadFrequency } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { formatYearLabel } from "@/lib/year-fees";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const copySchema = z.object({
  courseId: z.string().trim().min(1),
  sessionId: z.string().trim().min(1),
  sourceYear: z.coerce.number().int().min(1).max(5),
  targetYears: z.array(z.coerce.number().int().min(1).max(6)).min(1),
  excludeOneTime: z.boolean().optional().default(true),
});

/**
 * POST /api/fee-structures/year-wise/copy
 * 1-Click Copy (e.g., copy 2nd Year recurring fees cleanly to 3rd & 4th Year).
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees_structure:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const parsed = copySchema.parse(await req.json());

    const course = await db.course.findUnique({
      where: { id: parsed.courseId },
      select: { id: true, name: true, collegeId: true },
    });
    if (!course) {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }
    if (!isSuperAdmin) assertCollegeAccess(ctx, course.collegeId);

    const source = await db.courseYearFeeStructure.findUnique({
      where: {
        collegeId_courseId_sessionId_yearNumber_channel: {
          collegeId: course.collegeId,
          courseId: course.id,
          sessionId: parsed.sessionId,
          yearNumber: parsed.sourceYear,
          channel: "COLLEGE_DIRECT",
        },
      },
      include: { items: { orderBy: [{ sortOrder: "asc" }] } },
    });

    if (!source || source.items.length === 0) {
      return NextResponse.json(
        { error: `Please save ${formatYearLabel(parsed.sourceYear)} fees first before copying.` },
        { status: 400 }
      );
    }

    const itemsToCopy = parsed.excludeOneTime
      ? source.items.filter((i) => i.frequency !== FeeHeadFrequency.ONE_TIME_YEAR_1)
      : source.items;

    if (itemsToCopy.length === 0) {
      return NextResponse.json(
        { error: `No recurring fee heads found in ${formatYearLabel(parsed.sourceYear)} to copy.` },
        { status: 400 }
      );
    }

    const totalAmount =
      Math.round(itemsToCopy.reduce((s, i) => s + Number(i.amount), 0) * 100) / 100;
    const targets = Array.from(new Set(parsed.targetYears)).filter((y) => y !== parsed.sourceYear);

    const copied = await db.$transaction(async (tx) => {
      const results: Array<{ yearNumber: number; yearLabel: string; totalAmount: number }> = [];
      for (const yearNumber of targets) {
        const yearLabel = formatYearLabel(yearNumber);
        const struct = await tx.courseYearFeeStructure.upsert({
          where: {
            collegeId_courseId_sessionId_yearNumber_channel: {
              collegeId: course.collegeId,
              courseId: course.id,
              sessionId: parsed.sessionId,
              yearNumber,
              channel: source.channel || "COLLEGE_DIRECT",
            },
          },
          update: {
            yearLabel,
            totalAmount,
            notes: source.notes,
            isActive: true,
          },
          create: {
            collegeId: course.collegeId,
            courseId: course.id,
            sessionId: parsed.sessionId,
            yearNumber,
            yearLabel,
            totalAmount,
            notes: source.notes,
            isActive: true,
          },
        });
        await tx.courseYearFeeItem.deleteMany({ where: { structureId: struct.id } });
        await tx.courseYearFeeItem.createMany({
          data: itemsToCopy.map((item) => ({
            structureId: struct.id,
            feeHeadId: item.feeHeadId,
            headName: item.headName,
            headCode: item.headCode,
            amount: item.amount,
            frequency: item.frequency,
            isOptional: item.isOptional,
            eligibilityScope: item.eligibilityScope,
            sortOrder: item.sortOrder,
          })),
        });
        results.push({ yearNumber, yearLabel, totalAmount });
      }
      return results;
    }, TX_OPTIONS);

    await writeAuditLog({
      ctx,
      collegeId: course.collegeId,
      module: "FEE_STRUCTURES",
      action: "COPY_YEAR_WISE_FEE_STRUCTURE",
      entityType: "Course",
      entityId: course.id,
      newValue: {
        sourceYear: parsed.sourceYear,
        targetYears: targets,
        headsCopied: itemsToCopy.length,
        totalAmount,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      copied,
      message: `Copied ${itemsToCopy.length} recurring fee head(s) from ${formatYearLabel(parsed.sourceYear)} to ${copied.map((c) => c.yearLabel).join(" & ")}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
