import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertRecordOwnership } from "@/lib/tenant";
import { ApplicationStatus, LeadStatus } from "@prisma/client";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:convert");
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const lead = await db.lead.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, code: true } },
        application: { select: { id: true, applicationNo: true } },
      },
    });
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }
    assertRecordOwnership(ctx, {
      collegeId: lead.collegeId,
      agentId: lead.agentId,
    });

    if (lead.application) {
      return NextResponse.json(
        { error: `Lead already converted (${lead.application.applicationNo}).` },
        { status: 409 }
      );
    }

    const courseId = (body.courseId as string | undefined) || lead.courseId;
    if (!courseId) {
      return NextResponse.json(
        { error: "Please select a course on the lead before converting." },
        { status: 400 }
      );
    }

    const course = await db.course.findFirst({
      where: { id: courseId, collegeId: lead.collegeId },
    });
    if (!course) {
      return NextResponse.json(
        { error: "Course does not belong to this college." },
        { status: 400 }
      );
    }

    const session =
      (body.sessionId
        ? await db.academicSession.findFirst({
            where: {
              id: String(body.sessionId),
              OR: [{ collegeId: lead.collegeId }, { collegeId: null }],
            },
          })
        : null) ??
      (await db.academicSession.findFirst({
        where: {
          OR: [{ collegeId: lead.collegeId }, { collegeId: null }],
          isCurrent: true,
        },
        orderBy: { collegeId: "desc" },
      }));

    if (!session) {
      return NextResponse.json(
        { error: "No active academic session found for this college." },
        { status: 400 }
      );
    }

    const application = await db.$transaction(async (tx) => {
      const count = await tx.application.count({
        where: { collegeId: lead.collegeId },
      });
      const year = new Date().getFullYear();
      const applicationNo = `${lead.college.code}-APP-${year}-${String(count + 1).padStart(4, "0")}`;

      const app = await tx.application.create({
        data: {
          collegeId: lead.collegeId,
          courseId: course.id,
          sessionId: session.id,
          leadId: lead.id,
          agentId: lead.agentId,
          applicationNo,
          currentStep: 1,
          status: ApplicationStatus.DRAFT,
          applicantName: lead.fullName,
          email: lead.email ?? `lead-${lead.id.slice(-6)}@pending.local`,
          phone: lead.phone,
          city: lead.city,
          state: lead.state,
        },
      });

      await tx.lead.update({
        where: { id: lead.id },
        data: { status: LeadStatus.CONVERTED },
      });

      return app;
    });

    await writeAuditLog({
      ctx,
      collegeId: lead.collegeId,
      module: "CRM",
      action: "CONVERT_LEAD_TO_APPLICATION",
      entityType: "Application",
      entityId: application.id,
      newValue: { leadId: lead.id, applicationNo: application.applicationNo },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: application }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
