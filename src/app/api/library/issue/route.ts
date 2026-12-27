import { NextRequest, NextResponse } from "next/server";
import { BookCopyStatus, BorrowerType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const issueSchema = z.object({
  collegeId: z.string().optional().nullable(),
  barcode: z.string().trim().min(1, "Accession No. / Barcode is required"),
  borrowerType: z.nativeEnum(BorrowerType),
  borrowerId: z.string().min(1, "Select borrower"),
  dueDate: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const parsed = issueSchema.parse(await req.json());
    const preferredCollegeId = parsed.collegeId?.trim() || null;

    const copy = await db.bookCopy.findFirst({
      where: {
        OR: [
          { barcode: { equals: parsed.barcode, mode: "insensitive" } },
          { accessionNo: { equals: parsed.barcode, mode: "insensitive" } },
        ],
        ...(String(ctx.role).toUpperCase() !== "SUPER_ADMIN" && ctx.collegeId
          ? { collegeId: ctx.collegeId }
          : preferredCollegeId
            ? { collegeId: preferredCollegeId }
            : {}),
      },
      include: { book: { select: { id: true, title: true } } },
    });
    if (!copy) {
      return NextResponse.json({ error: `Book copy "${parsed.barcode}" not found.` }, { status: 404 });
    }
    assertCollegeAccess(ctx, copy.collegeId);
    if (copy.status !== BookCopyStatus.AVAILABLE) {
      return NextResponse.json({ error: `Copy ${copy.accessionNo || copy.barcode} is currently ${copy.status}.` }, { status: 409 });
    }

    const setting = await db.librarySetting.findUnique({ where: { collegeId: copy.collegeId } });
    const maxBooks = parsed.borrowerType === "STUDENT" ? (setting?.studentMaxBooks ?? 3) : (setting?.facultyMaxBooks ?? 6);
    const loanDays = parsed.borrowerType === "STUDENT" ? (setting?.studentLoanDays ?? 14) : (setting?.facultyLoanDays ?? 30);
    const finePerDay = Number(setting?.finePerDayInr ?? 5);

    const activeCount = await db.bookIssue.count({
      where: {
        returnedAt: null,
        ...(parsed.borrowerType === "STUDENT" ? { studentId: parsed.borrowerId } : { staffId: parsed.borrowerId }),
      },
    });
    if (activeCount >= maxBooks) {
      return NextResponse.json(
        { error: `Borrower already holds ${activeCount} book(s) (limit: ${maxBooks}). Return a book first.` },
        { status: 409 }
      );
    }

    const dueDt = parsed.dueDate
      ? new Date(`${parsed.dueDate.slice(0, 10)}T00:00:00.000Z`)
      : new Date(Date.now() + loanDays * 86400000);

    const issue = await db.$transaction(async (tx) => {
      await tx.bookCopy.update({ where: { id: copy.id }, data: { status: BookCopyStatus.ISSUED } });
      return tx.bookIssue.create({
        data: {
          collegeId: copy.collegeId,
          copyId: copy.id,
          bookId: copy.book.id,
          borrowerType: parsed.borrowerType,
          studentId: parsed.borrowerType === "STUDENT" ? parsed.borrowerId : null,
          staffId: parsed.borrowerType === "STAFF" ? parsed.borrowerId : null,
          dueDate: dueDt,
          finePerDay,
          issuedById: ctx.userId,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: copy.collegeId,
      module: "LIBRARY",
      action: "ISSUE_BOOK",
      entityType: "BookIssue",
      entityId: issue.id,
      newValue: { accessionNo: copy.accessionNo || copy.barcode, book: copy.book.title },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: issue, bookTitle: copy.book.title, message: `Issued "${copy.book.title}"!` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
