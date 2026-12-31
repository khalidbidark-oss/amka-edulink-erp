import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireStudentPortalContext } from "@/lib/student-portal-auth";
import { toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sp = await requireStudentPortalContext();
    if (sp.subscriptionLocked) {
      return NextResponse.json(
        { error: sp.lockReason || "College subscription is currently suspended.", locked: true },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [student, feeAssignments, payments, attendanceRecords, documents, upcomingExams] =
      await Promise.all([
        db.student.findUnique({
          where: { id: sp.studentId },
          select: {
            id: true,
            enrollmentNo: true,
            rollNo: true,
            fullName: true,
            email: true,
            phone: true,
            photoKey: true,
            currentYear: true,
            currentSemester: true,
            status: true,
            college: { select: { id: true, name: true, code: true, city: true, state: true } },
            course: { select: { id: true, name: true, code: true, department: true } },
            session: { select: { id: true, label: true } },
            campus: { select: { id: true, name: true, code: true } },
            section: { select: { id: true, name: true } },
          },
        }),
        db.studentFeeAssignment.findMany({
          where: { studentId: sp.studentId },
          select: { netAmount: true },
        }),
        db.payment.findMany({
          where: { studentId: sp.studentId, status: "CAPTURED" },
          select: { amount: true },
        }),
        db.attendanceRecord.findMany({
          where: { studentId: sp.studentId },
          select: { status: true },
        }),
        db.document.findMany({
          where: { studentId: sp.studentId },
          select: { id: true, verificationStatus: true },
        }),
        db.examSchedule.findMany({
          where: {
            exam: { collegeId: sp.collegeId },
            examDate: { gte: new Date() },
          },
          include: {
            exam: { select: { name: true, examType: true } },
            subject: { select: { name: true, code: true } },
          },
          orderBy: { examDate: "asc" },
          take: 5,
        }),
      ]);

    const totalFee = feeAssignments.reduce((s, f) => s + toNum(f.netAmount), 0);
    const paidFee = payments.reduce((s, p) => s + toNum(p.amount), 0);
    const pendingFee = Math.max(0, totalFee - paidFee);

    const totalAtt = attendanceRecords.length;
    const presentAtt = attendanceRecords.filter(
      (a) => a.status === "PRESENT" || a.status === "LATE"
    ).length;
    const attendancePct = totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : 100;

    const verifiedDocs = documents.filter((d) => d.verificationStatus === "APPROVED").length;

    return NextResponse.json(
      {
        student,
        kpis: {
          totalFee,
          paidFee,
          pendingFee,
          attendancePct,
          totalAttendanceSessions: totalAtt,
          totalDocs: documents.length,
          verifiedDocs,
        },
        upcomingExams: upcomingExams.map((e) => ({
          id: e.id,
          examTitle: e.exam.name,
          examType: e.exam.examType,
          subjectName: e.subject?.name ?? "Subject",
          subjectCode: e.subject?.code ?? "",
          examDate: e.examDate.toISOString().slice(0, 10),
        })),
        enabledCollegeModules: sp.enabledCollegeModules,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
