import { NextRequest, NextResponse } from "next/server";
import { FacultyCategory, FacultyStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { formatFacultyFullName } from "@/lib/faculty-constants";
import { generateFacultyRosterPdf, type FacultyRosterPdfRow } from "@/lib/pdf/faculty-roster";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    const where = {
      status: { in: [FacultyStatus.ACTIVE, FacultyStatus.ON_LEAVE] },
      ...(!isSuperAdmin && ctx.collegeId
        ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
        : collegeId
          ? { OR: [{ collegeId }, { collegeId: null }] }
          : {}),
    };

    const [rows, college] = await Promise.all([
      db.staffProfile.findMany({
        where,
        orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
      }),
      collegeId
        ? db.college.findUnique({ where: { id: collegeId }, select: { name: true, code: true } })
        : Promise.resolve(null),
    ]);

    const toPdfRow = (r: (typeof rows)[number]): FacultyRosterPdfRow => ({
      employeeCode: r.employeeCode,
      name: formatFacultyFullName(r.salutation, r.fullName),
      designation: r.designation,
      department: r.department,
      qualification: r.qualification ?? "—",
      experience: r.experienceYears !== null ? `${Number(r.experienceYears)} yrs` : "—",
      joiningDate: new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(r.joiningDate),
      councilRegNo: r.councilRegNo ?? "—",
      employmentType: r.employmentType,
    });

    const buf = await generateFacultyRosterPdf({
      title: "AMKA EduLink Faculty Roster",
      collegeLabel: college ? `${college.name} (${college.code})` : "All Affiliated Colleges",
      generatedAt: new Date(),
      teaching: rows.filter((r) => r.facultyCategory === FacultyCategory.TEACHING).map(toPdfRow),
      visiting: rows.filter((r) => r.facultyCategory === FacultyCategory.EXTERNAL_VISITING).map(toPdfRow),
      nonTeaching: rows.filter((r) => r.facultyCategory === FacultyCategory.NON_TEACHING).map(toPdfRow),
    });

    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="amka-edulink-faculty-roster.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
