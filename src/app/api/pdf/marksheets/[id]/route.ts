import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateMarksheetPdf } from "@/lib/pdf/exam-docs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:read");
    const { id } = await context.params;
    const result = await db.resultPublication.findUnique({
      where: { id },
      include: {
        college: { select: { name: true, code: true } },
        student: { select: { id: true, fullName: true, enrollmentNo: true } },
        exam: {
          include: {
            course: { select: { name: true, code: true } },
            session: { select: { label: true } },
            schedules: {
              include: {
                subject: true,
                marks: true,
              },
            },
          },
        },
      },
    });
    if (!result) return NextResponse.json({ error: "Marksheet not found" }, { status: 404 });
    assertCollegeAccess(ctx, result.collegeId);
    if (ctx.role === "STUDENT" && result.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const pdf = await generateMarksheetPdf({
      collegeName: result.college.name,
      collegeCode: result.college.code,
      examName: result.exam.name,
      sessionLabel: result.exam.session.label,
      courseName: result.exam.course.code,
      studentName: result.student.fullName,
      enrollmentNo: result.student.enrollmentNo,
      totalMarks: Number(result.totalMarks),
      maxTotal: Number(result.maxTotal),
      percentage: Number(result.percentage),
      overallGrade: result.overallGrade,
      resultStatus: result.resultStatus,
      publishedAt: result.publishedAt,
      subjects: result.exam.schedules.map((s) => {
        const m = s.marks.find((mk) => mk.studentId === result.studentId);
        return {
          code: s.subject.code,
          name: s.subject.name,
          maxMarks: Number(s.maxMarks),
          passMarks: Number(s.passMarks),
          marksObtained: m ? Number(m.marksObtained) : 0,
          grade: m?.grade ?? "AB",
          isAbsent: m?.isAbsent ?? true,
        };
      }),
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="marksheet-${result.student.enrollmentNo}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
