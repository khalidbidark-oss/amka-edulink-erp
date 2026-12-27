import { NextRequest, NextResponse } from "next/server";
import { AdvanceStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["ACTIVE", "CLOSED"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("payroll:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can close or reopen advances." }, { status: 403 });
    }
    const { id } = await context.params;
    const parsed = patchSchema.parse(await req.json());
    const adv = await db.staffAdvance.findUnique({ where: { id } });
    if (!adv) return NextResponse.json({ error: "Not found." }, { status: 404 });

    const updated = await db.staffAdvance.update({
      where: { id },
      data: {
        status: parsed.status === "CLOSED" ? AdvanceStatus.CLOSED : AdvanceStatus.ACTIVE,
        ...(parsed.status === "CLOSED" ? { remainingBalance: 0 } : {}),
      },
    });
    await writeAuditLog({
      ctx,
      collegeId: adv.collegeId,
      module: "PAYROLL",
      action: `ADVANCE_${parsed.status}`,
      entityType: "StaffAdvance",
      entityId: id,
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ data: updated, message: `Advance marked ${parsed.status}.` });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("payroll:manage");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can delete advances." }, { status: 403 });
    }
    const { id } = await context.params;
    const adv = await db.staffAdvance.findUnique({ where: { id } });
    if (!adv) return NextResponse.json({ error: "Not found." }, { status: 404 });

    await db.$transaction(async (tx) => {
      if (adv.ledgerTxnId) {
        await tx.ledgerTransaction.delete({ where: { id: adv.ledgerTxnId } }).catch(() => null);
      }
      await tx.staffAdvance.delete({ where: { id } });
    });

    await writeAuditLog({
      ctx,
      collegeId: adv.collegeId,
      module: "PAYROLL",
      action: "DELETE_STAFF_ADVANCE",
      entityType: "StaffAdvance",
      entityId: id,
      oldValue: { amount: Number(adv.amount), reason: adv.reason },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true, message: "Advance deleted & reversed." });
  } catch (err) {
    return handleApiError(err);
  }
}
