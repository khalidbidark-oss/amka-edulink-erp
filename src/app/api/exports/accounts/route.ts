import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const txns = await db.ledgerTransaction.findMany({
      where,
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
      include: {
        college: { select: { code: true } },
        accountBook: { select: { name: true, bookType: true } },
        category: { select: { name: true } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Day Book & Accounts",
      [
        { header: "Date", key: "date", width: 14 },
        { header: "College", key: "college", width: 12 },
        { header: "Book", key: "book", width: 22 },
        { header: "Type", key: "direction", width: 12 },
        { header: "Category", key: "category", width: 18 },
        { header: "Description", key: "description", width: 38 },
        { header: "Amount (INR)", key: "amount", width: 15 },
      ],
      txns.map((t) => ({
        date: t.txnDate.toISOString().slice(0, 10),
        college: t.college.code,
        book: t.accountBook.name,
        direction: t.direction,
        category: t.category?.name ?? t.referenceType ?? "",
        description: t.description,
        amount: Number(t.amount),
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-accounts.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
