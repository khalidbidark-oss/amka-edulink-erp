import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeSubjectMarkOutcome } from "@/lib/exam-helpers";

export const dynamic = "force-dynamic";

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
      return NextResponse.json({ error: "Exam is locked. Unlock before importing marks." }, { status: 409 });
    }

    const fd = await req.formData();
    const scheduleId = String(fd.get("scheduleId") ?? "").trim();
    const file = fd.get("file");
    if (!scheduleId || !(file instanceof File)) {
      return NextResponse.json({ error: "Select a subject schedule and upload an .xlsx file." }, { status: 400 });
    }

    const schedule = await db.examSchedule.findFirst({ where: { id: scheduleId, examId: exam.id } });
    if (!schedule) return NextResponse.json({ error: "Schedule not found." }, { status: 404 });

    const buf = Buffer.from(await file.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet) return NextResponse.json({ error: "Empty workbook." }, { status: 400 });

    const students = await db.student.findMany({
      where: { collegeId: exam.collegeId, courseId: exam.courseId },
      select: { id: true, enrollmentNo: true },
    });
    const stuByEnroll = new Map(students.map((s) => [s.enrollmentNo.toUpperCase(), s.id]));

    const thMax = Number(schedule.theoryMaxMarks);
    const thPass = Number(schedule.theoryPassMarks);
    const intMax = Number(schedule.internalMaxMarks);
    const intPass = Number(schedule.internalPassMarks);
    const prMax = Number(schedule.practicalMaxMarks);
    const prPass = Number(schedule.practicalPassMarks);

    let imported = 0;
    const errors: string[] = [];

    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const enroll = String(row.getCell(1).value ?? "").trim().toUpperCase();
      if (!enroll) continue;
      const studentId = stuByEnroll.get(enroll);
      if (!studentId) {
        errors.push(`Row ${r}: Enrollment "${enroll}" not found.`);
        continue;
      }
      const absentRaw = String(row.getCell(6).value ?? "").trim().toUpperCase();
      const isAbsent = absentRaw === "YES" || absentRaw === "AB" || absentRaw === "TRUE" || absentRaw === "1";
      const th = thMax > 0 ? Number(row.getCell(3).value ?? 0) : null;
      const intl = intMax > 0 ? Number(row.getCell(4).value ?? 0) : null;
      const pr = prMax > 0 ? Number(row.getCell(5).value ?? 0) : null;

      if (!isAbsent) {
        if ((th !== null && (th < 0 || th > thMax)) || (intl !== null && (intl < 0 || intl > intMax)) || (pr !== null && (pr < 0 || pr > prMax))) {
          errors.push(`Row ${r} (${enroll}): Marks exceed configured Max Marks.`);
          continue;
        }
      }

      const calc = computeSubjectMarkOutcome({
        theoryMarks: th,
        internalMarks: intl,
        practicalMarks: pr,
        theoryMax: thMax,
        theoryPass: thPass,
        internalMax: intMax,
        internalPass: intPass,
        practicalMax: prMax,
        practicalPass: prPass,
        isAbsent,
      });

      await db.examMark.upsert({
        where: { scheduleId_studentId: { scheduleId: schedule.id, studentId } },
        create: {
          collegeId: exam.collegeId,
          scheduleId: schedule.id,
          studentId,
          theoryMarks: isAbsent ? 0 : th,
          internalMarks: isAbsent ? 0 : intl,
          practicalMarks: isAbsent ? 0 : pr,
          marksObtained: calc.totalObtained,
          percentage: calc.percentage,
          grade: calc.grade,
          isAbsent,
          resultStatus: calc.resultStatus,
          enteredById: ctx.userId,
        },
        update: {
          theoryMarks: isAbsent ? 0 : th,
          internalMarks: isAbsent ? 0 : intl,
          practicalMarks: isAbsent ? 0 : pr,
          marksObtained: calc.totalObtained,
          percentage: calc.percentage,
          grade: calc.grade,
          isAbsent,
          resultStatus: calc.resultStatus,
          updatedById: ctx.userId,
        },
      });
      imported++;
    }

    await writeAuditLog({
      ctx,
      collegeId: exam.collegeId,
      module: "EXAMS",
      action: "IMPORT_MARKS_EXCEL",
      entityType: "ExamSchedule",
      entityId: schedule.id,
      newValue: { imported, errorCount: errors.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      imported,
      errors,
      message: `Imported ${imported} student mark(s)${errors.length > 0 ? ` (${errors.length} row(s) skipped)` : ""}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
