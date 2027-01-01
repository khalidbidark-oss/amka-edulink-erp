import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { putPrivateObject, validateUploadedFile } from "@/lib/storage";
import { generateVoucherNo } from "@/lib/finance-helpers";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { parseFinancialYear } from "@/lib/accounts-2026";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const bookId = searchParams.get("bookId");
    const direction = searchParams.get("direction") as LedgerDirection | null;
    const dateFilter = searchParams.get("date");
    const collegeParam = searchParams.get("collegeId")?.trim() || null;
    const fy = searchParams.get("fy") ? parseFinancialYear(searchParams.get("fy")) : null;

    const baseWhere =
      collegeParam === "HQ"
        ? { accountBook: { isTrustHq: true } }
        : buildCollegeWhere(ctx, collegeParam && collegeParam !== "ALL" ? collegeParam : null);

    const where = {
      ...baseWhere,
      ...(bookId ? { accountBookId: bookId } : {}),
      ...(direction ? { direction } : {}),
      ...(dateFilter
        ? { txnDate: new Date(`${dateFilter}T00:00:00.000Z`) }
        : fy
          ? { txnDate: { gte: new Date(`${fy.startDate}T00:00:00.000Z`), lte: new Date(`${fy.endDate}T23:59:59.999Z`) } }
          : {}),
      ...(search
        ? {
            OR: [
              { description: { contains: search, mode: "insensitive" as const } },
              { voucherNo: { contains: search, mode: "insensitive" as const } },
              { partyName: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [data, total, allSummary] = await Promise.all([
      db.ledgerTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
        include: {
          college: { select: { name: true, code: true } },
          accountBook: { select: { id: true, name: true, bookType: true, isTrustHq: true } },
          category: { select: { id: true, name: true } },
        },
      }),
      db.ledgerTransaction.count({ where }),
      db.ledgerTransaction.findMany({
        where: baseWhere,
        select: { direction: true, amount: true, referenceType: true },
      }),
    ]);

    const summary = allSummary.reduce(
      (acc, t) => {
        const amt = Number(t.amount);
        if (t.direction === LedgerDirection.INCOME && t.referenceType !== "CONTRA_IN" && t.referenceType !== "CASH_ISSUE_RETURN") acc.income += amt;
        else if (t.direction === LedgerDirection.EXPENSE) acc.expense += amt;
        else if (t.direction === LedgerDirection.PAYOUT && t.referenceType !== "CONTRA_OUT" && t.referenceType !== "COLLEGE_CASH_ISSUE" && t.referenceType !== "PETTY_CASH_FLOAT") acc.payout += amt;
        return acc;
      },
      { income: 0, expense: 0, payout: 0 }
    );

    return NextResponse.json(
      {
        data: data.map((t) => ({ ...t, amount: String(t.amount) })),
        summary: {
          ...summary,
          netSurplus: Math.round((summary.income - summary.expense - summary.payout) * 100) / 100,
        },
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const ct = req.headers.get("content-type") || "";
    let accountBookId = "";
    let categoryId: string | null = null;
    let direction: LedgerDirection = LedgerDirection.EXPENSE;
    let amount = 0;
    let description = "";
    let partyName = "";
    let txnDate = getIstDateKey();
    let file: File | null = null;

    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      accountBookId = String(fd.get("accountBookId") ?? "").trim();
      categoryId = String(fd.get("categoryId") ?? "").trim() || null;
      const dirRaw = String(fd.get("direction") ?? "EXPENSE").toUpperCase();
      direction = dirRaw === "INCOME" ? LedgerDirection.INCOME : dirRaw === "PAYOUT" ? LedgerDirection.PAYOUT : LedgerDirection.EXPENSE;
      amount = Number(fd.get("amount") ?? 0);
      description = String(fd.get("description") ?? "").trim();
      partyName = String(fd.get("partyName") ?? "").trim();
      txnDate = String(fd.get("txnDate") ?? getIstDateKey()).trim();
      const maybeFile = fd.get("bill");
      if (maybeFile instanceof File && maybeFile.size > 0) file = maybeFile;
    } else {
      const body = await req.json();
      accountBookId = String(body.accountBookId ?? "").trim();
      categoryId = body.categoryId ? String(body.categoryId).trim() : null;
      const dirRaw = String(body.direction ?? "EXPENSE").toUpperCase();
      direction = dirRaw === "INCOME" ? LedgerDirection.INCOME : dirRaw === "PAYOUT" ? LedgerDirection.PAYOUT : LedgerDirection.EXPENSE;
      amount = Number(body.amount ?? 0);
      description = String(body.description ?? "").trim();
      partyName = String(body.partyName ?? "").trim();
      txnDate = String(body.txnDate ?? getIstDateKey()).trim();
    }

    if (!accountBookId || !description || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Account Book, Description, and a positive Amount are required." }, { status: 400 });
    }

    const book = await db.accountBook.findUnique({ where: { id: accountBookId } });
    if (!book) {
      return NextResponse.json({ error: "Selected Cash / Bank Account not found." }, { status: 404 });
    }

    let billStorageKey: string | null = null;
    let billStorageDriver: string | null = null;
    let billMimeType: string | null = null;
    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const valid = validateUploadedFile(buffer, file.type);
      if (!valid.valid) return NextResponse.json({ error: valid.error || "Invalid bill file." }, { status: 400 });
      const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const key = `accounts-bills/${book.collegeId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const stored = await putPrivateObject(key, buffer, file.type);
      billStorageKey = stored.storageKey;
      billStorageDriver = stored.driver;
      billMimeType = file.type;
    }

    const prefix = direction === "INCOME" ? "RCT" : direction === "PAYOUT" ? "PYT" : "EXP";
    const voucherNo = generateVoucherNo(prefix);
    const dbDate = new Date(`${txnDate.slice(0, 10)}T00:00:00.000Z`);

    const created = await db.$transaction(async (tx) => {
      const txn = await tx.ledgerTransaction.create({
        data: {
          collegeId: book.collegeId,
          accountBookId: book.id,
          categoryId,
          direction,
          amount,
          voucherNo,
          voucherType: direction,
          partyName: partyName || null,
          referenceType: "MANUAL",
          description,
          txnDate: dbDate,
          billStorageKey,
          billStorageDriver,
          billMimeType,
          isLocked: true,
          createdById: ctx.userId,
        },
        include: {
          accountBook: { select: { name: true, bookType: true } },
          category: { select: { name: true } },
        },
      });

      const bookCoa = await tx.chartOfAccount.findFirst({
        where: { accountBookId: book.id },
        select: { id: true },
      });
      const bookAcct = bookCoa
        ? { accountId: bookCoa.id }
        : { accountCode: book.bookType === "BANK" ? "1010" : "1001" };

      await postJournalVoucherInTx(tx, {
        collegeId: book.collegeId,
        voucherTypeCode: direction === "INCOME" ? "RECEIPT" : "PAYMENT",
        voucherDate: dbDate,
        narration: `${description}${partyName ? ` (${partyName})` : ""}`,
        referenceType: "LEDGER_TXN",
        referenceId: txn.id,
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines:
          direction === "INCOME"
            ? [
                { ...bookAcct, debit: amount, credit: 0, lineNote: book.name },
                { accountCode: "3002", debit: 0, credit: amount, lineNote: description },
              ]
            : [
                { accountCode: "4005", debit: amount, credit: 0, lineNote: description },
                { ...bookAcct, debit: 0, credit: amount, lineNote: book.name },
              ],
      });

      return txn;
    });

    await writeAuditLog({
      ctx,
      collegeId: book.collegeId,
      module: "ACCOUNTS",
      action: `RECORD_${direction}`,
      entityType: "LedgerTransaction",
      entityId: created.id,
      newValue: { voucherNo, amount, description, book: book.name, partyName },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: `Voucher ${voucherNo} posted!` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
