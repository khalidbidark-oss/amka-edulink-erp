import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchBookSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  author: z.string().trim().min(2).max(140).optional(),
  isbn: z.string().trim().max(30).optional().nullable(),
  publisher: z.string().trim().max(120).optional().nullable(),
  edition: z.string().trim().max(40).optional().nullable(),
  department: z.string().trim().min(2).max(100).optional(),
  rackShelfNo: z.string().trim().max(40).optional().nullable(),
  unitPrice: z.coerce.number().min(0).optional(),
  category: z.enum(["TEXTBOOK", "REFERENCE", "JOURNAL", "E_BOOK", "PROJECT_THESIS"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("library:manage");
    const { id } = await context.params;
    const existing = await db.libraryBook.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Book not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);
    const parsed = patchBookSchema.parse(await req.json());
    const updated = await db.libraryBook.update({ where: { id }, data: parsed });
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
