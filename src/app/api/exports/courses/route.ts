import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const tenantWhere = buildCollegeWhere(ctx, requestedCollegeId);

    const courses = await db.course.findMany({
      where: tenantWhere,
      orderBy: [{ college: { code: "asc" } }, { code: "asc" }],
      include: {
        college: { select: { name: true, code: true } },
        university: { select: { code: true } },
        feeStructures: {
          where: { isActive: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    const rows = courses.map((c) => ({
      collegeCode: c.college.code,
      collegeName: c.college.name,
      university: c.university.code,
      courseCode: c.code,
      courseName: c.name,
      department: c.department,
      level: c.level,
      durationMonths: c.durationMonths,
      totalSeats: c.totalSeats,
      filledSeats: c.filledSeats,
      availableSeats: Math.max(0, c.totalSeats - c.filledSeats),
      annualFeeINR: c.feeStructures[0] ? Number(c.feeStructures[0].totalAmount) : 0,
      eligibility: c.eligibility,
      status: c.isActive ? "Active" : "Inactive",
    }));

    const buffer = await buildExcelBuffer(
      "Courses & Fees",
      [
        { header: "College Code", key: "collegeCode", width: 14 },
        { header: "College Name", key: "collegeName", width: 32 },
        { header: "University", key: "university", width: 14 },
        { header: "Course Code", key: "courseCode", width: 14 },
        { header: "Course Name", key: "courseName", width: 30 },
        { header: "Department", key: "department", width: 22 },
        { header: "Level", key: "level", width: 10 },
        { header: "Duration (Mo)", key: "durationMonths", width: 14 },
        { header: "Total Seats", key: "totalSeats", width: 12 },
        { header: "Filled", key: "filledSeats", width: 10 },
        { header: "Available", key: "availableSeats", width: 12 },
        { header: "Fee (INR)", key: "annualFeeINR", width: 14 },
        { header: "Eligibility", key: "eligibility", width: 36 },
        { header: "Status", key: "status", width: 10 },
      ],
      rows
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-courses.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
