import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";
import {
  AccountingEngineError,
  reverseJournalVoucherInTx,
} from "@/lib/accounting-engine";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const reverseSchema = z.object({
  reason: z.string().trim().min(3, "Reversal reason is required").max(300),
  reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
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
    const parsed = reverseSchema.parse(await req.json());
    const existing = await db.journalVoucher.findUnique({
      where: { id },
      select: { id: true, collegeId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Voucher not found." }, { status: 404 });
    }
    if (existing.collegeId && String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const revDate = new Date(`${parsed.reversalDate || getIstDateKey()}T00:00:00.000Z`);
    const result = await db.$transaction((tx) =>
      reverseJournalVoucherInTx(tx, {
        voucherId: id,
        reason: parsed.reason,
        reversalDate: revDate,
        actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
        correlationId: req.headers.get("x-request-id") || undefined,
      })
    );

    return NextResponse.json({
      success: true,
      data: result.reversal,
      message: `Reversal Voucher ${result.reversal.voucherNo} posted.`,
    });
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
