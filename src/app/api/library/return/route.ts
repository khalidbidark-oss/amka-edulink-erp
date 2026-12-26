import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeLibraryFine, returnBookSchema } from "@/lib/validators/phase5";
import { BookCopyStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const body = await req.json();
    const parsed = returnBookSchema.parse(body);

    const copy = await db.bookCopy.findFirst({
      where: {
        barcode: parsed.barcode,
        ...(ctx.role !== "SUPER_ADMIN" && ctx.collegeId ? { collegeId: ctx.collegeId } : {}),
      },
      include: {
        book: { select: { title: true } },
        issues: { where: { returnedAt: null }, orderBy: { issuedAt: "desc" }, take: 1 },
      },
    });
    if (!copy || !copy.issues[0]) {
      return NextResponse.json(
        { error: `No active issue found for barcode "${parsed.barcode}".` },
        { status: 404 }
      );
    }
    assertCollegeAccess(ctx, copy.collegeId);

    const activeIssue = copy.issues[0];
    const now = new Date();
    const fineAmount = computeLibraryFine(activeIssue.dueDate, now, 5);

    const updated = await db.$transaction(async (tx) => {
      await tx.bookCopy.update({
        where: { id: copy.id },
        data: { status: BookCopyStatus.AVAILABLE },
      });
      return tx.bookIssue.update({
        where: { id: activeIssue.id },
        data: {
          returnedAt: now,
          fineAmount,
          finePaid: fineAmount === 0 ? true : Boolean(parsed.finePaid),
        },
      });
    });

    return NextResponse.json({
      data: updated,
      bookTitle: copy.book.title,
      fineAmount,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
