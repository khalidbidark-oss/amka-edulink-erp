import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchBookSchema = z.object({
  action: z.enum(["EDIT", "ADD_COPIES"]).optional().default("EDIT"),
  collegeId: z.string().optional(),
  academicSessionId: z.string().optional().nullable(),
  courseId: z.string().optional().nullable(),
  academicYear: z.coerce.number().int().min(0).max(6).optional(),
  subjectId: z.string().optional().nullable(),
  title: z.string().trim().min(2).max(200).optional(),
  author: z.string().trim().min(2).max(140).optional(),
  isbn: z.string().trim().max(30).optional().nullable(),
  publisher: z.string().trim().max(120).optional().nullable(),
  edition: z.string().trim().max(40).optional().nullable(),
  publicationYear: z.coerce.number().int().min(1900).max(2100).optional().nullable(),
  department: z.string().trim().min(2).max(100).optional(),
  language: z.string().trim().max(40).optional(),
  rackShelfNo: z.string().trim().max(40).optional().nullable(),
  unitPrice: z.coerce.number().min(0).optional(),
  category: z.enum(["TEXTBOOK", "REFERENCE", "JOURNAL", "E_BOOK", "PROJECT_THESIS", "MAGAZINE"]).optional(),
  // ADD_COPIES fields
  copiesToAdd: z.coerce.number().int().min(1).max(100).optional(),
  billInvoiceNo: z.string().trim().max(60).optional().or(z.literal("")),
  vendorName: z.string().trim().max(120).optional().or(z.literal("")),
  purchaseDate: z.string().optional().nullable().or(z.literal("")),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("library:manage");
    const { id } = await context.params;
    const existing = await db.libraryBook.findUnique({ where: { id }, include: { college: { select: { code: true } } } });
    if (!existing) return NextResponse.json({ error: "Book not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const parsed = patchBookSchema.parse(await req.json());

    if (parsed.action === "ADD_COPIES") {
      const count = parsed.copiesToAdd ?? 1;
      const [setting, existingCopies] = await Promise.all([
        db.librarySetting.findUnique({ where: { collegeId: existing.collegeId } }),
        db.bookCopy.findMany({ where: { collegeId: existing.collegeId }, select: { accessionNo: true, barcode: true } }),
      ]);
      const prefix = setting?.accessionPrefix?.trim() || `${existing.college.code}-ACC`;
      let maxSeq = 0;
      for (const c of existingCopies) {
        const m = (c.accessionNo || c.barcode || "").match(/(\d+)$/);
        if (m) {
          const n = parseInt(m[1], 10);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      }
      const purchaseDt = parsed.purchaseDate ? new Date(`${parsed.purchaseDate}T00:00:00.000Z`) : new Date();
      const added = await db.bookCopy.createMany({
        data: Array.from({ length: count }, (_, i) => {
          const acc = `${prefix}-${String(maxSeq + i + 1).padStart(4, "0")}`;
          return {
            collegeId: existing.collegeId,
            bookId: existing.id,
            barcode: acc,
            accessionNo: acc,
            purchaseDate: purchaseDt,
            billInvoiceNo: parsed.billInvoiceNo || null,
            vendorName: parsed.vendorName || null,
            unitPrice: existing.unitPrice,
          };
        }),
      });
      await writeAuditLog({
        ctx,
        collegeId: existing.collegeId,
        module: "LIBRARY",
        action: "ADD_BOOK_COPIES",
        entityType: "LibraryBook",
        entityId: id,
        newValue: { added: added.count, title: existing.title },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ message: `Added ${added.count} new accession copy(s)!` });
    }

    const updated = await db.libraryBook.update({
      where: { id },
      data: {
        ...(parsed.academicSessionId !== undefined ? { academicSessionId: parsed.academicSessionId || null } : {}),
        ...(parsed.courseId !== undefined ? { courseId: parsed.courseId || null } : {}),
        ...(parsed.academicYear !== undefined ? { academicYear: parsed.academicYear } : {}),
        ...(parsed.subjectId !== undefined ? { subjectId: parsed.subjectId || null } : {}),
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.author !== undefined ? { author: parsed.author } : {}),
        ...(parsed.isbn !== undefined ? { isbn: parsed.isbn || null } : {}),
        ...(parsed.publisher !== undefined ? { publisher: parsed.publisher || null } : {}),
        ...(parsed.edition !== undefined ? { edition: parsed.edition || null } : {}),
        ...(parsed.publicationYear !== undefined ? { publicationYear: parsed.publicationYear } : {}),
        ...(parsed.department !== undefined ? { department: parsed.department } : {}),
        ...(parsed.language !== undefined ? { language: parsed.language } : {}),
        ...(parsed.rackShelfNo !== undefined ? { rackShelfNo: parsed.rackShelfNo || null } : {}),
        ...(parsed.unitPrice !== undefined ? { unitPrice: parsed.unitPrice } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
      },
    });
    return NextResponse.json({ data: updated, message: "Book updated!" });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("library:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete books." }, { status: 403 });
    }
    const { id } = await context.params;
    const existing = await db.libraryBook.findUnique({
      where: { id },
      include: { copies: { include: { _count: { select: { issues: { where: { returnedAt: null } } } } } } },
    });
    if (!existing) return NextResponse.json({ error: "Book not found." }, { status: 404 });
    const issued = existing.copies.reduce((s, c) => s + c._count.issues, 0);
    if (issued > 0) {
      return NextResponse.json({ error: `Cannot delete while ${issued} copy(s) are currently issued.` }, { status: 409 });
    }
    await db.libraryBook.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "LIBRARY",
      action: "DELETE_BOOK",
      entityType: "LibraryBook",
      entityId: id,
      oldValue: { title: existing.title },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
