import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { resolveWriteCollegeId } from "@/lib/tenant";
import { meritComputeSchema } from "@/lib/validators/phase2";
import { ApplicationStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:verify");
    const body = await req.json();
    const parsed = meritComputeSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const apps = await db.application.findMany({
      where: {
        collegeId,
        courseId: parsed.courseId,
        sessionId: parsed.sessionId,
        status: {
          in: [
            ApplicationStatus.SUBMITTED,
            ApplicationStatus.UNDER_REVIEW,
            ApplicationStatus.APPROVED,
            ApplicationStatus.WAITLISTED,
            ApplicationStatus.CONFIRMED,
          ],
        },
        meritScore: { not: null },
      },
      orderBy: [{ meritScore: "desc" }, { submittedAt: "asc" }],
      select: { id: true, applicationNo: true, meritScore: true },
    });

    await db.$transaction(
      apps.map((app, idx) =>
        db.application.update({
          where: { id: app.id },
          data: { meritRank: idx + 1 },
        })
      )
    );

    await writeAuditLog({
      ctx,
      collegeId,
      module: "ADMISSIONS",
      action: "COMPUTE_MERIT_LIST",
      entityType: "Course",
      entityId: parsed.courseId,
      newValue: { sessionId: parsed.sessionId, rankedCount: apps.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      message: `Merit list generated for ${apps.length} applicant(s).`,
      rankedCount: apps.length,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
