import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { libraryBookSchema } from "@/lib/validators/phase5";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const department = req.nextUrl.searchParams.get("department");
    const search = (req.nextUrl.searchParams.get("search") ?? "").trim();

    const books = await db.libraryBook.findMany({
      where: {
        ...baseWhere,
        ...(department ? { department } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" as const } },
                { author: { contains: search, mode: "insensitive" as const } },
                { isbn: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      orderBy: [{ department: "asc" }, { title: "asc" }],
      include: {
        college: { select: { code: true } },
        copies: {
          orderBy: { barcode: "asc" },
          include: {
            issues: {
              where: { returnedAt: null },
              take: 1,
              include: {
                student: { select: { fullName: true, enrollmentNo: true } },
                staff: { select: { fullName: true, employeeCode: true } },
              },
            },
          },
        },
      },
    });

    const summary = books.reduce(
      (acc, b) => {
        acc.totalTitles += 1;
        acc.totalCopies += b.copies.length;
        acc.availableCopies += b.copies.filter((c) => c.status === "AVAILABLE").length;
        acc.issuedCopies += b.copies.filter((c) => c.status === "ISSUED").length;
        return acc;
      },
      { totalTitles: 0, totalCopies: 0, availableCopies: 0, issuedCopies: 0 }
    );

    return NextResponse.json({ data: books, summary });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const body = await req.json();
    const parsed = libraryBookSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const college = await db.college.findUnique({ where: { id: collegeId }, select: { code: true } });
    if (!college) return NextResponse.json({ error: "College not found" }, { status: 404 });

    const prefix = parsed.barcodePrefix || `${college.code}-BK-${Date.now().toString().slice(-4)}`;

    const created = await db.libraryBook.create({
      data: {
        collegeId,
        department: parsed.department,
        isbn: parsed.isbn || null,
        title: parsed.title,
        author: parsed.author,
        publisher: parsed.publisher || null,
        edition: parsed.edition || null,
        copies: {
          create: Array.from({ length: parsed.copiesCount }, (_, i) => ({
            collegeId,
            barcode: `${prefix}-${String(i + 1).padStart(2, "0")}`,
          })),
        },
      },
      include: { copies: true },
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
