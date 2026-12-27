import { NextRequest, NextResponse } from "next/server";
import {
  CashIssueStatus,
  CashIssueType,
  DayBookClosingStatus,
  LedgerDirection,
  PettyCashMode,
  PettyCashTxnType,
  VoucherType,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  generateSequentialPettyVoucherNo,
  postBalancedJournal,
} from "@/lib/finance-helpers";
import {
  ensureCollegeAccountsBaseline,
  generateSequentialCashIssueNo,
} from "@/lib/accounts-bootstrap";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const createIssueSchema = z.object({
  issueDate: z.string().optional(),
  targetCollegeId: z.string().min(1, "Select Target College"),
  sourceAccountId: z.string().min(1, "Select Source Cash/Bank Account"),
  issueType: z.nativeEnum(CashIssueType).default(CashIssueType.PETTY_CASH_FLOAT),
  issuedToUserId: z.string().optional().nullable().or(z.literal("")),
  issuedToName: z.string().trim().min(2, "Recipient name is required").max(120),
  amount: z.coerce.number().positive("Amount must be greater than zero").max(50000000),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]).default("CASH"),
  referenceNo: z.string().trim().max(80).optional().or(z.literal("")),
  purpose: z.string().trim().min(2, "Purpose / remarks required").max(300),
  remarks: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    await ensureCollegeAccountsBaseline();

    const colFilter =
      !isSuperAdmin && ctx.role !== "ACCOUNTANT" && ctx.collegeId
        ? { id: ctx.collegeId }
        : collegeId && collegeId !== "ALL" && collegeId !== "HQ"
          ? { id: collegeId }
          : { isActive: true };

    const [colleges, wallets, pettyTxns, issues] = await Promise.all([
      db.college.findMany({
        where: colFilter,
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
      db.pettyCashWallet.findMany({ where: { isActive: true } }),
      db.pettyCashTransaction.findMany({
        where: {
          txnType: PettyCashTxnType.EXPENSE,
          status: DayBookClosingStatus.VERIFIED,
        },
        select: { collegeId: true, amount: true },
      }),
      db.collegeCashIssue.findMany({
        where:
          collegeId && collegeId !== "ALL" && collegeId !== "HQ"
            ? { targetCollegeId: collegeId }
            : !isSuperAdmin && ctx.role !== "ACCOUNTANT" && ctx.collegeId
              ? { targetCollegeId: ctx.collegeId }
              : {},
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
        take: 250,
        include: {
          targetCollege: { select: { id: true, name: true, code: true } },
          sourceAccount: {
            select: {
              id: true,
              name: true,
              bookType: true,
              isTrustHq: true,
              college: { select: { name: true, code: true } },
            },
          },
        },
      }),
    ]);

    const r2 = (n: number) => Math.round(n * 100) / 100;
    const collegeSummary = colleges.map((c) => {
      const colIssues = issues.filter(
        (i) => i.targetCollegeId === c.id && i.status !== CashIssueStatus.CANCELLED
      );
      const totalIssued = colIssues.reduce((s, i) => s + Number(i.amount), 0);
      const returnedCash = colIssues.reduce((s, i) => s + Number(i.returnedCashAmount), 0);
      const verifiedSpent = pettyTxns
        .filter((p) => p.collegeId === c.id)
        .reduce((s, p) => s + Number(p.amount), 0);
      const wallet = wallets.find((w) => w.collegeId === c.id);
      return {
        collegeId: c.id,
        collegeName: c.name,
        collegeCode: c.code,
        totalIssued: r2(totalIssued),
        verifiedSpent: r2(verifiedSpent),
        cashReturned: r2(returnedCash),
        currentCashInHand: r2(wallet ? Number(wallet.currentBalance) : Math.max(0, totalIssued - verifiedSpent - returnedCash)),
        issueCount: colIssues.length,
      };
    });

    return NextResponse.json(
      {
        collegeSummary,
        issues: issues.map((i) => ({
          ...i,
          issueDate: i.issueDate.toISOString().slice(0, 10),
          amount: Number(i.amount),
          settledAmount: Number(i.settledAmount),
          returnedCashAmount: Number(i.returnedCashAmount),
          sourceLabel: i.sourceAccount.isTrustHq
            ? `${i.sourceAccount.name} (HQ)`
            : `${i.sourceAccount.name} (${i.sourceAccount.college.code})`,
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
    const ctx = await requirePermission("accounts:write");
    const parsed = createIssueSchema.parse(await req.json());
    const dateKey = parsed.issueDate?.slice(0, 10) || getIstDateKey();
    const dbDate = new Date(`${dateKey}T00:00:00.000Z`);

    const [targetCollege, sourceAccount] = await Promise.all([
      db.college.findUnique({
        where: { id: parsed.targetCollegeId },
        select: { id: true, name: true, code: true },
      }),
      db.accountBook.findUnique({
        where: { id: parsed.sourceAccountId },
        select: { id: true, name: true, bookType: true, collegeId: true, isTrustHq: true },
      }),
    ]);
    if (!targetCollege) {
      return NextResponse.json({ error: "Target college not found." }, { status: 404 });
    }
    if (!sourceAccount) {
      return NextResponse.json({ error: "Source account not found." }, { status: 404 });
    }

    const created = await db.$transaction(async (tx) => {
      const issueVoucherNo = await generateSequentialCashIssueNo(tx);

      const ledger = await tx.ledgerTransaction.create({
        data: {
          collegeId: sourceAccount.collegeId,
          accountBookId: sourceAccount.id,
          direction: LedgerDirection.PAYOUT,
          amount: parsed.amount,
          voucherNo: issueVoucherNo,
          voucherType: "CASH_ISSUE",
          partyName: `${parsed.issuedToName} (${targetCollege.code})`,
          referenceType: "COLLEGE_CASH_ISSUE",
          referenceId: issueVoucherNo,
          description: `[Cash Issue] ${targetCollege.name} — ${parsed.purpose}${parsed.referenceNo ? ` (Ref: ${parsed.referenceNo})` : ""}`,
          txnDate: dbDate,
          isLocked: true,
          createdById: ctx.userId,
        },
      });

      let pettyCashTxnId: string | null = null;
      if (parsed.issueType === CashIssueType.PETTY_CASH_FLOAT) {
        let wallet = await tx.pettyCashWallet.findFirst({
          where: { collegeId: targetCollege.id, isActive: true },
        });
        if (!wallet) {
          wallet = await tx.pettyCashWallet.create({
            data: {
              collegeId: targetCollege.id,
              name: `${targetCollege.name} — Petty Cash`,
              openingFloat: parsed.amount,
              currentBalance: 0,
              billMandatoryAbove: 500,
              isActive: true,
            },
          });
        }
        const pettyVoucherNo = await generateSequentialPettyVoucherNo(tx);
        const pTxn = await tx.pettyCashTransaction.create({
          data: {
            voucherNo: pettyVoucherNo,
            walletId: wallet.id,
            collegeId: targetCollege.id,
            txnDate: dbDate,
            txnType: PettyCashTxnType.FLOAT_TOPUP,
            category: "Float / Imprest Top-Up",
            partyName: `Issued from ${sourceAccount.name} (${issueVoucherNo})`,
            amount: parsed.amount,
            mode: PettyCashMode.PETTY_CASH,
            sourceBookId: sourceAccount.id,
            remarks: parsed.purpose,
            status: DayBookClosingStatus.VERIFIED,
            createdById: ctx.userId,
            verifiedById: ctx.userId,
            verifiedAt: new Date(),
            ledgerTxnId: ledger.id,
          },
        });
        pettyCashTxnId = pTxn.id;
        await tx.pettyCashWallet.update({
          where: { id: wallet.id },
          data: {
            currentBalance: { increment: parsed.amount },
            openingFloat: Number(wallet.openingFloat) === 0 ? parsed.amount : undefined,
          },
        });
      }

      const jv = await postBalancedJournal(tx, {
        collegeId: targetCollege.id,
        voucherType: VoucherType.FLOAT_ISSUE,
        voucherDate: dbDate,
        narration: `Cash Issued (${issueVoucherNo}) to ${targetCollege.name} — ${parsed.issuedToName}: ${parsed.purpose}`,
        referenceType: "CollegeCashIssue",
        referenceId: issueVoucherNo,
        createdById: ctx.userId,
        verifiedById: ctx.userId,
        lines: [
          {
            accountCode: parsed.issueType === CashIssueType.PETTY_CASH_FLOAT ? "1002" : "1020",
            debit: parsed.amount,
            credit: 0,
            note: `${targetCollege.code} · ${parsed.issuedToName}`,
          },
          {
            accountCode: sourceAccount.bookType === "CASH" ? "1001" : "1010",
            debit: 0,
            credit: parsed.amount,
            note: sourceAccount.name,
          },
        ],
      });

      return tx.collegeCashIssue.create({
        data: {
          issueVoucherNo,
          issueDate: dbDate,
          sourceCollegeId: sourceAccount.isTrustHq ? null : sourceAccount.collegeId,
          sourceAccountId: sourceAccount.id,
          targetCollegeId: targetCollege.id,
          issueType: parsed.issueType,
          issuedToUserId: parsed.issuedToUserId || null,
          issuedToName: parsed.issuedToName,
          amount: parsed.amount,
          paymentMode: parsed.paymentMode,
          referenceNo: parsed.referenceNo || null,
          purpose: parsed.purpose,
          status: CashIssueStatus.ISSUED,
          remarks: parsed.remarks || null,
          ledgerTxnId: ledger.id,
          pettyCashTxnId,
          journalVoucherId: jv.id,
          issuedById: ctx.userId,
          issuedByName: ctx.fullName || ctx.email,
        },
        include: { targetCollege: { select: { name: true, code: true } } },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: targetCollege.id,
      module: "ACCOUNTS",
      action: "ISSUE_COLLEGE_CASH",
      entityType: "CollegeCashIssue",
      entityId: created.id,
      newValue: {
        issueVoucherNo: created.issueVoucherNo,
        targetCollege: targetCollege.name,
        sourceAccount: sourceAccount.name,
        amount: parsed.amount,
        issueType: parsed.issueType,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        success: true,
        data: { ...created, amount: Number(created.amount) },
        message: `Cash issued (${created.issueVoucherNo}) — ₹${parsed.amount.toLocaleString("en-IN")} to ${targetCollege.name}!`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
