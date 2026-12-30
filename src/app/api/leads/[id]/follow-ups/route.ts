import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertRecordOwnership } from "@/lib/tenant";
import { followUpSchema } from "@/lib/validators/phase2";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:write");
    const { id } = await context.params;
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }
    assertRecordOwnership(ctx, {
      collegeId: lead.collegeId ?? "",
      agentId: lead.agentId,
    });
    if (!lead.collegeId) {
      return NextResponse.json(
        { error: "Follow-ups can only be logged once a college is assigned." },
        { status: 400 }
      );
    }
    const followUpCollegeId = lead.collegeId;

    const body = await req.json();
    const parsed = followUpSchema.parse(body);

    const nextDate = parsed.scheduledAt ? new Date(parsed.scheduledAt) : null;

    const [followUp] = await db.$transaction([
      db.leadFollowUp.create({
        data: {
          collegeId: followUpCollegeId,
          leadId: lead.id,
          userId: ctx.userId,
          notes: parsed.notes,
          outcome: parsed.outcome || null,
          scheduledAt: nextDate,
        },
      }),
      db.lead.update({
        where: { id: lead.id },
        data: {
          ...(parsed.markStatus ? { status: parsed.markStatus } : {}),
          ...(nextDate ? { nextFollowUpAt: nextDate } : {}),
        },
      }),
    ]);

    return NextResponse.json({ data: followUp }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
