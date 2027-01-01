import { NextRequest, NextResponse } from "next/server";
import { DayBookClosingStatus, PettyCashMode, PettyCashTxnType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { putPrivateObject, validateUploadedFile } from "@/lib/storage";
import {
  generateSequentialPettyVoucherNo,
  PETTY_CASH_CATEGORIES,
} from "@/lib/finance-helpers";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { getIstDateKey, isValidDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

function isSuperAdmin(role: string) {
  return String(role ?? "").toUpperCase() === "SUPER_ADMIN";
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const superAdmin = isSuperAdmin(ctx.role);
    if (!superAdmin && !hasPermission(ctx.role, "daybook:read")) {
      return NextResponse.json(
        { error: "Forbidden: You do not have access to Day Book & Petty Cash." },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const dateKey = isValidDateKey(sp.get("date")) ? sp.get("date")! : getIstDateKey();
    const dbDate = new Date(`${dateKey}T00:00:00.000Z`);
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;

    // Ensure at least one Petty Cash Wallet exists for active scope
    const existingWalletsCount = await db.pettyCashWallet.count();
    if (existingWalletsCount === 0) {
      await db.pettyCashWallet.create({
        data: {
          collegeId: null,
          name: "AMKA EduLink HQ — Office Petty Cash",
          openingFloat: 0,
          currentBalance: 0,
          billMandatoryAbove: 500,
        },
      });
    }

    const wallets = await db.pettyCashWallet.findMany({
      where: {
        isActive: true,
        ...(!superAdmin && ctx.role !== "ACCOUNTANT" && ctx.collegeId
          ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
          : requestedCollegeId && requestedCollegeId !== "ALL"
            ? { collegeId: requestedCollegeId === "HQ" ? null : requestedCollegeId }
            : {}),
      },
      orderBy: [{ name: "asc" }],
      include: { college: { select: { id: true, name: true, code: true } } },
    });

    const requestedWalletId = sp.get("walletId")?.trim();
    const activeWallet =
      (requestedWalletId ? wallets.find((w) => w.id === requestedWalletId) : null) ??
      wallets[0] ??
      null;

    if (!activeWallet) {
      return NextResponse.json({
        date: dateKey,
        categories: PETTY_CASH_CATEGORIES,
        wallets: [],
        activeWallet: null,
        kpis: { openingCashFloat: 0, spentToday: 0, currentPettyCashInHand: 0, pendingVerificationBills: 0 },
        transactions: [],
        closing: null,
        pendingClosings: [],
      });
    }

    const [transactions, closing, pendingClosings, pendingBillCount] = await Promise.all([
      db.pettyCashTransaction.findMany({
        where: { walletId: activeWallet.id, txnDate: dbDate },
        orderBy: { createdAt: "desc" },
        include: { college: { select: { name: true, code: true } } },
      }),
      db.dayBookClosing.findUnique({
        where: {
          walletId_closingDate: { walletId: activeWallet.id, closingDate: dbDate },
        },
      }),
      superAdmin || hasPermission(ctx.role, "daybook:verify")
        ? db.dayBookClosing.findMany({
            where: { status: DayBookClosingStatus.SUBMITTED },
            orderBy: { closingDate: "desc" },
            take: 25,
            include: {
              wallet: { select: { id: true, name: true } },
              college: { select: { name: true, code: true } },
              transactions: { orderBy: { createdAt: "asc" } },
            },
          })
        : Promise.resolve([]),
      db.pettyCashTransaction.count({
        where: {
          walletId: activeWallet.id,
          txnType: PettyCashTxnType.EXPENSE,
          status: { in: [DayBookClosingStatus.OPEN, DayBookClosingStatus.SUBMITTED] },
        },
      }),
    ]);

    const spentTodayCash = transactions
      .filter((t) => t.txnType === PettyCashTxnType.EXPENSE && t.mode === PettyCashMode.PETTY_CASH)
      .reduce((s, t) => s + Number(t.amount), 0);
    const spentTodayUpi = transactions
      .filter((t) => t.txnType === PettyCashTxnType.EXPENSE && t.mode === PettyCashMode.OFFICE_UPI)
      .reduce((s, t) => s + Number(t.amount), 0);
    const floatToday = transactions
      .filter((t) => t.txnType === PettyCashTxnType.FLOAT_TOPUP)
      .reduce((s, t) => s + Number(t.amount), 0);

    return NextResponse.json(
      {
        date: dateKey,
        categories: PETTY_CASH_CATEGORIES,
        wallets: wallets.map((w) => ({
          ...w,
          openingFloat: Number(w.openingFloat),
          currentBalance: Number(w.currentBalance),
          billMandatoryAbove: Number(w.billMandatoryAbove),
        })),
        activeWallet: {
          ...activeWallet,
          openingFloat: Number(activeWallet.openingFloat),
          currentBalance: Number(activeWallet.currentBalance),
          billMandatoryAbove: Number(activeWallet.billMandatoryAbove),
        },
        kpis: {
          openingCashFloat: Number(activeWallet.openingFloat),
          floatToday,
          spentToday: Math.round((spentTodayCash + spentTodayUpi) * 100) / 100,
          spentTodayCash: Math.round(spentTodayCash * 100) / 100,
          spentTodayUpi: Math.round(spentTodayUpi * 100) / 100,
          currentPettyCashInHand: Number(activeWallet.currentBalance),
          pendingVerificationBills: pendingBillCount,
        },
        transactions: transactions.map((t) => ({
          ...t,
          amount: Number(t.amount),
          txnDate: t.txnDate.toISOString().slice(0, 10),
        })),
        closing: closing
          ? {
              ...closing,
              closingDate: closing.closingDate.toISOString().slice(0, 10),
              openingCash: Number(closing.openingCash),
              floatIssued: Number(closing.floatIssued),
              totalSpentCash: Number(closing.totalSpentCash),
              totalSpentUpi: Number(closing.totalSpentUpi),
              expectedCash: Number(closing.expectedCash),
              physicalCash: Number(closing.physicalCash),
              difference: Number(closing.difference),
            }
          : null,
        pendingClosings: pendingClosings.map((c) => ({
          ...c,
          closingDate: c.closingDate.toISOString().slice(0, 10),
          expectedCash: Number(c.expectedCash),
          physicalCash: Number(c.physicalCash),
          difference: Number(c.difference),
          totalSpentCash: Number(c.totalSpentCash),
          totalSpentUpi: Number(c.totalSpentUpi),
          transactions: c.transactions.map((t) => ({ ...t, amount: Number(t.amount) })),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const superAdmin = isSuperAdmin(ctx.role);
    if (!superAdmin && !hasPermission(ctx.role, "daybook:write")) {
      return NextResponse.json(
        { error: "Forbidden: Only Admission Handler or Super Admin can add petty cash expenses." },
        { status: 403 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let walletId = "";
    let dateKey = getIstDateKey();
    let category = "";
    let partyName = "";
    let amount = 0;
    let mode: PettyCashMode = PettyCashMode.PETTY_CASH;
    let billNo = "";
    let remarks = "";
    let file: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      walletId = String(fd.get("walletId") ?? "").trim();
      dateKey = String(fd.get("txnDate") ?? getIstDateKey()).trim();
      category = String(fd.get("category") ?? "").trim();
      partyName = String(fd.get("partyName") ?? "").trim();
      amount = Number(fd.get("amount") ?? 0);
      mode = String(fd.get("mode") ?? "PETTY_CASH").toUpperCase() === "OFFICE_UPI"
        ? PettyCashMode.OFFICE_UPI
        : PettyCashMode.PETTY_CASH;
      billNo = String(fd.get("billNo") ?? "").trim();
      remarks = String(fd.get("remarks") ?? "").trim();
      const maybeFile = fd.get("bill");
      if (maybeFile instanceof File && maybeFile.size > 0) file = maybeFile;
    } else {
      const body = await req.json();
      walletId = String(body.walletId ?? "").trim();
      dateKey = String(body.txnDate ?? getIstDateKey()).trim();
      category = String(body.category ?? "").trim();
      partyName = String(body.partyName ?? "").trim();
      amount = Number(body.amount ?? 0);
      mode = String(body.mode ?? "PETTY_CASH").toUpperCase() === "OFFICE_UPI"
        ? PettyCashMode.OFFICE_UPI
        : PettyCashMode.PETTY_CASH;
      billNo = String(body.billNo ?? "").trim();
      remarks = String(body.remarks ?? "").trim();
    }

    if (!walletId || !category || !partyName || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Wallet, Category, Paid To, and a positive Amount are required." },
        { status: 400 }
      );
    }
    if (!isValidDateKey(dateKey)) {
      return NextResponse.json({ error: "Invalid transaction date." }, { status: 400 });
    }

    const wallet = await db.pettyCashWallet.findUnique({ where: { id: walletId } });
    if (!wallet) {
      return NextResponse.json({ error: "Petty cash wallet not found." }, { status: 404 });
    }

    // Mandatory bill threshold check
    const threshold = Number(wallet.billMandatoryAbove || 500);
    if (!superAdmin && amount >= threshold && !file) {
      return NextResponse.json(
        { error: `Bill / Receipt photo or PDF upload is mandatory for expenses of ₹${threshold} and above.` },
        { status: 400 }
      );
    }

    const dbDate = new Date(`${dateKey}T00:00:00.000Z`);
    const existingClosing = await db.dayBookClosing.findUnique({
      where: { walletId_closingDate: { walletId, closingDate: dbDate } },
    });
    if (
      !superAdmin &&
      existingClosing &&
      (existingClosing.status === DayBookClosingStatus.SUBMITTED ||
        existingClosing.status === DayBookClosingStatus.VERIFIED)
    ) {
      return NextResponse.json(
        { error: "This day's Day Book is already submitted/verified and locked. Contact Super Admin to unlock." },
        { status: 403 }
      );
    }

    let billStorageKey: string | null = null;
    let billStorageDriver: string | null = null;
    let billMimeType: string | null = null;
    let billOriginalName: string | null = null;

    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const valid = validateUploadedFile(buffer, file.type);
      if (!valid.valid) {
        return NextResponse.json({ error: valid.error || "Invalid bill file." }, { status: 400 });
      }
      const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const key = `petty-cash/${walletId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const stored = await putPrivateObject(key, buffer, file.type);
      billStorageKey = stored.storageKey;
      billStorageDriver = stored.driver;
      billMimeType = file.type;
      billOriginalName = file.name.slice(0, 140);
    }

    const created = await db.$transaction(async (tx) => {
      const voucherNo = await generateSequentialPettyVoucherNo(tx);
      const txn = await tx.pettyCashTransaction.create({
        data: {
          voucherNo,
          walletId,
          collegeId: wallet.collegeId,
          txnDate: dbDate,
          txnType: PettyCashTxnType.EXPENSE,
          category,
          partyName,
          amount,
          mode,
          billNo: billNo || null,
          remarks: remarks || null,
          billStorageKey,
          billStorageDriver,
          billMimeType,
          billOriginalName,
          status: DayBookClosingStatus.OPEN,
          createdById: ctx.userId,
        },
      });
      if (mode === PettyCashMode.PETTY_CASH) {
        await tx.pettyCashWallet.update({
          where: { id: walletId },
          data: { currentBalance: { decrement: amount } },
        });
      }
      const mappedExpenseCoa = await tx.chartOfAccount.findFirst({
        where: {
          name: { equals: category, mode: "insensitive" },
          accountType: "LEDGER",
          isActive: true,
          ...(wallet.collegeId
            ? { OR: [{ collegeId: wallet.collegeId }, { collegeId: null }] }
            : {}),
        },
        select: { id: true },
      });
      await postJournalVoucherInTx(tx, {
        collegeId: wallet.collegeId,
        voucherTypeCode: "PAYMENT",
        voucherDate: dbDate,
        narration: `Petty Cash Expense: ${category} — ${partyName}${remarks ? ` (${remarks})` : ""}`,
        referenceType: "PETTY_CASH_TXN",
        referenceId: txn.id,
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines: [
          {
            ...(mappedExpenseCoa ? { accountId: mappedExpenseCoa.id } : { accountCode: "4003" }),
            debit: amount,
            credit: 0,
            lineNote: `${category}: ${partyName}`,
          },
          {
            accountCode: mode === PettyCashMode.OFFICE_UPI ? "1010" : "1002",
            debit: 0,
            credit: amount,
            lineNote: wallet.name,
          },
        ],
      });
      return txn;
    });

    await writeAuditLog({
      ctx,
      collegeId: wallet.collegeId,
      module: "DAY_BOOK",
      action: "ADD_PETTY_CASH_EXPENSE",
      entityType: "PettyCashTransaction",
      entityId: created.id,
      newValue: { voucherNo: created.voucherNo, category, partyName, amount, mode },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { success: true, data: { ...created, amount: Number(created.amount) }, message: `Expense recorded (${created.voucherNo}).` },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
