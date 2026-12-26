import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { applicationReviewSchema } from "@/lib/validators/phase2";
import { ApplicationStatus } from "@prisma/client";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:verify");
    const { id } = await context.params;
    const existing = await db.application.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    if (existing.status === ApplicationStatus.CONFIRMED) {
      return NextResponse.json(
        { error: "Confirmed admissions cannot be reverted here." },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = applicationReviewSchema.parse(body);

    if (parsed.status === ApplicationStatus.REJECTED && !parsed.rejectionReason) {
      return NextResponse.json(
        { error: "A rejection reason is required when rejecting an application." },
        { status: 400 }
      );
    }

    const allowedReviewStatuses: ApplicationStatus[] = [
      ApplicationStatus.UNDER_REVIEW,
      ApplicationStatus.APPROVED,
      ApplicationStatus.WAITLISTED,
      ApplicationStatus.REJECTED,
    ];
    if (!allowedReviewStatuses.includes(parsed.status)) {
      return NextResponse.json({ error: "Invalid review status." }, { status: 400 });
    }

    const updated = await db.application.update({
      where: { id },
      data: {
        status: parsed.status,
        rejectionReason:
          parsed.status === ApplicationStatus.REJECTED
            ? parsed.rejectionReason || null
            : null,
      },
      select: { id: true, applicationNo: true, status: true, rejectionReason: true },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ADMISSIONS",
      action: `APPLICATION_${parsed.status}`,
      entityType: "Application",
      entityId: id,
      oldValue: { status: existing.status },
      newValue: updated,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
