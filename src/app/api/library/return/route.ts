import { NextRequest, NextResponse } from "next/server";
import { BookCopyStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeLibraryFine } from "@/lib/validators/phase5";
import { createFlexibleLinkedFee } from "@/lib/hostel-transport-helpers";

export const dynamic = "force-dynamic";

const returnActionSchema = z.object({
  issueId: z.string().optional(),
  barcode: z.string().optional(),
  action: z.enum(["RETURN", "RENEW", "WAIVE"]).default("RETURN"),
  finePaid: z.boolean().optional(),
  postToFeeLedger: z.boolean().optional(),
  remarks: z.string().trim().max(240).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const parsed = returnActionSchema.parse(await req.json());

    const activeIssue = parsed.issueId
      ? await db.bookIssue.findUnique({ where: { id: parsed.issueId }, include: { copy: { include: { book: true } } } })
      : await db.bookIssue.findFirst({
          where: {
            returnedAt: null,
            copy: {
              OR: [
                { barcode: { equals: parsed.barcode || "", mode: "insensitive" } },
                { accessionNo: { equals: parsed.barcode || "", mode: "insensitive" } },
              ],
            },
          },
          include: { copy: { include: { book: true } } },
        });

    if (!activeIssue) {
      return NextResponse.json({ error: "Active book issue not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, activeIssue.collegeId);

    if (parsed.action === "RENEW") {
      const nextDue = new Date(activeIssue.dueDate.getTime() + 14 * 86400000);
      const updated = await db.bookIssue.update({
        where: { id: activeIssue.id },
        data: { dueDate: nextDue, renewCount: { increment: 1 } },
      });
      return NextResponse.json({ data: updated, message: `Renewed for +14 days (New due: ${nextDue.toISOString().slice(0, 10)}).` });
    }

    if (parsed.action === "WAIVE") {
      if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "Forbidden: Only Super Admin can waive library fines." }, { status: 403 });
      }
      const updated = await db.bookIssue.update({
        where: { id: activeIssue.id },
        data: { fineStatus: "WAIVED_BY_SUPER_ADMIN", finePaid: true, remarks: parsed.remarks || "Waived by Super Admin" },
      });
      await writeAuditLog({
        ctx,
        collegeId: activeIssue.collegeId,
        module: "LIBRARY",
        action: "WAIVE_LIBRARY_FINE",
        entityType: "BookIssue",
        entityId: activeIssue.id,
        newValue: { amount: Number(activeIssue.fineAmount), remarks: parsed.remarks },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ data: updated, message: "Fine waived by Super Admin." });
    }

    // RETURN
    const now = new Date();
    const rate = Number(activeIssue.finePerDay || 5);
    const fineAmount = computeLibraryFine(activeIssue.dueDate, now, rate);

    const updated = await db.$transaction(async (tx) => {
      await tx.bookCopy.update({
        where: { id: activeIssue.copyId },
        data: { status: BookCopyStatus.AVAILABLE },
      });

      let posted = false;
      if (parsed.postToFeeLedger && fineAmount > 0 && activeIssue.studentId) {
        await createFlexibleLinkedFee(tx, {
          collegeId: activeIssue.collegeId,
          studentId: activeIssue.studentId,
          title: `Library Overdue Fine — ${activeIssue.copy.book.title}`,
          amount: fineAmount,
          dueDate: now,
          label: "Library Late Fine",
        });
        posted = true;
      }

      const fineStatus =
        fineAmount === 0
          ? "NONE"
          : parsed.finePaid
            ? "PAID"
            : "PENDING";

      return tx.bookIssue.update({
        where: { id: activeIssue.id },
        data: {
          returnedAt: now,
          fineAmount,
          finePaid: fineAmount === 0 ? true : Boolean(parsed.finePaid),
          fineStatus,
          postedToFeeLedger: posted,
          returnedById: ctx.userId,
          remarks: parsed.remarks || null,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: activeIssue.collegeId,
      module: "LIBRARY",
      action: "RETURN_BOOK",
      entityType: "BookIssue",
      entityId: activeIssue.id,
      newValue: { book: activeIssue.copy.book.title, fineAmount, finePaid: updated.finePaid, postedToFeeLedger: updated.postedToFeeLedger },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: updated,
      fineAmount,
      message: fineAmount > 0 ? `Book returned! Overdue fine: ₹${fineAmount}.` : "Book returned cleanly!",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
