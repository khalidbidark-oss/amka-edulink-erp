import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const records = await db.attendanceRecord.findMany({
      where,
      orderBy: { session: { date: "desc" } },
      take: 1000,
      include: {
        college: { select: { code: true } },
        student: { select: { enrollmentNo: true, fullName: true, course: { select: { code: true } } } },
        session: { select: { date: true, subject: { select: { code: true } } } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Attendance Report",
      [
        { header: "Date", key: "date", width: 14 },
        { header: "College", key: "college", width: 12 },
        { header: "Enrollment No", key: "enrollmentNo", width: 18 },
        { header: "Student", key: "student", width: 24 },
        { header: "Course", key: "course", width: 12 },
        { header: "Subject", key: "subject", width: 14 },
        { header: "Status", key: "status", width: 12 },
      ],
      records.map((r) => ({
        date: r.session.date.toISOString().slice(0, 10),
        college: r.college.code,
        enrollmentNo: r.student.enrollmentNo,
        student: r.student.fullName,
        course: r.student.course.code,
        subject: r.session.subject?.code ?? "DAILY",
        status: r.status,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-attendance.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
