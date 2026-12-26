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

    const books = await db.libraryBook.findMany({
      where,
      orderBy: [{ department: "asc" }, { title: "asc" }],
      include: { college: { select: { code: true } }, copies: true },
    });

    const buffer = await buildExcelBuffer(
      "Library Stock Report",
      [
        { header: "College", key: "college", width: 12 },
        { header: "Department", key: "department", width: 22 },
        { header: "Title", key: "title", width: 32 },
        { header: "Author", key: "author", width: 22 },
        { header: "ISBN", key: "isbn", width: 18 },
        { header: "Total Copies", key: "total", width: 14 },
        { header: "Available", key: "available", width: 12 },
        { header: "Issued", key: "issued", width: 12 },
      ],
      books.map((b) => ({
        college: b.college.code,
        department: b.department,
        title: b.title,
        author: b.author,
        isbn: b.isbn ?? "",
        total: b.copies.length,
        available: b.copies.filter((c) => c.status === "AVAILABLE").length,
        issued: b.copies.filter((c) => c.status === "ISSUED").length,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-library-stock.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
