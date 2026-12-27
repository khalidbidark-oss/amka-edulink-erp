import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const createBookSchema = z.object({
  collegeId: z.string().min(1, "College is required"),
  academicSessionId: z.string().min(1, "Academic Session is required"),
  courseId: z.string().optional().nullable().or(z.literal("")),
  academicYear: z.coerce.number().int().min(0).max(6).default(0),
  subjectId: z.string().optional().nullable().or(z.literal("")),
  department: z.string().trim().min(2).max(100),
  isbn: z.string().trim().max(30).optional().or(z.literal("")),
  title: z.string().trim().min(2).max(200),
  author: z.string().trim().min(2).max(140),
  publisher: z.string().trim().max(120).optional().or(z.literal("")),
  edition: z.string().trim().max(40).optional().or(z.literal("")),
  publicationYear: z.coerce.number().int().min(1900).max(2100).optional().nullable(),
  category: z.enum(["TEXTBOOK", "REFERENCE", "JOURNAL", "E_BOOK", "PROJECT_THESIS", "MAGAZINE"]).default("TEXTBOOK"),
  language: z.string().trim().max(40).default("English"),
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
    const books = await db.libraryBook.findMany({
      where: { isActive: true, ...baseWhere },
      orderBy: [{ department: "asc" }, { title: "asc" }],
      include: {
        college: { select: { code: true, name: true } },
        academicSession: { select: { id: true, label: true } },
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

    const [college, session, setting, existingCopies] = await Promise.all([
      db.college.findUnique({ where: { id: collegeId }, select: { id: true, code: true, name: true } }),
      db.academicSession.findFirst({ where: { id: parsed.academicSessionId, OR: [{ collegeId }, { collegeId: null }] } }),
      db.librarySetting.findUnique({ where: { collegeId } }),
      db.bookCopy.findMany({ where: { collegeId }, select: { accessionNo: true, barcode: true } }),
    ]);
    if (!college) return NextResponse.json({ error: "College not found." }, { status: 404 });
    if (!session) return NextResponse.json({ error: "Selected Academic Session is invalid." }, { status: 400 });

    if (parsed.courseId) {
      const course = await db.course.findFirst({ where: { id: parsed.courseId, collegeId }, select: { id: true } });
      if (!course) {
        return NextResponse.json({ error: "Selected Course is not assigned to this College." }, { status: 400 });
      }
    }

    const prefix = setting?.accessionPrefix?.trim() || `${college.code}-ACC`;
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
        academicSessionId: session.id,
        courseId: parsed.courseId || null,
        academicYear: parsed.academicYear,
        subjectId: parsed.subjectId || null,
        department: parsed.department,
        isbn: parsed.isbn || null,
        title: parsed.title,
        author: parsed.author,
        publisher: parsed.publisher || null,
        edition: parsed.edition || null,
        publicationYear: parsed.publicationYear ?? null,
        category: parsed.category,
        language: parsed.language || "English",
        rackShelfNo: parsed.rackShelfNo || null,
        unitPrice: parsed.unitPrice,
        createdById: ctx.userId,
        copies: {
          create: Array.from({ length: parsed.copiesCount }, (_, i) => {
            const acc = `${prefix}-${String(maxSeq + i + 1).padStart(4, "0")}`;
            return {
              collegeId,
              barcode: acc,
              accessionNo: acc,
              purchaseDate: purchaseDt,
              billInvoiceNo: parsed.billInvoiceNo || null,
              vendorName: parsed.vendorName || null,
              unitPrice: parsed.unitPrice,
            };
          }),
        },
      },
      include: { copies: true, college: { select: { name: true, code: true } }, course: { select: { name: true, code: true } }, academicSession: { select: { label: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "LIBRARY",
      action: "CREATE_BOOK_WITH_COPIES",
      entityType: "LibraryBook",
      entityId: created.id,
      newValue: { title: created.title, course: created.course?.name || "Common", academicYear: parsed.academicYear, session: session.label, copies: created.copies.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: created, message: `Added "${created.title}" with ${created.copies.length} copies (${created.copies[0]?.accessionNo} to ${created.copies[created.copies.length - 1]?.accessionNo})!` },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
