import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const createBookSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().optional().nullable().or(z.literal("")),
  subjectId: z.string().optional().nullable().or(z.literal("")),
  department: z.string().trim().min(2).max(100),
  isbn: z.string().trim().max(30).optional().or(z.literal("")),
  title: z.string().trim().min(2).max(200),
  author: z.string().trim().min(2).max(140),
  publisher: z.string().trim().max(120).optional().or(z.literal("")),
  edition: z.string().trim().max(40).optional().or(z.literal("")),
  publicationYear: z.coerce.number().int().min(1900).max(2100).optional().nullable(),
  category: z.enum(["TEXTBOOK", "REFERENCE", "JOURNAL", "E_BOOK", "PROJECT_THESIS"]).default("TEXTBOOK"),
  rackShelfNo: z.string().trim().max(40).optional().or(z.literal("")),
  unitPrice: z.coerce.number().min(0).default(0),
  copiesCount: z.coerce.number().int().min(1).max(200).default(1),
  billInvoiceNo: z.string().trim().max(60).optional().or(z.literal("")),
  vendorName: z.string().trim().max(120).optional().or(z.literal("")),
  purchaseDate: z.string().optional().nullable().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const search = (req.nextUrl.searchParams.get("search") ?? "").trim();

    const books = await db.libraryBook.findMany({
      where: {
        isActive: true,
        ...baseWhere,
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" as const } },
                { author: { contains: search, mode: "insensitive" as const } },
                { isbn: { contains: search, mode: "insensitive" as const } },
                { copies: { some: { accessionNo: { contains: search, mode: "insensitive" as const } } } },
              ],
            }
          : {}),
      },
      orderBy: [{ department: "asc" }, { title: "asc" }],
      include: {
        college: { select: { code: true, name: true } },
        course: { select: { code: true, name: true } },
        subject: { select: { code: true, name: true } },
        copies: { orderBy: { barcode: "asc" } },
      },
    });
    return NextResponse.json({ data: books }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const parsed = createBookSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const existingCopies = await db.bookCopy.findMany({
      where: { collegeId },
      select: { accessionNo: true, barcode: true },
    });
    let maxSeq = 0;
    for (const c of existingCopies) {
      const m = (c.accessionNo || c.barcode || "").match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }

    const purchaseDt = parsed.purchaseDate ? new Date(`${parsed.purchaseDate}T00:00:00.000Z`) : new Date();
    const created = await db.libraryBook.create({
      data: {
        collegeId,
        courseId: parsed.courseId || null,
        subjectId: parsed.subjectId || null,
        department: parsed.department,
        isbn: parsed.isbn || null,
        title: parsed.title,
        author: parsed.author,
        publisher: parsed.publisher || null,
        edition: parsed.edition || null,
        publicationYear: parsed.publicationYear ?? null,
        category: parsed.category,
        rackShelfNo: parsed.rackShelfNo || null,
        unitPrice: parsed.unitPrice,
        copies: {
          create: Array.from({ length: parsed.copiesCount }, (_, i) => {
            const acc = `ACC-${String(maxSeq + i + 1).padStart(4, "0")}`;
            return {
              collegeId,
              barcode: acc,
              accessionNo: acc,
              purchaseDate: purchaseDt,
              billInvoiceNo: parsed.billInvoiceNo || null,
              vendorName: parsed.vendorName || null,
            };
          }),
        },
      },
      include: { copies: true },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "LIBRARY",
      action: "CREATE_BOOK_WITH_COPIES",
      entityType: "LibraryBook",
      entityId: created.id,
      newValue: { title: created.title, copies: created.copies.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: `Added "${created.title}" with ${created.copies.length} accession copies!` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
