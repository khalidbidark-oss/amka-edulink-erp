import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { formatCourseYearOption } from "@/lib/library-lms-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "accession").toLowerCase();
    const sessionId = sp.get("sessionId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const yearRaw = sp.get("academicYear")?.trim();
    const academicYear = yearRaw !== undefined && yearRaw !== "" ? Number(yearRaw) : null;
    const baseWhere = buildCollegeWhere(ctx, sp.get("collegeId"));
    const wb = new ExcelJS.Workbook();
    wb.creator = "AMKA EduLink ERP";

    if (type === "template") {
      const ws = wb.addWorksheet("Import Books");
      // Exact 10-column order matching POST /api/library/books/import
      ws.columns = [
        { header: "Title *", key: "title", width: 34 },
        { header: "Author *", key: "author", width: 24 },
        { header: "Course Code", key: "courseCode", width: 16 },
        { header: "Year (0-5)", key: "year", width: 12 },
        { header: "Department", key: "dept", width: 18 },
        { header: "ISBN", key: "isbn", width: 18 },
        { header: "Publisher", key: "pub", width: 22 },
        { header: "Edition", key: "ed", width: 12 },
        { header: "Unit Price (INR)", key: "price", width: 15 },
        { header: "Copies Count", key: "copies", width: 14 },
      ];
      ws.getRow(1).font = { bold: true };
      ws.addRow({
        title: "Textbook of Anatomy & Physiology",
        author: "Ross & Wilson",
        courseCode: "",
        year: 1,
        dept: "Nursing",
        isbn: "9780702077050",
        pub: "Elsevier",
        ed: "13th",
        price: 1250,
        copies: 5,
      });
      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Library_Books_Import_Template.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const bookFilter: Record<string, unknown> = {
      isActive: true,
      ...baseWhere,
      ...(sessionId ? { academicSessionId: sessionId } : {}),
      ...(courseId === "COMMON" ? { courseId: null } : courseId ? { courseId } : {}),
      ...(academicYear !== null && Number.isFinite(academicYear) ? { academicYear } : {}),
    };

    if (type === "overdue") {
      const issues = await db.bookIssue.findMany({
        where: {
          ...baseWhere,
          returnedAt: null,
          dueDate: { lt: new Date() },
          ...(sessionId || courseId || (academicYear !== null && Number.isFinite(academicYear))
            ? {
                copy: {
                  book: {
                    ...(sessionId ? { academicSessionId: sessionId } : {}),
                    ...(courseId === "COMMON" ? { courseId: null } : courseId ? { courseId } : {}),
                    ...(academicYear !== null && Number.isFinite(academicYear) ? { academicYear } : {}),
                  },
                },
              }
            : {}),
        },
        include: {
          college: { select: { code: true } },
          copy: { include: { book: { include: { course: { select: { code: true, name: true } } } } } },
          student: true,
          staff: true,
        },
      });
      const ws = wb.addWorksheet("Overdue Defaulters");
      ws.columns = [
        { header: "College", key: "col", width: 12 },
        { header: "Borrower Type", key: "bt", width: 14 },
        { header: "Borrower Name", key: "name", width: 26 },
        { header: "ID / Code", key: "code", width: 16 },
        { header: "Phone", key: "phone", width: 16 },
        { header: "Course & Year", key: "cy", width: 20 },
        { header: "Book Title", key: "title", width: 32 },
        { header: "Acc. No.", key: "acc", width: 16 },
        { header: "Due Date", key: "due", width: 14 },
      ];
      ws.getRow(1).font = { bold: true };
      issues.forEach((i) =>
        ws.addRow({
          col: i.college.code,
          bt: i.borrowerType,
          name: i.student?.fullName ?? i.staff?.fullName ?? "",
          code: i.student?.enrollmentNo ?? i.staff?.employeeCode ?? "",
          phone: i.student?.phone ?? i.staff?.phone ?? "",
          cy: `${i.copy.book.course?.code || "Common"} · ${formatCourseYearOption(i.copy.book.academicYear)}`,
          title: i.copy.book.title,
          acc: i.copy.accessionNo || i.copy.barcode,
          due: i.dueDate.toISOString().slice(0, 10),
        })
      );
      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Library_Overdue_Defaulters.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const books = await db.libraryBook.findMany({
      where: bookFilter,
      orderBy: [{ department: "asc" }, { academicYear: "asc" }, { title: "asc" }],
      include: {
        college: { select: { code: true, name: true } },
        academicSession: { select: { label: true } },
        course: { select: { name: true, code: true, masterCourse: { select: { name: true } } } },
        subject: { select: { name: true } },
        copies: { orderBy: { barcode: "asc" } },
      },
    });

    if (type === "summary") {
      const ws = wb.addWorksheet("Titles vs Volumes");
      ws.columns = [
        { header: "College", key: "college", width: 14 },
        { header: "Course", key: "course", width: 28 },
        { header: "Course Year", key: "year", width: 18 },
        { header: "Unique Titles", key: "titles", width: 14 },
        { header: "Total Volumes", key: "volumes", width: 14 },
        { header: "Journals", key: "journals", width: 12 },
        { header: "Total Value (INR)", key: "value", width: 18 },
      ];
      ws.getRow(1).font = { bold: true };
      const map = new Map<string, { college: string; course: string; year: string; titles: number; volumes: number; journals: number; value: number }>();
      for (const b of books) {
        const cLabel = b.course ? b.course.masterCourse?.name || b.course.name : "Common / All Courses";
        const yLabel = formatCourseYearOption(b.academicYear);
        const k = `${b.college.code}||${cLabel}||${yLabel}`;
        const cur = map.get(k) ?? { college: b.college.code, course: cLabel, year: yLabel, titles: 0, volumes: 0, journals: 0, value: 0 };
        cur.titles += 1;
        cur.volumes += b.copies.length;
        if (b.category === "JOURNAL") cur.journals += b.copies.length;
        cur.value += Number(b.unitPrice || 0) * b.copies.length;
        map.set(k, cur);
      }
      for (const r of map.values()) ws.addRow(r);
      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Library_Titles_Vs_Volumes.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const ws = wb.addWorksheet("Accession Register");
    ws.columns = [
      { header: "College", key: "col", width: 12 },
      { header: "Session", key: "session", width: 12 },
      { header: "Accession No.", key: "acc", width: 16 },
      { header: "Purchase Date", key: "date", width: 14 },
      { header: "Course", key: "course", width: 24 },
      { header: "Year", key: "year", width: 14 },
      { header: "Subject", key: "subject", width: 20 },
      { header: "Department", key: "dept", width: 16 },
      { header: "Title", key: "title", width: 32 },
      { header: "Author", key: "author", width: 22 },
      { header: "Publisher", key: "pub", width: 20 },
      { header: "Edition", key: "ed", width: 10 },
      { header: "Pub. Year", key: "py", width: 10 },
      { header: "Bill No.", key: "bill", width: 14 },
      { header: "Vendor", key: "vendor", width: 18 },
      { header: "Price (INR)", key: "price", width: 12 },
      { header: "Status", key: "status", width: 12 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const b of books) {
      for (const c of b.copies) {
        ws.addRow({
          col: b.college.code,
          session: b.academicSession?.label || "—",
          acc: c.accessionNo || c.barcode,
          date: (c.purchaseDate || c.createdAt).toISOString().slice(0, 10),
          course: b.course ? b.course.masterCourse?.name || b.course.name : "Common",
          year: formatCourseYearOption(b.academicYear),
          subject: b.subject?.name || "—",
          dept: b.department,
          title: b.title,
          author: b.author,
          pub: b.publisher || "",
          ed: b.edition || "",
          py: b.publicationYear || "",
          bill: c.billInvoiceNo || "",
          vendor: c.vendorName || "",
          price: Number(c.unitPrice ?? b.unitPrice ?? 0),
          status: c.status,
        });
      }
    }
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Library_Accession_Register.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
