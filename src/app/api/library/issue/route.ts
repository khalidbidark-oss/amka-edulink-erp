import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { issueBookSchema } from "@/lib/validators/phase5";
import { BookCopyStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const body = await req.json();
    const parsed = issueBookSchema.parse(body);

    const copy = await db.bookCopy.findFirst({
      where: {
        barcode: parsed.barcode,
        ...(ctx.role !== "SUPER_ADMIN" && ctx.collegeId ? { collegeId: ctx.collegeId } : {}),
      },
      include: { book: { select: { title: true } } },
    });
    if (!copy) {
      return NextResponse.json({ error: `Barcode "${parsed.barcode}" not found in your college library.` }, { status: 404 });
    }
    assertCollegeAccess(ctx, copy.collegeId);

    if (copy.status !== BookCopyStatus.AVAILABLE) {
      return NextResponse.json(
        { error: `Copy ${copy.barcode} is currently ${copy.status}.` },
        { status: 409 }
      );
    }

    const issue = await db.$transaction(async (tx) => {
      await tx.bookCopy.update({
        where: { id: copy.id },
        data: { status: BookCopyStatus.ISSUED },
      });
      return tx.bookIssue.create({
        data: {
          collegeId: copy.collegeId,
          copyId: copy.id,
          borrowerType: parsed.borrowerType,
          studentId: parsed.borrowerType === "STUDENT" ? parsed.borrowerId : null,
          staffId: parsed.borrowerType === "STAFF" ? parsed.borrowerId : null,
          dueDate: new Date(parsed.dueDate),
        },
      });
    });

    return NextResponse.json({ data: issue, bookTitle: copy.book.title }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
