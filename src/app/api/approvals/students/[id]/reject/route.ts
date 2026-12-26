import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LeadStatus, Prisma, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "Please provide a rejection reason (min 3 characters)").max(400),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== UserRole.COLLEGE_ADMIN && ctx.role !== UserRole.ADMISSION_STAFF) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = rejectSchema.parse(body);
    const ipAddress = await getRequestIp();

    const existing = await db.lead.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Student registration not found." }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, existing.collegeId);
    }
    if (existing.approvalStatus === "APPROVED" || existing.approvedStudentId) {
      return NextResponse.json(
        { error: "Cannot reject a registration that is already approved & admitted." },
        { status: 409 }
      );
    }

    const updated = await db.$transaction(async (tx) => {
      const lead = await tx.lead.update({
        where: { id },
        data: {
          approvalStatus: "REJECTED",
          status: LeadStatus.LOST,
          rejectionReason: parsed.reason,
          reviewedById: ctx.userId,
          reviewedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          collegeId: existing.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "APPROVALS",
          action: "REJECT_STUDENT_REGISTRATION",
          entityType: "Lead",
          entityId: id,
          oldValue: { approvalStatus: existing.approvalStatus } as Prisma.InputJsonValue,
          newValue: { approvalStatus: "REJECTED", reason: parsed.reason } as Prisma.InputJsonValue,
          ipAddress,
        },
      });
      return lead;
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: "Student registration marked as Rejected.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
