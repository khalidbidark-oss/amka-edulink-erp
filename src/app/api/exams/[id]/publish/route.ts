import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeLetterGrade } from "@/lib/validators/phase5";
import { ExamResultStatus } from "@prisma/client";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:publish");
    const { id } = await context.params;
    const exam = await db.exam.findUnique({
      where: { id },
      include: {
        schedules: {
          include: { marks: true },
        },
      },
    });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    if (exam.isLocked) {
      return NextResponse.json({ error: "Results are already published and locked." }, { status: 409 });
    }

    const studentIds = new Set<string>();
    for (const s of exam.schedules) {
      for (const m of s.marks) studentIds.add(m.studentId);
    }

    if (studentIds.size === 0) {
      return NextResponse.json(
        { error: "Enter marks for at least one student before publishing results." },
        { status: 400 }
      );
    }

    const maxTotal = exam.schedules.reduce((sum, s) => sum + Number(s.maxMarks), 0);

    await db.$transaction(async (tx) => {
      for (const studentId of studentIds) {
        let totalObt = 0;
        let failedAny = false;

        for (const s of exam.schedules) {
          const mark = s.marks.find((m) => m.studentId === studentId);
          const obt = mark ? Number(mark.marksObtained) : 0;
          totalObt += obt;
          if (!mark || mark.isAbsent || obt < Number(s.passMarks)) {
            failedAny = true;
          }
        }

        const pct = maxTotal > 0 ? Math.round((totalObt / maxTotal) * 10000) / 100 : 0;
        const overallGrade = computeLetterGrade(pct, false);
        const resultStatus = failedAny ? ExamResultStatus.FAIL : ExamResultStatus.PASS;

        await tx.resultPublication.upsert({
          where: { examId_studentId: { examId: exam.id, studentId } },
          update: { totalMarks: totalObt, maxTotal, percentage: pct, overallGrade, resultStatus, publishedAt: new Date() },
          create: {
            collegeId: exam.collegeId,
            examId: exam.id,
            studentId,
            totalMarks: totalObt,
            maxTotal,
            percentage: pct,
            overallGrade,
            resultStatus,
          },
        });
      }

      await tx.exam.update({
        where: { id: exam.id },
        data: { isPublished: true, isLocked: true, publishedAt: new Date() },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "RESULT_PUBLISHED_AND_LOCKED",
      entityType: "Exam",
      entityId: exam.id,
      newValue: { studentsPublished: studentIds.size, isLocked: true },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      studentsPublished: studentIds.size,
      isLocked: true,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
