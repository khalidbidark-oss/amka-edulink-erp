import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:read");
    if (ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden for student accounts." }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "tr").toLowerCase();
    const examId = sp.get("examId")?.trim();
    const scheduleId = sp.get("scheduleId")?.trim();

    if (!examId) {
      return NextResponse.json({ error: "examId query parameter required." }, { status: 400 });
    }

    const exam = await db.exam.findUnique({
      where: { id: examId },
      include: {
        college: { select: { name: true, code: true } },
        course: { select: { name: true, code: true } },
        session: { select: { label: true } },
        schedules: {
          orderBy: { examDate: "asc" },
          include: {
            subject: { select: { code: true, name: true } },
            marks: true,
          },
        },
        results: {
          orderBy: [{ classRank: "asc" }, { percentage: "desc" }],
          include: { student: { select: { fullName: true, enrollmentNo: true } } },
        },
      },
    });
    if (!exam) return NextResponse.json({ error: "Exam cycle not found." }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    const wb = new ExcelJS.Workbook();
    wb.creator = "AMKA EduLink ERP";

    if (type === "template") {
      const sch = exam.schedules.find((s) => s.id === scheduleId) ?? exam.schedules[0];
      if (!sch) {
        return NextResponse.json({ error: "Add at least one subject to the Date Sheet first." }, { status: 400 });
      }
      const students = await db.student.findMany({
        where: {
          collegeId: exam.collegeId,
          courseId: exam.courseId,
          sessionId: exam.sessionId,
          currentYear: exam.academicYear,
          status: "ACTIVE",
        },
        orderBy: { enrollmentNo: "asc" },
        select: { id: true, fullName: true, enrollmentNo: true },
      });
      const markByStu = new Map(sch.marks.map((m) => [m.studentId, m]));

      const ws = wb.addWorksheet("Marks Entry");
      // Columns 1..6 match POST /api/exams/[id]/marks/import strictly!
      ws.columns = [
        { header: "Enrollment No.", key: "enroll", width: 20 },
        { header: "Student Name", key: "name", width: 28 },
        { header: `Theory (Max ${Number(sch.theoryMaxMarks)})`, key: "theory", width: 16 },
        { header: `Internal (Max ${Number(sch.internalMaxMarks)})`, key: "internal", width: 16 },
        { header: `Practical (Max ${Number(sch.practicalMaxMarks)})`, key: "practical", width: 16 },
        { header: "Absent (YES/NO)", key: "absent", width: 16 },
      ];
      ws.getRow(1).font = { bold: true };
      for (const st of students) {
        const m = markByStu.get(st.id);
        ws.addRow({
          enroll: st.enrollmentNo,
          name: st.fullName,
          theory: m && !m.isAbsent && m.theoryMarks !== null ? Number(m.theoryMarks) : "",
          internal: m && !m.isAbsent && m.internalMarks !== null ? Number(m.internalMarks) : "",
          practical: m && !m.isAbsent && m.practicalMarks !== null ? Number(m.practicalMarks) : "",
          absent: m?.isAbsent ? "YES" : "NO",
        });
      }

      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Marks_Template_${sch.subject.code}.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // Default: Tabulation Register (TR) Excel
    const ws = wb.addWorksheet("Tabulation Register");
    const columns: Array<{ header: string; key: string; width: number }> = [
      { header: "Rank", key: "rank", width: 8 },
      { header: "Enrollment No.", key: "enroll", width: 18 },
      { header: "Student Name", key: "name", width: 28 },
    ];
    exam.schedules.forEach((s) => {
      columns.push({
        header: `${s.subject.code} (Max ${Number(s.maxMarks)})`,
        key: `sub_${s.subject.code}`,
        width: 18,
      });
    });
    columns.push(
      { header: "Grand Total", key: "total", width: 14 },
      { header: "Max Total", key: "max", width: 12 },
      { header: "Percentage %", key: "pct", width: 13 },
      { header: "Grade", key: "grade", width: 9 },
      { header: "Division", key: "division", width: 18 },
      { header: "Backlogs", key: "bkls", width: 10 },
      { header: "Result Status", key: "status", width: 20 }
    );
    ws.columns = columns;
    ws.getRow(1).font = { bold: true };

    for (const pub of exam.results) {
      const row: Record<string, string | number> = {
        rank: pub.classRank ?? "",
        enroll: pub.student.enrollmentNo,
        name: pub.student.fullName,
        total: Number(pub.totalMarks),
        max: Number(pub.maxTotal),
        pct: Number(pub.percentage),
        grade: pub.overallGrade,
        division: pub.overallDivision || "",
        bkls: pub.backlogCount,
        status: pub.resultStatus.replace(/_/g, " "),
      };
      for (const s of exam.schedules) {
        const m = s.marks.find((mk) => mk.studentId === pub.studentId);
        row[`sub_${s.subject.code}`] = !m ? "—" : m.isAbsent ? "AB" : Number(m.marksObtained);
      }
      ws.addRow(row);
    }

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Tabulation_Register_${exam.course.code}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
