import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const type = (req.nextUrl.searchParams.get("type") || "accession").toLowerCase();
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const wb = new ExcelJS.Workbook();
    wb.creator = "AMKA EduLink ERP";

    if (type === "template") {
      const ws = wb.addWorksheet("Import Books");
      ws.columns = [
        { header: "Title *", key: "title", width: 32 },
        { header: "Author *", key: "author", width: 24 },
        { header: "Department *", key: "dept", width: 20 },
        { header: "ISBN", key: "isbn", width: 18 },
        { header: "Publisher", key: "pub", width: 22 },
        { header: "Edition", key: "ed", width: 12 },
        { header: "Unit Price (INR)", key: "price", width: 15 },
        { header: "Copies Count", key: "copies", width: 14 },
      ];
      ws.getRow(1).font = { bold: true };
      ws.addRow({ title: "Textbook of Anatomy & Physiology", author: "Ross & Wilson", dept: "Nursing", isbn: "9780702077050", pub: "Elsevier", ed: "13th", price: 1250, copies: 5 });
      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Library_Books_Import_Template.xlsx"`, "Cache-Control": "private, no-store" },
      });
    }

    const books = await db.libraryBook.findMany({
      where: { isActive: true, ...baseWhere },
      orderBy: [{ department: "asc" }, { title: "asc" }],
      include: { college: { select: { code: true } }, course: { select: { name: true } }, copies: { orderBy: { barcode: "asc" } } },
    });

    if (type === "overdue") {
      const issues = await db.bookIssue.findMany({
        where: { ...baseWhere, returnedAt: null, dueDate: { lt: new Date() } },
        include: { copy: { include: { book: true } }, student: true, staff: true },
      });
      const ws = wb.addWorksheet("Overdue Defaulters");
      ws.columns = [
        { header: "Borrower Type", key: "bt", width: 14 },
        { header: "Borrower Name", key: "name", width: 26 },
        { header: "ID / Code", key: "code", width: 16 },
        { header: "Phone", key: "phone", width: 16 },
        { header: "Book Title", key: "title", width: 32 },
        { header: "Acc. No.", key: "acc", width: 14 },
        { header: "Due Date", key: "due", width: 14 },
      ];
      ws.getRow(1).font = { bold: true };
      issues.forEach((i) =>
        ws.addRow({
          bt: i.borrowerType,
          name: i.student?.fullName ?? i.staff?.fullName ?? "",
          code: i.student?.enrollmentNo ?? i.staff?.employeeCode ?? "",
          phone: i.student?.phone ?? i.staff?.phone ?? "",
          title: i.copy.book.title,
          acc: i.copy.accessionNo || i.copy.barcode,
          due: i.dueDate.toISOString().slice(0, 10),
        })
      );
      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Library_Overdue_Defaulters.xlsx"`, "Cache-Control": "private, no-store" },
      });
    }

    const ws = wb.addWorksheet("Accession Register");
    ws.columns = [
      { header: "College", key: "col", width: 12 },
      { header: "Accession No.", key: "acc", width: 15 },
      { header: "Purchase Date", key: "date", width: 14 },
      { header: "Department", key: "dept", width: 18 },
      { header: "Course", key: "course", width: 22 },
      { header: "Title", key: "title", width: 32 },
      { header: "Author", key: "author", width: 22 },
      { header: "Publisher", key: "pub", width: 20 },
      { header: "Edition", key: "ed", width: 10 },
      { header: "Bill No.", key: "bill", width: 14 },
      { header: "Price (INR)", key: "price", width: 12 },
      { header: "Status", key: "status", width: 12 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const b of books) {
      for (const c of b.copies) {
        ws.addRow({
          col: b.college.code,
          acc: c.accessionNo || c.barcode,
          date: (c.purchaseDate || c.createdAt).toISOString().slice(0, 10),
          dept: b.department,
          course: b.course?.name || "",
          title: b.title,
          author: b.author,
          pub: b.publisher || "",
          ed: b.edition || "",
          bill: c.billInvoiceNo || "",
          price: Number(b.unitPrice || 0),
          status: c.status,
        });
      }
    }
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Library_Accession_Register.xlsx"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
