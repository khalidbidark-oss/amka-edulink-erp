import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { runAccountingBackfill } from "@/lib/accounting-backfill";

export const dynamic = "force-dynamic";

const backfillSchema = z.object({
  dryRun: z.boolean().optional().default(true),
  confirmExecute: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Historical Accounting Backfill is restricted to Super Admin only." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = backfillSchema.parse(body);

    if (!parsed.dryRun && !parsed.confirmExecute) {
      return NextResponse.json(
        { error: "Explicit confirmExecute: true is required to execute historical backfill." },
        { status: 400 }
      );
    }

    const result = await runAccountingBackfill({
      dryRun: parsed.dryRun,
      actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
    });

    if (!parsed.dryRun) {
      await writeAuditLog({
        ctx,
        module: "ACCOUNTING_MASTER",
        action: "EXECUTE_ACCOUNTING_BACKFILL",
        entityType: "JournalVoucher",
        entityId: "BACKFILL_BATCH",
        newValue: result.totals,
        ipAddress: await getRequestIp(),
      });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
