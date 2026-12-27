import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeSubjectMarkOutcome } from "@/lib/exam-helpers";

export const dynamic = "force-dynamic";

const saveMarksSchema = z.object({
  scheduleId: z.string().min(1),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        theoryMarks: z.coerce.number().min(0).max(500).nullable().optional(),
        internalMarks: z.coerce.number().min(0).max(500).nullable().optional(),
        practicalMarks: z.coerce.number().min(0).max(500).nullable().optional(),
        isAbsent: z.boolean().default(false),
        remarks: z.string().trim().max(240).optional().or(z.literal("")),
      })
    )
    .min(1),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:read");
    const { id } = await context.params;
    const scheduleId = req.nextUrl.searchParams.get("scheduleId")?.trim();
    if (!scheduleId) {
      return NextResponse.json({ error: "scheduleId query parameter required." }, { status: 400 });
    }
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    const schedule = await db.examSchedule.findFirst({
      where: { id: scheduleId, examId: exam.id },
      include: { subject: { select: { code: true, name: true } } },
    });
    if (!schedule) return NextResponse.json({ error: "Subject schedule not found." }, { status: 404 });

    const [students, marks, cards] = await Promise.all([
      db.student.findMany({
        where: {
          collegeId: exam.collegeId,
          courseId: exam.courseId,
          sessionId: exam.sessionId,
          currentYear: exam.academicYear,
          status: "ACTIVE",
        },
        orderBy: { enrollmentNo: "asc" },
        select: { id: true, fullName: true, enrollmentNo: true },
      }),
      db.examMark.findMany({ where: { scheduleId: schedule.id } }),
      db.admitCard.findMany({
        where: { examId: exam.id },
        select: { studentId: true, eligibilityStatus: true, hallTicketNo: true },
      }),
    ]);

    const markByStu = new Map(marks.map((m) => [m.studentId, m]));
    const cardByStu = new Map(cards.map((c) => [c.studentId, c]));

    return NextResponse.json(
      {
        schedule,
        isLocked: exam.isLocked,
        rows: students.map((s) => {
          const m = markByStu.get(s.id);
          const c = cardByStu.get(s.id);
          return {
            studentId: s.id,
            fullName: s.fullName,
            enrollmentNo: s.enrollmentNo,
            hallTicketNo: c?.hallTicketNo ?? null,
            eligibilityStatus: c?.eligibilityStatus ?? "ELIGIBLE",
            theoryMarks: m?.theoryMarks !== null && m?.theoryMarks !== undefined ? Number(m.theoryMarks) : null,
            internalMarks: m?.internalMarks !== null && m?.internalMarks !== undefined ? Number(m.internalMarks) : null,
            practicalMarks: m?.practicalMarks !== null && m?.practicalMarks !== undefined ? Number(m.practicalMarks) : null,
            marksObtained: m ? Number(m.marksObtained) : 0,
            percentage: m?.percentage !== null && m?.percentage !== undefined ? Number(m.percentage) : 0,
            grade: m?.grade ?? "",
            isAbsent: m?.isAbsent ?? false,
            resultStatus: m?.resultStatus ?? "PASS",
            remarks: m?.remarks ?? "",
          };
        }),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("exams:marks");
    const { id } = await context.params;
    const exam = await db.exam.findUnique({ where: { id } });
    if (!exam) return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    if (exam.isLocked && String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Exam results are published and LOCKED. Only Super Admin can unlock to edit." },
        { status: 409 }
      );
    }

    const parsed = saveMarksSchema.parse(await req.json());
    const schedule = await db.examSchedule.findFirst({
      where: { id: parsed.scheduleId, examId: exam.id },
    });
    if (!schedule) {
      return NextResponse.json({ error: "Exam subject schedule not found." }, { status: 404 });
    }

    const thMax = Number(schedule.theoryMaxMarks);
    const thPass = Number(schedule.theoryPassMarks);
    const intMax = Number(schedule.internalMaxMarks);
    const intPass = Number(schedule.internalPassMarks);
    const prMax = Number(schedule.practicalMaxMarks);
    const prPass = Number(schedule.practicalPassMarks);

    for (const entry of parsed.entries) {
      if (!entry.isAbsent) {
        if (thMax > 0 && entry.theoryMarks !== null && entry.theoryMarks !== undefined && entry.theoryMarks > thMax) {
          return NextResponse.json({ error: `Theory marks cannot exceed ${thMax}.` }, { status: 400 });
        }
        if (intMax > 0 && entry.internalMarks !== null && entry.internalMarks !== undefined && entry.internalMarks > intMax) {
          return NextResponse.json({ error: `Internal marks cannot exceed ${intMax}.` }, { status: 400 });
        }
        if (prMax > 0 && entry.practicalMarks !== null && entry.practicalMarks !== undefined && entry.practicalMarks > prMax) {
          return NextResponse.json({ error: `Practical marks cannot exceed ${prMax}.` }, { status: 400 });
        }
      }
    }

    await db.$transaction(async (tx) => {
      for (const entry of parsed.entries) {
        const calc = computeSubjectMarkOutcome({
          theoryMarks: entry.theoryMarks ?? null,
          internalMarks: entry.internalMarks ?? null,
          practicalMarks: entry.practicalMarks ?? null,
          theoryMax: thMax,
          theoryPass: thPass,
          internalMax: intMax,
          internalPass: intPass,
          practicalMax: prMax,
          practicalPass: prPass,
          isAbsent: entry.isAbsent,
        });

        await tx.examMark.upsert({
          where: { scheduleId_studentId: { scheduleId: schedule.id, studentId: entry.studentId } },
          create: {
            collegeId: exam.collegeId,
            scheduleId: schedule.id,
            studentId: entry.studentId,
            theoryMarks: entry.isAbsent ? 0 : (thMax > 0 ? entry.theoryMarks ?? 0 : null),
            internalMarks: entry.isAbsent ? 0 : (intMax > 0 ? entry.internalMarks ?? 0 : null),
            practicalMarks: entry.isAbsent ? 0 : (prMax > 0 ? entry.practicalMarks ?? 0 : null),
            marksObtained: calc.totalObtained,
            percentage: calc.percentage,
            grade: calc.grade,
            isAbsent: entry.isAbsent,
            resultStatus: calc.resultStatus,
            remarks: entry.remarks || null,
            enteredById: ctx.userId,
          },
          update: {
            theoryMarks: entry.isAbsent ? 0 : (thMax > 0 ? entry.theoryMarks ?? 0 : null),
            internalMarks: entry.isAbsent ? 0 : (intMax > 0 ? entry.internalMarks ?? 0 : null),
            practicalMarks: entry.isAbsent ? 0 : (prMax > 0 ? entry.practicalMarks ?? 0 : null),
            marksObtained: calc.totalObtained,
            percentage: calc.percentage,
            grade: calc.grade,
            isAbsent: entry.isAbsent,
            resultStatus: calc.resultStatus,
            remarks: entry.remarks || null,
            updatedById: ctx.userId,
          },
        });
      }

      if (!exam.isLocked && exam.status !== "PUBLISHED") {
        await tx.exam.update({ where: { id: exam.id }, data: { status: "MARKS_ENTRY" } });
      }
    });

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

    return NextResponse.json({
      success: true,
      count: parsed.entries.length,
      message: `Saved marks for ${parsed.entries.length} student(s)!`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
