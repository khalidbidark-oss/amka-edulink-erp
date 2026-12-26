import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeLetterGrade, marksEntrySchema } from "@/lib/validators/phase5";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:marks");
    const { id } = await context.params;
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    // CRITICAL: Locked exam rejects ALL mark modifications
    if (exam.isLocked) {
      return NextResponse.json(
        { error: "Exam results are published and LOCKED. Marks cannot be modified." },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = marksEntrySchema.parse(body);

    const schedule = await db.examSchedule.findFirst({
      where: { id: parsed.scheduleId, examId: exam.id },
    });
    if (!schedule) {
      return NextResponse.json({ error: "Exam schedule not found." }, { status: 404 });
    }

    const maxMarks = Number(schedule.maxMarks);

    await db.$transaction(
      parsed.entries.map((entry) => {
        const clamped = entry.isAbsent ? 0 : Math.min(maxMarks, entry.marksObtained);
        const pct = maxMarks > 0 ? (clamped / maxMarks) * 100 : 0;
        const grade = computeLetterGrade(pct, entry.isAbsent);
        return db.examMark.upsert({
          where: { scheduleId_studentId: { scheduleId: schedule.id, studentId: entry.studentId } },
          update: { marksObtained: clamped, grade, isAbsent: entry.isAbsent, enteredById: ctx.userId },
          create: {
            collegeId: exam.collegeId,
            scheduleId: schedule.id,
            studentId: entry.studentId,
            marksObtained: clamped,
            grade,
            isAbsent: entry.isAbsent,
            enteredById: ctx.userId,
          },
        });
      })
    );

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "MARKS_ENTERED",
      entityType: "ExamSchedule",
      entityId: schedule.id,
      newValue: { examId: exam.id, entriesCount: parsed.entries.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, count: parsed.entries.length });
  } catch (err) {
    return handleApiError(err);
  }
}
