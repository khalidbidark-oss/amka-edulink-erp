import { NextRequest, NextResponse } from "next/server";
import { FacultyCategory, FacultyStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildExcelBuffer } from "@/lib/excel";
import {
  FACULTY_CATEGORY_LABELS,
  formatFacultyFullName,
} from "@/lib/faculty-constants";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const sp = req.nextUrl.searchParams;
    const collegeId = sp.get("collegeId")?.trim() || null;

    const where = {
      status: { in: [FacultyStatus.ACTIVE, FacultyStatus.ON_LEAVE] },
      ...(!isSuperAdmin && ctx.collegeId
        ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
        : collegeId
          ? { OR: [{ collegeId }, { collegeId: null }] }
          : {}),
    };

    const rows = await db.staffProfile.findMany({
      where,
      orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
      include: { college: { select: { name: true, code: true } } },
    });

    const ordered = [
      ...rows.filter((r) => r.facultyCategory === FacultyCategory.TEACHING),
      ...rows.filter((r) => r.facultyCategory === FacultyCategory.EXTERNAL_VISITING),
      ...rows.filter((r) => r.facultyCategory === FacultyCategory.NON_TEACHING),
    ];

    const buffer = await buildExcelBuffer(
      "Faculty Roster",
      [
        { header: "Sl. No.", key: "slNo", width: 8 },
        { header: "Category", key: "category", width: 22 },
        { header: "Emp Code", key: "empCode", width: 16 },
        { header: "Faculty / Staff Name", key: "name", width: 28 },
        { header: "Designation", key: "designation", width: 24 },
        { header: "Department", key: "department", width: 24 },
        { header: "College", key: "college", width: 28 },
        { header: "Qualification", key: "qualification", width: 20 },
        { header: "Experience (Yrs)", key: "exp", width: 14 },
        { header: "Joining Date", key: "joiningDate", width: 14 },
        { header: "Council Reg. No.", key: "regNo", width: 18 },
        { header: "Employment Type", key: "empType", width: 15 },
      ],
      ordered.map((r, idx) => ({
        slNo: idx + 1,
        category: FACULTY_CATEGORY_LABELS[r.facultyCategory],
        empCode: r.employeeCode,
        name: formatFacultyFullName(r.salutation, r.fullName),
        designation: r.designation,
        department: r.department,
        college: r.college ? `${r.college.name} (${r.college.code})` : "All Colleges (Common)",
        qualification: r.qualification ?? "—",
        exp: r.experienceYears !== null ? Number(r.experienceYears) : "—",
        joiningDate: new Intl.DateTimeFormat("en-IN").format(r.joiningDate),
        regNo: r.councilRegNo ?? "—",
        empType: r.employmentType,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-faculty-roster.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
