import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LedgerDirection, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { computeBookBalance } from "@/lib/validators/phase3";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";

export const dynamic = "force-dynamic";

const ZERO = new Prisma.Decimal("0.00");

function d(val: Prisma.Decimal | number | string | null | undefined): Prisma.Decimal {
  if (val === null || val === undefined || val === "") return ZERO;
  if (val instanceof Prisma.Decimal) return val.toDecimalPlaces(2);
  return new Prisma.Decimal(typeof val === "number" ? val.toFixed(2) : String(val)).toDecimalPlaces(2);
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission("accounts:read");
    await ensureAccountingMaster2026Schema();

    const accountIdParam = req.nextUrl.searchParams.get("accountId")?.trim();
    const bookId = req.nextUrl.searchParams.get("bookId")?.trim();
    const mode = req.nextUrl.searchParams.get("mode")?.trim();

    if (accountIdParam || mode === "coa") {
      const bankAccounts = await db.chartOfAccount.findMany({
        where: {
          isActive: true,
          group: "ASSET",
          OR: [
            { code: { in: ["1001", "1002", "1003"] } },
            { accountBookId: { not: null } },
            { name: { contains: "Bank", mode: "insensitive" } },
            { name: { contains: "UPI", mode: "insensitive" } },
          ],
        },
        orderBy: [{ code: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          openingBalance: true,
          openingDrCr: true,
          collegeId: true,
          accountBookId: true,
        },
      });

      const selectedCoa =
        (accountIdParam ? bankAccounts.find((a) => a.id === accountIdParam) : null) ||
        (bookId ? bankAccounts.find((a) => a.accountBookId === bookId) : null) ||
        bankAccounts.find((a) => a.code === "1002") ||
        bankAccounts[0] ||
        null;

      if (!selectedCoa) {
        return NextResponse.json(
          {
            mode: "coa",
            accounts: [],
            account: null,
            data: [],
            summary: { bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 },
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      const lines = await db.journalLine.findMany({
        where: {
          accountId: selectedCoa.id,
          voucher: { status: { in: ["POSTED", "REVERSED"] } },
        },
        include: {
          voucher: {
            select: {
              id: true,
              voucherNo: true,
              voucherDate: true,
              voucherType: true,
              narration: true,
              collegeId: true,
              status: true,
            },
          },
        },
        orderBy: [{ voucher: { voucherDate: "desc" } }, { voucher: { createdAt: "desc" } }],
        take: 400,
      });

      const baseOpening =
        selectedCoa.openingDrCr === "CR"
          ? d(selectedCoa.openingBalance).neg()
          : d(selectedCoa.openingBalance);

      let bookBalance = baseOpening;
      let unclearedDeposits = ZERO;
      let unclearedPayments = ZERO;

      for (const l of lines) {
        const dr = d(l.debit);
        const cr = d(l.credit);
        bookBalance = bookBalance.plus(dr).minus(cr);
        if (!l.isReconciled) {
          unclearedDeposits = unclearedDeposits.plus(dr);
          unclearedPayments = unclearedPayments.plus(cr);
        }
      }

      const reconciledBalance = bookBalance.minus(unclearedDeposits).plus(unclearedPayments);

      return NextResponse.json(
        {
          mode: "coa",
          accounts: bankAccounts.map((a) => ({ id: a.id, code: a.code, name: a.name })),
          account: { id: selectedCoa.id, code: selectedCoa.code, name: selectedCoa.name },
          data: lines.map((l) => {
            const dr = Number(d(l.debit).toFixed(2));
            const cr = Number(d(l.credit).toFixed(2));
            return {
              id: l.id,
              lineId: l.id,
              voucherId: l.voucher.id,
              txnDate: l.voucher.voucherDate.toISOString().slice(0, 10),
              voucherNo: l.voucher.voucherNo,
              voucherType: l.voucher.voucherType,
              description: l.lineNote ? `${l.voucher.narration} (${l.lineNote})` : l.voucher.narration,
              direction: dr > 0 ? "INCOME" : "EXPENSE",
              debit: dr,
              credit: cr,
              amount: dr > 0 ? dr : cr,
              isReconciled: l.isReconciled,
              bankClearedDate: l.bankClearedDate ? l.bankClearedDate.toISOString().slice(0, 10) : null,
            };
          }),
          summary: {
            bookBalance: Number(bookBalance.toFixed(2)),
            unclearedDeposits: Number(unclearedDeposits.toFixed(2)),
            unclearedPayments: Number(unclearedPayments.toFixed(2)),
            reconciledBalance: Number(reconciledBalance.toFixed(2)),
          },
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!bookId) {
      return NextResponse.json({
        data: [],
        summary: { bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 },
      });
    }
    const book = await db.accountBook.findUnique({ where: { id: bookId } });
    if (!book) return NextResponse.json({ error: "Account book not found." }, { status: 404 });

    const txns = await db.ledgerTransaction.findMany({
      where: { accountBookId: bookId },
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    });

    const bookBalance = computeBookBalance(
      Number(book.openingBalance),
      txns.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
    );

    let unclearedDeposits = 0;
    let unclearedPayments = 0;
    for (const t of txns) {
      if (t.isReconciled) continue;
      if (t.direction === LedgerDirection.INCOME) unclearedDeposits += Number(t.amount);
      else unclearedPayments += Number(t.amount);
    }
    const reconciledBalance =
      Math.round((bookBalance - unclearedDeposits + unclearedPayments) * 100) / 100;

    return NextResponse.json(
      {
        book: { id: book.id, name: book.name, bankName: book.bankName },
        data: txns.map((t) => ({
          id: t.id,
          txnDate: t.txnDate.toISOString().slice(0, 10),
          voucherNo: t.voucherNo,
          description: t.description,
          direction: t.direction,
          amount: Number(t.amount),
          isReconciled: t.isReconciled,
          bankClearedDate: t.bankClearedDate ? t.bankClearedDate.toISOString().slice(0, 10) : null,
        })),
        summary: {
          bookBalance,
          unclearedDeposits: Math.round(unclearedDeposits * 100) / 100,
          unclearedPayments: Math.round(unclearedPayments * 100) / 100,
          reconciledBalance,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const patchSchema = z.object({
  txnId: z.string().min(1).optional(),
  lineId: z.string().min(1).optional(),
  lineIds: z.array(z.string().min(1)).optional(),
  isReconciled: z.boolean(),
  bankClearedDate: z.string().optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    await ensureAccountingMaster2026Schema();
    const parsed = patchSchema.parse(await req.json());
    const clearedDate =
      parsed.isReconciled && parsed.bankClearedDate
        ? new Date(`${parsed.bankClearedDate}T00:00:00.000Z`)
        : parsed.isReconciled
          ? new Date()
          : null;

    if (parsed.lineIds && parsed.lineIds.length > 0) {
      await db.journalLine.updateMany({
        where: { id: { in: parsed.lineIds } },
        data: { isReconciled: parsed.isReconciled, bankClearedDate: clearedDate },
      });
      await writeAuditLog({
        ctx,
        module: "ACCOUNTS",
        action: parsed.isReconciled ? "BRS_COA_BATCH_CLEARED" : "BRS_COA_BATCH_UNCLEARED",
        entityType: "JournalLine",
        entityId: parsed.lineIds[0],
        newValue: { count: parsed.lineIds.length, isReconciled: parsed.isReconciled, bankClearedDate: parsed.bankClearedDate },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, count: parsed.lineIds.length });
    }

    if (parsed.lineId) {
      const updated = await db.journalLine.update({
        where: { id: parsed.lineId },
        data: { isReconciled: parsed.isReconciled, bankClearedDate: clearedDate },
        include: { voucher: { select: { collegeId: true, voucherNo: true } } },
      });
      await writeAuditLog({
        ctx,
        collegeId: updated.voucher.collegeId,
        module: "ACCOUNTS",
        action: parsed.isReconciled ? "BRS_COA_MARK_CLEARED" : "BRS_COA_UNMARK_CLEARED",
        entityType: "JournalLine",
        entityId: updated.id,
        newValue: {
          voucherNo: updated.voucher.voucherNo,
          isReconciled: parsed.isReconciled,
          bankClearedDate: parsed.bankClearedDate,
        },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, data: { id: updated.id, isReconciled: updated.isReconciled } });
    }

    if (!parsed.txnId) {
      return NextResponse.json({ error: "Either lineId, lineIds, or txnId is required." }, { status: 400 });
    }

    const updated = await db.ledgerTransaction.update({
      where: { id: parsed.txnId },
      data: {
        isReconciled: parsed.isReconciled,
        bankClearedDate: clearedDate,
      },
    });
    await writeAuditLog({
      ctx,
      collegeId: updated.collegeId,
      module: "ACCOUNTS",
      action: parsed.isReconciled ? "BRS_MARK_CLEARED" : "BRS_UNMARK_CLEARED",
      entityType: "LedgerTransaction",
      entityId: updated.id,
      newValue: { isReconciled: parsed.isReconciled, bankClearedDate: parsed.bankClearedDate },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
