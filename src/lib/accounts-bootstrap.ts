import { AccountBookType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type TxClient = Prisma.TransactionClient | typeof db;

/**
 * Ensures a single college has its Main Cash Book AND Petty Cash Wallet.
 * Called automatically when a college is created in POST /api/colleges
 * and during Accounts Dashboard bootstrap.
 */
export async function ensureSingleCollegeAccounts(
  collegeId: string,
  collegeName: string,
  tx: TxClient = db
) {
  const existingCash = await tx.accountBook.findFirst({
    where: {
      collegeId,
      bookType: AccountBookType.CASH,
      isTrustHq: false,
      isActive: true,
    },
    select: { id: true },
  });
  if (!existingCash) {
    await tx.accountBook
      .create({
        data: {
          collegeId,
          name: "Main Cash Book",
          bookType: AccountBookType.CASH,
          isTrustHq: false,
          openingBalance: 0,
          isDefault: true,
          isDefaultFeeAccount: true,
          isActive: true,
        },
      })
      .catch(() => null);
  }

  const existingWallet = await tx.pettyCashWallet.findFirst({
    where: { collegeId, isActive: true },
    select: { id: true },
  });
  if (!existingWallet) {
    await tx.pettyCashWallet.create({
      data: {
        collegeId,
        name: `${collegeName} — Petty Cash`,
        openingFloat: 0,
        currentBalance: 0,
        billMandatoryAbove: 500,
        isActive: true,
      },
    });
  }
}

/**
 * Ensures AMKA EduLink HQ / Central Trust AND every active Affiliated College
 * has a Main Cash Book and a linked Petty Cash Wallet.
 */
export async function ensureCollegeAccountsBaseline() {
  const colleges = await db.college.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  if (colleges.length === 0) return;

  const [existingBooks, existingWallets] = await Promise.all([
    db.accountBook.findMany({
      where: { isActive: true },
      select: { collegeId: true, bookType: true, isTrustHq: true },
    }),
    db.pettyCashWallet.findMany({
      where: { isActive: true },
      select: { collegeId: true },
    }),
  ]);

  const hasHqCash = existingBooks.some(
    (b) => b.isTrustHq && b.bookType === AccountBookType.CASH
  );
  if (!hasHqCash) {
    await db.accountBook
      .create({
        data: {
          collegeId: colleges[0].id,
          name: "HQ Main Cash Book (Trust)",
          bookType: AccountBookType.CASH,
          isTrustHq: true,
          openingBalance: 0,
          isDefault: false,
          isDefaultFeeAccount: false,
          isActive: true,
        },
      })
      .catch(() => null);
  }

  const hasHqWallet = existingWallets.some((w) => w.collegeId === null);
  if (!hasHqWallet) {
    await db.pettyCashWallet.create({
      data: {
        collegeId: null,
        name: "AMKA EduLink HQ — Office Petty Cash",
        openingFloat: 0,
        currentBalance: 0,
        billMandatoryAbove: 500,
        isActive: true,
      },
    });
  }

  const cashColSet = new Set(
    existingBooks
      .filter((b) => !b.isTrustHq && b.bookType === AccountBookType.CASH)
      .map((b) => b.collegeId)
  );
  const walletColSet = new Set(
    existingWallets.filter((w) => w.collegeId !== null).map((w) => w.collegeId!)
  );

  for (const col of colleges) {
    if (!cashColSet.has(col.id)) {
      await db.accountBook
        .create({
          data: {
            collegeId: col.id,
            name: "Main Cash Book",
            bookType: AccountBookType.CASH,
            isTrustHq: false,
            openingBalance: 0,
            isDefault: true,
            isDefaultFeeAccount: true,
            isActive: true,
          },
        })
        .catch(() => null);
    }
    if (!walletColSet.has(col.id)) {
      await db.pettyCashWallet.create({
        data: {
          collegeId: col.id,
          name: `${col.name} — Petty Cash`,
          openingFloat: 0,
          currentBalance: 0,
          billMandatoryAbove: 500,
          isActive: true,
        },
      });
    }
  }
}

export async function generateSequentialCashIssueNo(tx: TxClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CIS-${year}-`;
  const rows = await tx.collegeCashIssue.findMany({
    where: { issueVoucherNo: { startsWith: prefix } },
    select: { issueVoucherNo: true },
  });
  let maxSeq = 0;
  for (const r of rows) {
    const m = r.issueVoucherNo.match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}
