import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { accountBookSchema, computeBookBalance } from "@/lib/validators/phase3";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const books = await db.accountBook.findMany({
      where,
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      include: {
        college: { select: { id: true, code: true, name: true } },
        transactions: { select: { direction: true, amount: true } },
      },
    });

    const data = books.map((b) => ({
      id: b.id,
      collegeId: b.collegeId,
      name: b.name,
      bookType: b.bookType,
      bankName: b.bankName,
      ifscCode: b.ifscCode,
      branch: b.branch,
      accountHolderName: b.accountHolderName,
      isTrustHq: b.isTrustHq,
      accountNoMask: b.accountNoMask,
      openingBalance: Number(b.openingBalance),
      isDefault: b.isDefault,
      currentBalance: computeBookBalance(
        Number(b.openingBalance),
        b.transactions.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
      ),
      txnCount: b.transactions.length,
      college: b.college,
      scopeLabel: b.isTrustHq
        ? "AMKA EduLink HQ (Trust)"
        : `${b.college.name} (${b.college.code})`,
    }));

    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const body = await req.json();
    const parsed = accountBookSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const created = await db.accountBook.create({
      data: {
        collegeId,
        name: parsed.name,
        bookType: parsed.bookType,
        bankName: parsed.bankName || null,
        ifscCode: typeof body.ifscCode === "string" && body.ifscCode.trim() ? body.ifscCode.trim().toUpperCase() : null,
        branch: typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : null,
        accountHolderName: typeof body.accountHolderName === "string" && body.accountHolderName.trim() ? body.accountHolderName.trim() : null,
        isTrustHq: Boolean(body.isTrustHq),
        accountNoMask: parsed.accountNoMask || null,
        openingBalance: parsed.openingBalance,
        isDefault: parsed.isDefault ?? false,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "ACCOUNTS",
      action: "CREATE_ACCOUNT_BOOK",
      entityType: "AccountBook",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
