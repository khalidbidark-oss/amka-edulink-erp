import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { examScheduleSchema } from "@/lib/validators/phase5";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:manage");
    const { id } = await context.params;
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    if (exam.isLocked) {
      return NextResponse.json({ error: "Exam is locked and cannot be modified." }, { status: 409 });
    }

    const body = await req.json();
    const parsed = examScheduleSchema.parse(body);

    const subject = await db.subject.findFirst({
      where: { id: parsed.subjectId, collegeId: exam.collegeId },
    });
    if (!subject) {
      return NextResponse.json({ error: "Subject not found in this college." }, { status: 400 });
    }

    const created = await db.examSchedule.create({
      data: {
        collegeId: exam.collegeId,
        examId: exam.id,
        subjectId: subject.id,
        examDate: new Date(parsed.examDate),
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomNo: parsed.roomNo,
        maxMarks: parsed.maxMarks,
        passMarks: parsed.passMarks,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
