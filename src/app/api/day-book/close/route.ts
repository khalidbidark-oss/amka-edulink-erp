import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DayBookClosingStatus, PettyCashMode, PettyCashTxnType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { isValidDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const closeSchema = z.object({
  walletId: z.string().min(1),
  date: z.string().min(10),
  denominations: z.object({
    d500: z.coerce.number().int().min(0).default(0),
    d200: z.coerce.number().int().min(0).default(0),
    d100: z.coerce.number().int().min(0).default(0),
    d50: z.coerce.number().int().min(0).default(0),
    d20: z.coerce.number().int().min(0).default(0),
    d10: z.coerce.number().int().min(0).default(0),
    coins: z.coerce.number().min(0).default(0),
  }),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuper && !hasPermission(ctx.role, "daybook:write")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = closeSchema.parse(await req.json());
    if (!isValidDateKey(parsed.date)) {
      return NextResponse.json({ error: "Invalid closing date." }, { status: 400 });
    }
    const dbDate = new Date(`${parsed.date}T00:00:00.000Z`);

    const wallet = await db.pettyCashWallet.findUnique({ where: { id: parsed.walletId } });
    if (!wallet) return NextResponse.json({ error: "Wallet not found." }, { status: 404 });

    const existing = await db.dayBookClosing.findUnique({
      where: { walletId_closingDate: { walletId: wallet.id, closingDate: dbDate } },
    });
    if (
      !isSuper &&
      existing &&
      (existing.status === DayBookClosingStatus.SUBMITTED ||
        existing.status === DayBookClosingStatus.VERIFIED)
    ) {
      return NextResponse.json(
        { error: "Day closing is already submitted or verified and locked." },
        { status: 403 }
      );
    }

    const d = parsed.denominations;
    const physicalCash =
      Math.round(
        (d.d500 * 500 + d.d200 * 200 + d.d100 * 100 + d.d50 * 50 + d.d20 * 20 + d.d10 * 10 + d.coins) *
          100
      ) / 100;

    const txns = await db.pettyCashTransaction.findMany({
      where: { walletId: wallet.id, txnDate: dbDate },
    });
    const floatIssued = txns
      .filter((t) => t.txnType === PettyCashTxnType.FLOAT_TOPUP)
      .reduce((s, t) => s + Number(t.amount), 0);
    const totalSpentCash = txns
      .filter((t) => t.txnType === PettyCashTxnType.EXPENSE && t.mode === PettyCashMode.PETTY_CASH)
      .reduce((s, t) => s + Number(t.amount), 0);
    const totalSpentUpi = txns
      .filter((t) => t.txnType === PettyCashTxnType.EXPENSE && t.mode === PettyCashMode.OFFICE_UPI)
      .reduce((s, t) => s + Number(t.amount), 0);

    const expectedCash = Math.round(Number(wallet.currentBalance) * 100) / 100;
    const difference = Math.round((physicalCash - expectedCash) * 100) / 100;

    const closing = await db.$transaction(async (tx) => {
      const saved = await tx.dayBookClosing.upsert({
        where: { walletId_closingDate: { walletId: wallet.id, closingDate: dbDate } },
        update: {
          openingCash: Number(wallet.openingFloat),
          floatIssued,
          totalSpentCash,
          totalSpentUpi,
          expectedCash,
          physicalCash,
          difference,
          denominations: d,
          status: DayBookClosingStatus.SUBMITTED,
          submittedById: ctx.userId,
          submittedAt: new Date(),
          remarks: parsed.remarks || null,
        },
        create: {
          walletId: wallet.id,
          collegeId: wallet.collegeId,
          closingDate: dbDate,
          openingCash: Number(wallet.openingFloat),
          floatIssued,
          totalSpentCash,
          totalSpentUpi,
          expectedCash,
          physicalCash,
          difference,
          denominations: d,
          status: DayBookClosingStatus.SUBMITTED,
          submittedById: ctx.userId,
          submittedAt: new Date(),
          remarks: parsed.remarks || null,
        },
      });
      await tx.pettyCashTransaction.updateMany({
        where: {
          walletId: wallet.id,
          txnDate: dbDate,
          status: { in: [DayBookClosingStatus.OPEN, DayBookClosingStatus.RETURNED] },
        },
        data: { closingId: saved.id, status: DayBookClosingStatus.SUBMITTED },
      });
      return saved;
    });

    await writeAuditLog({
      ctx,
      collegeId: wallet.collegeId,
      module: "DAY_BOOK",
      action: "SUBMIT_DAY_CLOSING",
      entityType: "DayBookClosing",
      entityId: closing.id,
      newValue: { date: parsed.date, expectedCash, physicalCash, difference, txnsCount: txns.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      data: closing,
      message: "Day Book closed & submitted for Accountant / Super Admin verification.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
