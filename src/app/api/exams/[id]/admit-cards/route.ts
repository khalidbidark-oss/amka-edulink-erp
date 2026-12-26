import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:manage");
    const { id } = await context.params;
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    const students = await db.student.findMany({
      where: { collegeId: exam.collegeId, courseId: exam.courseId, sessionId: exam.sessionId, status: "ACTIVE" },
      orderBy: { enrollmentNo: "asc" },
      select: { id: true },
    });

    let issued = 0;
    for (let i = 0; i < students.length; i++) {
      const seatNo = `SEAT-${String(i + 1).padStart(3, "0")}`;
      await db.admitCard.upsert({
        where: { examId_studentId: { examId: exam.id, studentId: students[i].id } },
        update: {},
        create: {
          collegeId: exam.collegeId,
          examId: exam.id,
          studentId: students[i].id,
          seatNo,
        },
      });
      issued++;
    }

    return NextResponse.json({ issued }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
