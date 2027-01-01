import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";
import {
  AccountingEngineError,
  transitionVoucherStatusInTx,
} from "@/lib/accounting-engine";

export const dynamic = "force-dynamic";

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "Rejection reason is required").max(300),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("accounts:write");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureAccountingMaster2026Schema();

    const { id } = await context.params;
    const parsed = rejectSchema.parse(await req.json());
    const existing = await db.journalVoucher.findUnique({
      where: { id },
      select: { id: true, collegeId: true, createdById: true, voucherNo: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Voucher not found." }, { status: 404 });
    }
    if (existing.collegeId && String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const updated = await db.$transaction((tx) =>
      transitionVoucherStatusInTx(tx, {
        voucherId: id,
        action: "REJECT",
        reason: parsed.reason,
        actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
        correlationId: req.headers.get("x-request-id") || undefined,
      })
    );

    if (existing.createdById && existing.createdById !== ctx.userId) {
      await db.inAppNotification
        .create({
          data: {
            collegeId: existing.collegeId,
            recipientUserId: existing.createdById,
            category: "WORKFLOW",
            title: "Accounting Voucher Rejected",
            message: `Voucher ${existing.voucherNo} was rejected: ${parsed.reason}`,
            actionUrl: "/accounts",
            entityType: "JournalVoucher",
            entityId: existing.id,
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({ success: true, data: updated, message: `Voucher ${updated.voucherNo} rejected.` });
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
