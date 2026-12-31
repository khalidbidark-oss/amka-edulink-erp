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

    const student = await db.student.findUnique({
      where: { id: sp.studentId },
      select: { id: true, collegeId: true, courseId: true, sessionId: true, currentYear: true },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const [attendanceRecords, timetableSlots, examMarks, admitCards, studyMaterials] =
      await Promise.all([
        db.attendanceRecord.findMany({
          where: { studentId: sp.studentId },
          include: {
            session: {
              select: {
                date: true,
                subject: { select: { name: true, code: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 40,
        }),
        db.timetableSlot.findMany({
          where: {
            collegeId: student.collegeId,
            courseId: student.courseId,
            status: "ACTIVE",
          },
          include: {
            subject: { select: { name: true, code: true } },
          },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        }),
        db.examMark.findMany({
          where: { studentId: sp.studentId },
          include: {
            schedule: {
              include: {
                exam: { select: { name: true, examType: true, status: true } },
                subject: { select: { name: true, code: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        db.admitCard.findMany({
          where: { studentId: sp.studentId },
          include: { exam: { select: { id: true, name: true, examType: true } } },
          orderBy: { issuedAt: "desc" },
        }),
        db.studyMaterial.findMany({
          where: {
            collegeId: student.collegeId,
            courseId: student.courseId,
            isPublished: true,
          },
          include: { subject: { select: { name: true, code: true } } },
          orderBy: { createdAt: "desc" },
          take: 30,
        }),
      ]);

    const total = attendanceRecords.length;
    const present = attendanceRecords.filter(
      (r) => r.status === "PRESENT" || r.status === "LATE"
    ).length;

    return NextResponse.json(
      {
        enabledCollegeModules: sp.enabledCollegeModules,
        attendance: {
          total,
          present,
          percentage: total > 0 ? Math.round((present / total) * 100) : 100,
          records: attendanceRecords.map((r) => ({
            id: r.id,
            status: r.status,
            date: r.session.date.toISOString().slice(0, 10),
            subjectName: r.session.subject?.name ?? "Class Session",
          })),
        },
        timetable: timetableSlots.map((t) => ({
          id: t.id,
          dayOfWeek: t.dayOfWeek,
          startTime: t.startTime,
          endTime: t.endTime,
          subjectName: t.subject?.name ?? "Subject",
          facultyName: "Assigned Faculty",
          roomName: t.roomNo || "Classroom",
        })),
        exams: {
          admitCards: admitCards.map((ac) => ({
            id: ac.id,
            examTitle: ac.exam.name,
            examType: ac.exam.examType,
            eligibilityStatus: ac.eligibilityStatus,
          })),
          marks: examMarks.map((m) => ({
            id: m.id,
            examTitle: m.schedule.exam.name,
            subjectName: m.schedule.subject?.name ?? "Subject",
            marksObtained: m.isAbsent ? null : toNum(m.marksObtained),
            maxMarks: toNum(m.schedule.maxMarks),
            grade: m.grade,
            resultStatus: m.resultStatus,
          })),
        },
        studyMaterials: studyMaterials.map((sm) => ({
          id: sm.id,
          title: sm.title,
          materialType: sm.materialType,
          subjectName: sm.subject?.name ?? "General",
          fileUrl: sm.externalUrl ?? null,
          createdAt: sm.createdAt.toISOString().slice(0, 10),
        })),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
