import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, buildSelfCollegeWhere } from "@/lib/tenant";
import { computeLibraryFine } from "@/lib/validators/phase5";
import { deriveCourseDurationYears } from "@/lib/library-lms-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const sp = req.nextUrl.searchParams;
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const isStudent = ctx.role === "STUDENT";
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const yearRaw = sp.get("academicYear")?.trim();
    const academicYear = yearRaw !== undefined && yearRaw !== "" ? Number(yearRaw) : null;
    const subjectId = sp.get("subjectId")?.trim() || null;
    const category = sp.get("category")?.trim() || null;
    const search = (sp.get("search") ?? "").trim();

    const baseWhere = buildCollegeWhere(ctx, requestedCollegeId);

    const selfStudent = isStudent && ctx.studentProfileId
      ? await db.student.findUnique({
          where: { id: ctx.studentProfileId },
          select: { id: true, collegeId: true, courseId: true, currentYear: true, fullName: true, enrollmentNo: true },
        })
      : null;

    const bookWhere: Record<string, unknown> = {
      isActive: true,
      ...baseWhere,
      ...(sessionId ? { academicSessionId: sessionId } : {}),
      ...(courseId === "COMMON" ? { courseId: null } : courseId ? { courseId } : {}),
      ...(academicYear !== null && Number.isFinite(academicYear) ? { academicYear } : {}),
      ...(subjectId ? { subjectId } : {}),
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { author: { contains: search, mode: "insensitive" } },
              { isbn: { contains: search, mode: "insensitive" } },
              { copies: { some: { accessionNo: { contains: search, mode: "insensitive" } } } },
              { copies: { some: { barcode: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
    };

    const [colleges, sessions, coursesRaw, subjects, books, issues, students, faculty, settings] =
      await Promise.all([
        db.college.findMany({
          where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        }),
        db.academicSession.findMany({
          where: { isActive: true },
          orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
          select: { id: true, label: true, isCurrent: true, collegeId: true },
        }),
        db.course.findMany({
          where: { isActive: true, ...baseWhere },
          orderBy: { name: "asc" },
          select: {
            id: true,
            code: true,
            name: true,
            department: true,
            collegeId: true,
            durationMonths: true,
            customDurationYears: true,
            masterCourse: { select: { name: true, durationYears: true } },
          },
        }),
        db.subject.findMany({
          where: { isActive: true, ...baseWhere },
          orderBy: [{ academicYear: "asc" }, { code: "asc" }],
          select: { id: true, code: true, name: true, courseId: true, academicYear: true, collegeId: true },
        }),
        db.libraryBook.findMany({
          where: bookWhere,
          orderBy: [{ createdAt: "desc" }],
          include: {
            college: { select: { id: true, code: true, name: true } },
            academicSession: { select: { id: true, label: true, isCurrent: true } },
            course: { select: { id: true, name: true, code: true, masterCourse: { select: { name: true } } } },
            subject: { select: { id: true, code: true, name: true } },
            copies: { orderBy: { barcode: "asc" } },
          },
        }),
        db.bookIssue.findMany({
          where: {
            ...baseWhere,
            ...(isStudent ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
          },
          orderBy: { issuedAt: "desc" },
          take: 400,
          include: {
            college: { select: { id: true, name: true, code: true } },
            copy: { include: { book: { select: { id: true, title: true, author: true } } } },
            student: {
              select: {
                id: true,
                fullName: true,
                enrollmentNo: true,
                phone: true,
                currentYear: true,
                course: { select: { name: true, code: true } },
              },
            },
            staff: { select: { id: true, fullName: true, employeeCode: true, phone: true, designation: true } },
          },
        }),
        isStudent
          ? Promise.resolve([])
          : db.student.findMany({
              where: { status: "ACTIVE", ...baseWhere },
              orderBy: { fullName: "asc" },
              take: 500,
              select: {
                id: true,
                fullName: true,
                enrollmentNo: true,
                phone: true,
                collegeId: true,
                courseId: true,
                currentYear: true,
                college: { select: { name: true, code: true } },
                course: { select: { name: true, code: true } },
              },
            }),
        isStudent
          ? Promise.resolve([])
          : db.staffProfile.findMany({
              where: {
                isActive: true,
                status: "ACTIVE",
                ...(requestedCollegeId ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] } : {}),
              },
              orderBy: { fullName: "asc" },
              select: { id: true, fullName: true, employeeCode: true, phone: true, designation: true, collegeId: true },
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

    const activeBooksByStu = new Map<string, number>();
    const pendingFineByStu = new Map<string, number>();
    const activeBooksByStaff = new Map<string, number>();
    const pendingFineByStaff = new Map<string, number>();
    for (const iss of activeIssues) {
      if (iss.studentId) {
        if (!iss.returnedAt) activeBooksByStu.set(iss.studentId, (activeBooksByStu.get(iss.studentId) ?? 0) + 1);
        if ((!iss.returnedAt && iss.liveFine > 0) || iss.fineStatus === "PENDING") {
          pendingFineByStu.set(iss.studentId, (pendingFineByStu.get(iss.studentId) ?? 0) + iss.liveFine);
        }
      }
      if (iss.staffId) {
        if (!iss.returnedAt) activeBooksByStaff.set(iss.staffId, (activeBooksByStaff.get(iss.staffId) ?? 0) + 1);
        if ((!iss.returnedAt && iss.liveFine > 0) || iss.fineStatus === "PENDING") {
          pendingFineByStaff.set(iss.staffId, (pendingFineByStaff.get(iss.staffId) ?? 0) + iss.liveFine);
        }
      }
    }

    const totalTitles = books.length;
    const totalVolumes = books.reduce((s, b) => s + b.copies.length, 0);
    const availableCopies = books.reduce((s, b) => s + b.copies.filter((c) => c.status === "AVAILABLE").length, 0);
    const currentlyIssued = activeIssues.filter((i) => !i.returnedAt).length;
    const overdueBooks = activeIssues.filter((i) => i.isOverdue).length;
    const pendingFines = activeIssues
      .filter((i) => (!i.returnedAt && i.liveFine > 0) || i.fineStatus === "PENDING")
      .reduce((s, i) => s + i.liveFine, 0);

    return NextResponse.json(
      {
        isSuperAdmin,
        selfStudent,
        colleges,
        sessions,
        courses: coursesRaw.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.masterCourse?.name || c.name,
          department: c.department,
          collegeId: c.collegeId,
          durationYears: deriveCourseDurationYears(c),
        })),
        subjects,
        books: books.map((b) => ({
          ...b,
          courseDisplayName: b.course ? b.course.masterCourse?.name || b.course.name : null,
        })),
        issues: activeIssues,
        students: students.map((s) => ({
          ...s,
          activeBooksCount: activeBooksByStu.get(s.id) ?? 0,
          pendingFine: pendingFineByStu.get(s.id) ?? 0,
        })),
        faculty: faculty.map((f) => ({
          ...f,
          activeBooksCount: activeBooksByStaff.get(f.id) ?? 0,
          pendingFine: pendingFineByStaff.get(f.id) ?? 0,
        })),
        settings,
        kpis: {
          totalTitles,
          totalVolumes,
          availableCopies,
          currentlyIssued,
          overdueBooks,
          pendingFines: Math.round(pendingFines),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
