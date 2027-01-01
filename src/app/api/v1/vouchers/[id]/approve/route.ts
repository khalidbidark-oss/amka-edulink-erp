import { NextRequest, NextResponse } from "next/server";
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
        action: "APPROVE",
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
            title: "Accounting Voucher Approved & Posted",
            message: `Voucher ${existing.voucherNo} has been approved and posted.`,
            actionUrl: "/accounts",
            entityType: "JournalVoucher",
            entityId: existing.id,
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({ success: true, data: updated, message: `Voucher ${updated.voucherNo} approved and posted.` });
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
