import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { ledgerTxnSchema } from "@/lib/validators/phase3";
import { LedgerDirection } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const bookId = searchParams.get("bookId");
    const direction = searchParams.get("direction") as LedgerDirection | null;
    const dateFilter = searchParams.get("date");

    const baseWhere = buildCollegeWhere(ctx, searchParams.get("collegeId"));
    const where = {
      ...baseWhere,
      ...(bookId ? { accountBookId: bookId } : {}),
      ...(direction ? { direction } : {}),
      ...(dateFilter ? { txnDate: new Date(dateFilter) } : {}),
      ...(search
        ? { description: { contains: search, mode: "insensitive" as const } }
        : {}),
    };

    const [data, total, allSummary] = await Promise.all([
      db.ledgerTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
        include: {
          college: { select: { code: true } },
          accountBook: { select: { id: true, name: true, bookType: true } },
          category: { select: { id: true, name: true } },
        },
      }),
      db.ledgerTransaction.count({ where }),
      db.ledgerTransaction.findMany({
        where: baseWhere,
        select: { direction: true, amount: true },
      }),
    ]);

    const summary = allSummary.reduce(
      (acc, t) => {
        const amt = Number(t.amount);
        if (t.direction === LedgerDirection.INCOME) acc.income += amt;
        else if (t.direction === LedgerDirection.EXPENSE) acc.expense += amt;
        else acc.payout += amt;
        return acc;
      },
      { income: 0, expense: 0, payout: 0 }
    );

    return NextResponse.json({
      data,
      summary: {
        ...summary,
        netSurplus: Math.round((summary.income - summary.expense - summary.payout) * 100) / 100,
      },
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const body = await req.json();
    const parsed = ledgerTxnSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const book = await db.accountBook.findFirst({
      where: { id: parsed.accountBookId, collegeId },
    });
    if (!book) {
      return NextResponse.json(
        { error: "Account book does not belong to this college." },
        { status: 400 }
      );
    }

    const created = await db.ledgerTransaction.create({
      data: {
        collegeId,
        accountBookId: book.id,
        categoryId: parsed.categoryId || null,
        direction: parsed.direction,
        amount: parsed.amount,
        referenceType: "MANUAL",
        description: parsed.description,
        txnDate: new Date(parsed.txnDate),
        createdById: ctx.userId,
      },
      include: {
        accountBook: { select: { name: true, bookType: true } },
        category: { select: { name: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "ACCOUNTS",
      action: `RECORD_${parsed.direction}`,
      entityType: "LedgerTransaction",
      entityId: created.id,
      newValue: { amount: parsed.amount, description: parsed.description, book: book.name },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
