import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("lms:submit");
    if (!ctx.studentProfileId) {
      return NextResponse.json(
        { error: "Only enrolled students can submit assignments." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const assignment = await db.assignment.findUnique({ where: { id } });
    if (!assignment) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    assertCollegeAccess(ctx, assignment.collegeId);

    const body = await req.json();
    const answerText = String(body.answerText ?? "").trim();
    if (!answerText) {
      return NextResponse.json({ error: "Please provide your submission response." }, { status: 400 });
    }

    const sub = await db.assignmentSubmission.upsert({
      where: {
        assignmentId_studentId: {
          assignmentId: assignment.id,
          studentId: ctx.studentProfileId,
        },
      },
      update: { answerText, submittedAt: new Date() },
      create: {
        collegeId: assignment.collegeId,
        assignmentId: assignment.id,
        studentId: ctx.studentProfileId,
        answerText,
      },
    });

    return NextResponse.json({ data: sub }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
