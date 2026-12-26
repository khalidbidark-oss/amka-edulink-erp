import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateAdmitCardPdf } from "@/lib/pdf/exam-docs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:read");
    const { id } = await context.params;
    const admit = await db.admitCard.findUnique({
      where: { id },
      include: {
        college: { select: { name: true, code: true } },
        student: { select: { id: true, fullName: true, enrollmentNo: true } },
        exam: {
          include: {
            course: { select: { name: true, code: true } },
            session: { select: { label: true } },
            schedules: { orderBy: { examDate: "asc" }, include: { subject: true } },
          },
        },
      },
    });
    if (!admit) return NextResponse.json({ error: "Admit card not found" }, { status: 404 });
    assertCollegeAccess(ctx, admit.collegeId);
    if (ctx.role === "STUDENT" && admit.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const pdf = await generateAdmitCardPdf({
      collegeName: admit.college.name,
      collegeCode: admit.college.code,
      examName: admit.exam.name,
      sessionLabel: admit.exam.session.label,
      courseName: `${admit.exam.course.name} (${admit.exam.course.code})`,
      studentName: admit.student.fullName,
      enrollmentNo: admit.student.enrollmentNo,
      seatNo: admit.seatNo,
      schedules: admit.exam.schedules.map((s) => ({
        date: s.examDate.toISOString().slice(0, 10),
        time: `${s.startTime}–${s.endTime}`,
        subjectCode: s.subject.code,
        subjectName: s.subject.name,
        roomNo: s.roomNo,
      })),
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="admit-${admit.student.enrollmentNo}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
