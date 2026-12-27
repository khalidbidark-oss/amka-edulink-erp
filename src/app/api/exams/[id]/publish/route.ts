import { NextRequest, NextResponse } from "next/server";
import { ExamResultStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { computeLetterGradeAndPoints } from "@/lib/exam-helpers";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can compile, publish, and lock exam results." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const exam = await db.exam.findUnique({
      where: { id },
      include: {
        schedules: {
          include: {
            subject: { select: { id: true, code: true, name: true } },
            marks: true,
          },
        },
      },
    });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });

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

    const compiled: Array<{
      studentId: string;
      totalObt: number;
      pct: number;
      grade: string;
      division: string;
      backlogCount: number;
      backlogSubjects: Array<{ code: string; name: string; status: string }>;
      resultStatus: ExamResultStatus;
    }> = [];

    for (const studentId of studentIds) {
      let totalObt = 0;
      const backlogSubjects: Array<{ code: string; name: string; status: string }> = [];

      for (const s of exam.schedules) {
        const mark = s.marks.find((m) => m.studentId === studentId);
        const obt = mark ? Number(mark.marksObtained) : 0;
        totalObt += obt;
        const failed =
          !mark ||
          mark.isAbsent ||
          mark.resultStatus !== "PASS" ||
          obt < Number(s.passMarks);
        if (failed) {
          backlogSubjects.push({
            code: s.subject.code,
            name: s.subject.name,
            status: !mark || mark.isAbsent ? "ABSENT" : "FAIL",
          });
        }
      }

      const pct = maxTotal > 0 ? Math.round((totalObt / maxTotal) * 10000) / 100 : 0;
      const { grade, division } = computeLetterGradeAndPoints(pct, false);
      const backlogCount = backlogSubjects.length;
      const resultStatus: ExamResultStatus =
        backlogCount === 0 ? ExamResultStatus.PASS : ExamResultStatus.FAIL;

      compiled.push({
        studentId,
        totalObt: Math.round(totalObt * 100) / 100,
        pct,
        grade: backlogCount === 0 ? grade : "F",
        division: backlogCount === 0 ? division : backlogCount <= 2 ? "Pass w/ Backlogs" : "Fail",
        backlogCount,
        backlogSubjects,
        resultStatus,
      });
    }

    // Assign Class Rank (passing students ranked first by percentage descending)
    const sorted = [...compiled].sort((a, b) => {
      if ((a.backlogCount === 0) !== (b.backlogCount === 0)) {
        return a.backlogCount === 0 ? -1 : 1;
      }
      return b.pct - a.pct;
    });
    const rankMap = new Map<string, number>();
    sorted.forEach((row, idx) => {
      if (row.backlogCount === 0) rankMap.set(row.studentId, idx + 1);
    });

    const publishedAt = new Date();
    await db.$transaction(async (tx) => {
      for (const row of compiled) {
        await tx.resultPublication.upsert({
          where: { examId_studentId: { examId: exam.id, studentId: row.studentId } },
          create: {
            collegeId: exam.collegeId,
            examId: exam.id,
            studentId: row.studentId,
            totalMarks: row.totalObt,
            maxTotal,
            percentage: row.pct,
            overallGrade: row.grade,
            overallDivision: row.division,
            backlogCount: row.backlogCount,
            backlogSubjectsJson: row.backlogSubjects as unknown as object,
            classRank: rankMap.get(row.studentId) ?? null,
            resultStatus: row.resultStatus,
            publishedAt,
          },
          update: {
            totalMarks: row.totalObt,
            maxTotal,
            percentage: row.pct,
            overallGrade: row.grade,
            overallDivision: row.division,
            backlogCount: row.backlogCount,
            backlogSubjectsJson: row.backlogSubjects as unknown as object,
            classRank: rankMap.get(row.studentId) ?? null,
            resultStatus: row.resultStatus,
            publishedAt,
          },
        });
      }

      await tx.exam.update({
        where: { id: exam.id },
        data: {
          status: "LOCKED",
          isPublished: true,
          isLocked: true,
          publishedAt,
          publishedById: ctx.userId,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "RESULT_PUBLISHED_AND_LOCKED",
      entityType: "Exam",
      entityId: exam.id,
      newValue: { studentsPublished: compiled.length, isLocked: true },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      studentsPublished: compiled.length,
      isLocked: true,
      message: `Compiled, ranked & published results for ${compiled.length} student(s)!`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
