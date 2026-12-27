import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { gradeSubmissionSchema } from "@/lib/validators/phase4";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("lms:manage");
    const { id } = await context.params;
    const existing = await db.assignmentSubmission.findUnique({
      where: { id },
      include: { assignment: { select: { maxMarks: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = gradeSubmissionSchema.parse(body);

    if (parsed.marksObtained > Number(existing.assignment.maxMarks)) {
      return NextResponse.json(
        { error: `Marks cannot exceed max marks (${existing.assignment.maxMarks}).` },
        { status: 400 }
      );
    }

    const updated = await db.assignmentSubmission.update({
      where: { id },
      data: {
        marksObtained: parsed.marksObtained,
        feedback: parsed.feedback || null,
        status: body.requestResubmit ? "RESUBMIT_REQUESTED" : "GRADED",
        gradedById: ctx.userId,
        gradedAt: new Date(),
      },
    });
    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
