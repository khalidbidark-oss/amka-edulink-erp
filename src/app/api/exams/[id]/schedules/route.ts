import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const scheduleSchema = z.object({
  subjectId: z.string().min(1, "Subject is required"),
  examDate: z.string().min(1, "Exam date is required"),
  startTime: z.string().min(4).max(10),
  endTime: z.string().min(4).max(10),
  roomId: z.string().trim().optional().nullable(),
  roomNo: z.string().trim().max(40).optional().or(z.literal("")),
  invigilatorFacultyId: z.string().trim().optional().nullable(),
  theoryMaxMarks: z.coerce.number().min(0).max(500).default(80),
  theoryPassMarks: z.coerce.number().min(0).max(500).default(40),
  internalMaxMarks: z.coerce.number().min(0).max(500).default(20),
  internalPassMarks: z.coerce.number().min(0).max(500).default(10),
  practicalMaxMarks: z.coerce.number().min(0).max(500).default(0),
  practicalPassMarks: z.coerce.number().min(0).max(500).default(0),
});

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

    if (exam.isLocked && String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Exam is locked and cannot be modified." }, { status: 409 });
    }

    const parsed = scheduleSchema.parse(await req.json());
    const [subject, room] = await Promise.all([
      db.subject.findFirst({ where: { id: parsed.subjectId, collegeId: exam.collegeId } }),
      parsed.roomId
        ? db.collegeRoom.findFirst({ where: { id: parsed.roomId, collegeId: exam.collegeId } })
        : Promise.resolve(null),
    ]);
    if (!subject) {
      return NextResponse.json({ error: "Subject not found in this college." }, { status: 400 });
    }

    const totalMax =
      parsed.theoryMaxMarks + parsed.internalMaxMarks + parsed.practicalMaxMarks;
    const totalPass =
      parsed.theoryPassMarks + parsed.internalPassMarks + parsed.practicalPassMarks;
    if (totalMax <= 0) {
      return NextResponse.json({ error: "Total max marks must be greater than 0." }, { status: 400 });
    }

    const roomNo = room ? room.roomCode : parsed.roomNo?.trim() || "HALL-1";

    const created = await db.examSchedule.upsert({
      where: { examId_subjectId: { examId: exam.id, subjectId: subject.id } },
      create: {
        collegeId: exam.collegeId,
        examId: exam.id,
        subjectId: subject.id,
        examDate: new Date(`${parsed.examDate}T00:00:00.000Z`),
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomId: room?.id ?? null,
        roomNo,
        invigilatorFacultyId: parsed.invigilatorFacultyId || null,
        theoryMaxMarks: parsed.theoryMaxMarks,
        theoryPassMarks: parsed.theoryPassMarks,
        internalMaxMarks: parsed.internalMaxMarks,
        internalPassMarks: parsed.internalPassMarks,
        practicalMaxMarks: parsed.practicalMaxMarks,
        practicalPassMarks: parsed.practicalPassMarks,
        maxMarks: totalMax,
        passMarks: totalPass,
      },
      update: {
        examDate: new Date(`${parsed.examDate}T00:00:00.000Z`),
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomId: room?.id ?? null,
        roomNo,
        invigilatorFacultyId: parsed.invigilatorFacultyId || null,
        theoryMaxMarks: parsed.theoryMaxMarks,
        theoryPassMarks: parsed.theoryPassMarks,
        internalMaxMarks: parsed.internalMaxMarks,
        internalPassMarks: parsed.internalPassMarks,
        practicalMaxMarks: parsed.practicalMaxMarks,
        practicalPassMarks: parsed.practicalPassMarks,
        maxMarks: totalMax,
        passMarks: totalPass,
      },
      include: {
        subject: { select: { code: true, name: true } },
        room: { select: { roomCode: true, roomName: true } },
        invigilatorFaculty: { select: { fullName: true } },
      },
    });

    if (exam.status === "DRAFT") {
      await db.exam.update({ where: { id: exam.id }, data: { status: "SCHEDULED" } });
    }

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "UPSERT_DATE_SHEET",
      entityType: "ExamSchedule",
      entityId: created.id,
      newValue: { examId: exam.id, subject: subject.name, totalMax, totalPass },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: "Subject added to Date Sheet!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
