import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, buildSelfCollegeWhere } from "@/lib/tenant";
import { computeLibraryFine } from "@/lib/validators/phase5";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const baseWhere = buildCollegeWhere(ctx, requestedCollegeId);

    const [colleges, courses, subjects, books, issues, students, faculty, settings] = await Promise.all([
      db.college.findMany({
        where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
      db.course.findMany({ where: { isActive: true, ...baseWhere }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, collegeId: true } }),
      db.subject.findMany({ where: { isActive: true, ...baseWhere }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, courseId: true } }),
      db.libraryBook.findMany({
        where: { isActive: true, ...baseWhere },
        orderBy: [{ department: "asc" }, { title: "asc" }],
        include: {
          college: { select: { id: true, code: true, name: true } },
          course: { select: { id: true, name: true, code: true } },
          subject: { select: { id: true, code: true, name: true } },
          copies: { orderBy: { barcode: "asc" } },
        },
      }),
      db.bookIssue.findMany({
        where: {
          ...baseWhere,
          ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
        },
        orderBy: { issuedAt: "desc" },
        take: 300,
        include: {
          college: { select: { id: true, name: true, code: true } },
          copy: { include: { book: { select: { id: true, title: true, author: true } } } },
          student: { select: { id: true, fullName: true, enrollmentNo: true, phone: true } },
          staff: { select: { id: true, fullName: true, employeeCode: true, phone: true } },
        },
      }),
      ctx.role === "STUDENT"
        ? Promise.resolve([])
        : db.student.findMany({
            where: { status: "ACTIVE", ...baseWhere },
            orderBy: { fullName: "asc" },
            take: 400,
            select: { id: true, fullName: true, enrollmentNo: true, collegeId: true },
          }),
      ctx.role === "STUDENT"
        ? Promise.resolve([])
        : db.staffProfile.findMany({
            where: { isActive: true, status: "ACTIVE", ...(requestedCollegeId ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] } : {}) },
            orderBy: { fullName: "asc" },
            select: { id: true, fullName: true, employeeCode: true, collegeId: true },
          }),
      db.librarySetting.findMany(),
    ]);

    const now = new Date();
    const settingByCol = new Map(settings.map((s) => [s.collegeId, s]));
    const activeIssues = issues.map((iss) => {
      const rate = Number(iss.finePerDay || settingByCol.get(iss.collegeId)?.finePerDayInr || 5);
      const liveFine = iss.returnedAt ? Number(iss.fineAmount) : computeLibraryFine(iss.dueDate, now, rate);
      const isOverdue = !iss.returnedAt && iss.dueDate < now;
      return { ...iss, liveFine, isOverdue };
    });

    const totalTitles = books.length;
    const totalVolumes = books.reduce((s, b) => s + b.copies.length, 0);
    const currentlyIssued = activeIssues.filter((i) => !i.returnedAt).length;
    const overdueBooks = activeIssues.filter((i) => i.isOverdue).length;
    const pendingFines = activeIssues
      .filter((i) => (!i.returnedAt && i.liveFine > 0) || i.fineStatus === "PENDING")
      .reduce((s, i) => s + i.liveFine, 0);

    return NextResponse.json(
      {
        isSuperAdmin,
        colleges,
        courses,
        subjects,
        books,
        issues: activeIssues,
        students,
        faculty,
        settings,
        kpis: { totalTitles, totalVolumes, currentlyIssued, overdueBooks, pendingFines: Math.round(pendingFines) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
