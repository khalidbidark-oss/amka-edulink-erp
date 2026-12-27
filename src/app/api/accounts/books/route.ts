import { NextRequest, NextResponse } from "next/server";
import { AccountBookType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { computeBookBalance } from "@/lib/validators/phase3";
import { isValidIfsc, maskAccountNumber } from "@/lib/accounts-2026";

export const dynamic = "force-dynamic";

const createBookSchema = z.object({
  collegeId: z.string().optional().nullable(),
  name: z.string().trim().min(2, "Account name is required").max(120),
  bookType: z.nativeEnum(AccountBookType).default(AccountBookType.BANK),
  bankName: z.string().trim().max(120).optional().or(z.literal("")),
  accountNumber: z.string().trim().max(40).optional().or(z.literal("")),
  accountNoMask: z.string().trim().max(30).optional().or(z.literal("")),
  ifscCode: z.string().trim().max(20).optional().or(z.literal("")),
  branch: z.string().trim().max(120).optional().or(z.literal("")),
  upiId: z.string().trim().max(80).optional().or(z.literal("")),
  accountHolderName: z.string().trim().max(120).optional().or(z.literal("")),
  isTrustHq: z.boolean().optional().default(false),
  openingBalance: z.coerce.number().min(0).max(1000000000).default(0),
  isDefault: z.boolean().optional().default(false),
  isDefaultFeeAccount: z.boolean().optional().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const requestedCollege = req.nextUrl.searchParams.get("collegeId");
    const where =
      requestedCollege === "HQ"
        ? { isTrustHq: true, isActive: true }
        : requestedCollege && requestedCollege !== "ALL"
          ? { ...buildCollegeWhere(ctx, requestedCollege), isActive: true }
          : { ...buildCollegeWhere(ctx, null), isActive: true };

    const books = await db.accountBook.findMany({
      where,
      orderBy: [{ isTrustHq: "desc" }, { isDefault: "desc" }, { name: "asc" }],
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
      accountNumber: b.accountNumber,
      ifscCode: b.ifscCode,
      branch: b.branch,
      upiId: b.upiId,
      accountHolderName: b.accountHolderName,
      isTrustHq: b.isTrustHq,
      accountNoMask: b.accountNoMask,
      openingBalance: Number(b.openingBalance),
      isDefault: b.isDefault,
      isDefaultFeeAccount: b.isDefaultFeeAccount,
      currentBalance: computeBookBalance(
        Number(b.openingBalance),
        b.transactions.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
      ),
      txnCount: b.transactions.length,
      college: b.college,
      scopeLabel: b.isTrustHq
        ? "AMKA EduLink HQ / Central Trust"
        : `${b.college.name} (${b.college.code})`,
    }));

    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    const body = await req.json();
    const parsed = createBookSchema.parse(body);
    if (!isValidIfsc(parsed.ifscCode)) {
      return NextResponse.json(
        { error: "Invalid IFSC code format (example: HDFC0001234)." },
        { status: 400 }
      );
    }

    let collegeId = "";
    if (parsed.isTrustHq) {
      const firstCollege = await db.college.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!firstCollege) {
        return NextResponse.json({ error: "Create at least one college first." }, { status: 400 });
      }
      collegeId = firstCollege.id;
    } else {
      collegeId = resolveWriteCollegeId(ctx, parsed.collegeId || undefined);
    }

    const mask = parsed.accountNoMask?.trim() || maskAccountNumber(parsed.accountNumber) || null;
    const isDefFee = Boolean(parsed.isDefaultFeeAccount || parsed.isDefault);

    const created = await db.$transaction(async (tx) => {
      if (isDefFee && !parsed.isTrustHq) {
        await tx.accountBook.updateMany({
          where: { collegeId, bookType: parsed.bookType, isTrustHq: false },
          data: { isDefaultFeeAccount: false, isDefault: false },
        });
      }
      return tx.accountBook.create({
        data: {
          collegeId,
          name: parsed.name,
          bookType: parsed.bookType,
          bankName: parsed.bankName || null,
          accountNumber: parsed.accountNumber || null,
          accountNoMask: mask,
          ifscCode: parsed.ifscCode ? parsed.ifscCode.toUpperCase() : null,
          branch: parsed.branch || null,
          upiId: parsed.upiId || null,
          accountHolderName: parsed.accountHolderName || null,
          isTrustHq: parsed.isTrustHq,
          openingBalance: parsed.openingBalance,
          isDefault: isDefFee,
          isDefaultFeeAccount: isDefFee,
          isActive: true,
        },
        include: { college: { select: { name: true, code: true } } },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "ACCOUNTS",
      action: "CREATE_ACCOUNT_BOOK",
      entityType: "AccountBook",
      entityId: created.id,
      newValue: {
        name: created.name,
        bookType: created.bookType,
        bankName: created.bankName,
        accountNoMask: created.accountNoMask,
        isTrustHq: created.isTrustHq,
        openingBalance: Number(created.openingBalance),
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: created, message: `Added "${created.name}" successfully!` },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
