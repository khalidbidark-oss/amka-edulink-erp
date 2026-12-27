import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { isValidIfsc, maskAccountNumber } from "@/lib/accounts-2026";

export const dynamic = "force-dynamic";

const patchBookSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  bankName: z.string().trim().max(120).optional().nullable(),
  accountNumber: z.string().trim().max(40).optional().nullable(),
  ifscCode: z.string().trim().max(20).optional().nullable(),
  branch: z.string().trim().max(120).optional().nullable(),
  upiId: z.string().trim().max(80).optional().nullable(),
  accountHolderName: z.string().trim().max(120).optional().nullable(),
  openingBalance: z.coerce.number().min(0).max(1000000000).optional(),
  isDefaultFeeAccount: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("accounts:write");
    const { id } = await context.params;
    const existing = await db.accountBook.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const parsed = patchBookSchema.parse(await req.json());
    if (parsed.ifscCode && !isValidIfsc(parsed.ifscCode)) {
      return NextResponse.json({ error: "Invalid IFSC code format." }, { status: 400 });
    }

    const updated = await db.$transaction(async (tx) => {
      if (parsed.isDefaultFeeAccount && !existing.isTrustHq) {
        await tx.accountBook.updateMany({
          where: { collegeId: existing.collegeId, bookType: existing.bookType, isTrustHq: false },
          data: { isDefaultFeeAccount: false, isDefault: false },
        });
      }
      return tx.accountBook.update({
        where: { id },
        data: {
          ...(parsed.name !== undefined ? { name: parsed.name } : {}),
          ...(parsed.bankName !== undefined ? { bankName: parsed.bankName || null } : {}),
          ...(parsed.accountNumber !== undefined
            ? {
                accountNumber: parsed.accountNumber || null,
                accountNoMask: maskAccountNumber(parsed.accountNumber),
              }
            : {}),
          ...(parsed.ifscCode !== undefined ? { ifscCode: parsed.ifscCode ? parsed.ifscCode.toUpperCase() : null } : {}),
          ...(parsed.branch !== undefined ? { branch: parsed.branch || null } : {}),
          ...(parsed.upiId !== undefined ? { upiId: parsed.upiId || null } : {}),
          ...(parsed.accountHolderName !== undefined ? { accountHolderName: parsed.accountHolderName || null } : {}),
          ...(parsed.openingBalance !== undefined ? { openingBalance: parsed.openingBalance } : {}),
          ...(parsed.isDefaultFeeAccount !== undefined
            ? { isDefaultFeeAccount: parsed.isDefaultFeeAccount, isDefault: parsed.isDefaultFeeAccount }
            : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ACCOUNTS",
      action: "UPDATE_ACCOUNT_BOOK",
      entityType: "AccountBook",
      entityId: id,
      oldValue: { name: existing.name, openingBalance: Number(existing.openingBalance) },
      newValue: { name: updated.name, openingBalance: Number(updated.openingBalance), bankName: updated.bankName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated, message: "Account updated!" });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("accounts:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can delete Cash or Bank accounts." },
        { status: 403 }
      );
    }
    const { id } = await context.params;
    const existing = await db.accountBook.findUnique({
      where: { id },
      include: { _count: { select: { transactions: true, cashIssuesOut: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (existing._count.transactions > 0 || existing._count.cashIssuesOut > 0) {
      return NextResponse.json(
        { error: `Cannot delete account with ${existing._count.transactions} transaction(s) / ${existing._count.cashIssuesOut} cash issue(s). Archive it instead.` },
        { status: 409 }
      );
    }

    await db.accountBook.delete({ where: { id } });
    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ACCOUNTS",
      action: "DELETE_ACCOUNT_BOOK",
      entityType: "AccountBook",
      entityId: id,
      oldValue: { name: existing.name, bookType: existing.bookType },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, message: "Account deleted." });
  } catch (err) {
    return handleApiError(err);
  }
}
