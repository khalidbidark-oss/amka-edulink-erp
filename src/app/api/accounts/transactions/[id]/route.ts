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
