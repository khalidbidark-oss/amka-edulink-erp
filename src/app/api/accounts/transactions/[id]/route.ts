import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete or reverse posted ledger vouchers." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.ledgerTransaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Ledger entry not found." }, { status: 404 });
    }

    const linkedVoucher = await db.journalVoucher.findFirst({
      where: { referenceType: "LEDGER_TXN", referenceId: id },
      select: { id: true, voucherNo: true },
    });
    if (linkedVoucher || existing.isLocked) {
      return NextResponse.json(
        {
          error:
            "Posted accounting entries are immutable and cannot be deleted. Use Reversal Voucher (/api/v1/vouchers/[id]/reverse) instead.",
          voucherId: linkedVoucher?.id ?? null,
          voucherNo: linkedVoucher?.voucherNo ?? existing.voucherNo,
        },
        { status: 400 }
      );
    }

    let reason = "";
    try {
      const b = await req.json();
      if (typeof b?.reason === "string") reason = b.reason.trim();
    } catch { /* empty */ }

    await db.ledgerTransaction.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ACCOUNTS",
      action: "DELETE_LEDGER_VOUCHER",
      entityType: "LedgerTransaction",
      entityId: id,
      oldValue: {
        voucherNo: existing.voucherNo,
        direction: existing.direction,
        amount: Number(existing.amount),
        description: existing.description,
      },
      newValue: { deleted: true, reason: reason || null },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, message: "Ledger voucher deleted and audited." });
  } catch (err) {
    return handleApiError(err);
  }
}

async function blockPostedLedgerMutation(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const existing = await db.ledgerTransaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Ledger entry not found." }, { status: 404 });
    }
    const linkedVoucher = await db.journalVoucher.findFirst({
      where: { referenceType: "LEDGER_TXN", referenceId: id },
      select: { id: true, voucherNo: true },
    });
    return NextResponse.json(
      {
        error:
          "Posted accounting entries are immutable and cannot be edited. Use Reversal Voucher (/api/v1/vouchers/[id]/reverse) instead.",
        voucherId: linkedVoucher?.id ?? null,
        voucherNo: linkedVoucher?.voucherNo ?? existing.voucherNo,
      },
      { status: 400 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return blockPostedLedgerMutation(req, context);
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return blockPostedLedgerMutation(req, context);
}
