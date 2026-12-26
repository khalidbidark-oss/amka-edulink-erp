import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { payoutSchema } from "@/lib/validators/phase2";
import { CommissionStatus } from "@prisma/client";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("commissions:payout");
    const { id } = await context.params;
    const existing = await db.commissionLedger.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Ledger entry not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    if (existing.status === CommissionStatus.PAID) {
      return NextResponse.json(
        { error: "This commission payout has already been marked as PAID." },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = payoutSchema.parse(body);

    const updated = await db.$transaction(async (tx) => {
      const paidEntry = await tx.commissionLedger.update({
        where: { id },
        data: {
          status: CommissionStatus.PAID,
          referenceNo: parsed.referenceNo,
          notes: parsed.notes || existing.notes,
          paidAt: new Date(),
        },
        include: { agent: { select: { agencyName: true, agentCode: true } } },
      });

      // Automatically post agent payout into college default Bank/Cash book
      const book =
        (await tx.accountBook.findFirst({
          where: { collegeId: existing.collegeId, bookType: "BANK", isActive: true },
          orderBy: { isDefault: "desc" },
        })) ??
        (await tx.accountBook.findFirst({
          where: { collegeId: existing.collegeId, isActive: true },
        }));

      if (book) {
        await tx.ledgerTransaction.create({
          data: {
            collegeId: existing.collegeId,
            accountBookId: book.id,
            direction: "PAYOUT",
            amount: paidEntry.amount,
            referenceType: "AGENT_PAYOUT",
            referenceId: paidEntry.id,
            description: `Agent Payout — ${paidEntry.agent.agencyName} (${paidEntry.agent.agentCode}) · Ref: ${parsed.referenceNo}`,
            txnDate: new Date(),
            createdById: ctx.userId,
          },
        });
      }

      return paidEntry;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "COMMISSIONS",
      action: "PAYOUT_MARKED_PAID",
      entityType: "CommissionLedger",
      entityId: id,
      oldValue: { status: existing.status },
      newValue: {
        status: updated.status,
        amount: Number(updated.amount),
        referenceNo: updated.referenceNo,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
