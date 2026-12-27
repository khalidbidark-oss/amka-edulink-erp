import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:manage");
    const assignmentId = req.nextUrl.searchParams.get("assignmentId")?.trim();
    if (!assignmentId) return NextResponse.json({ error: "assignmentId required." }, { status: 400 });

    const assignment = await db.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        subject: { select: { code: true, name: true } },
        submissions: { include: { student: { select: { fullName: true, enrollmentNo: true } } }, orderBy: { submittedAt: "asc" } },
      },
    });
    if (!assignment) return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    assertCollegeAccess(ctx, assignment.collegeId);

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Assignment Marks");
    ws.columns = [
      { header: "Enrollment No.", key: "enroll", width: 18 },
      { header: "Student Name", key: "name", width: 28 },
      { header: "Submitted At", key: "at", width: 20 },
      { header: "Late?", key: "late", width: 8 },
      { header: "Status", key: "status", width: 14 },
      { header: `Marks (/${Number(assignment.maxMarks)})`, key: "marks", width: 14 },
      { header: "Feedback", key: "fb", width: 32 },
    ];
    ws.getRow(1).font = { bold: true };
    assignment.submissions.forEach((s) =>
      ws.addRow({
        enroll: s.student.enrollmentNo,
        name: s.student.fullName,
        at: s.submittedAt.toISOString().slice(0, 16).replace("T", " "),
        late: s.isLate ? "YES" : "NO",
        status: s.status,
        marks: s.marksObtained !== null ? Number(s.marksObtained) : "",
        fb: s.feedback || "",
      })
    );

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Assignment_Marks_${assignment.subject.code}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
