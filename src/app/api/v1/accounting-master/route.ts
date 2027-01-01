import { NextRequest, NextResponse } from "next/server";
import { AccountGroup } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";

export const dynamic = "force-dynamic";

const READ_ROLES = new Set(["SUPER_ADMIN", "ORG_ADMIN", "ACCOUNTANT"]);
const WRITE_ROLES = new Set(["SUPER_ADMIN", "ORG_ADMIN"]);

function assertMasterReadAccess(role: string) {
  if (!READ_ROLES.has(String(role).toUpperCase())) {
    return NextResponse.json(
      { error: "Forbidden: Accounting Master access is restricted to Super Admin, Org Admin, and Accountant." },
      { status: 403 }
    );
  }
  return null;
}

function assertMasterWriteAccess(role: string) {
  if (!WRITE_ROLES.has(String(role).toUpperCase())) {
    return NextResponse.json(
      { error: "Forbidden: Mutating Accounting Master (COA, Voucher Types, Period Locks, Settings) is restricted to Super Admin and Org Admin." },
      { status: 403 }
    );
  }
  return null;
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("UPSERT_ACCOUNT"),
    id: z.string().optional(),
    code: z.string().trim().min(2).max(24),
    name: z.string().trim().min(2).max(120),
    group: z.nativeEnum(AccountGroup),
    accountType: z.enum(["GROUP", "LEDGER"]).default("LEDGER"),
    parentAccountId: z.string().trim().optional().nullable(),
    collegeId: z.string().trim().optional().nullable(),
    openingBalance: z.coerce.number().min(0).default(0),
    openingDrCr: z.enum(["DR", "CR"]).default("DR"),
    allowManualPosting: z.boolean().default(true),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("UPDATE_VOUCHER_TYPE"),
    id: z.string().trim().min(1),
    name: z.string().trim().min(2).max(100),
    prefix: z.string().trim().min(2).max(10),
    requiresApproval: z.boolean(),
    isActive: z.boolean(),
  }),
  z.object({
    action: z.literal("TOGGLE_PERIOD_LOCK"),
    financialYearId: z.string().trim().min(1),
    collegeId: z.string().trim().optional().nullable(),
    periodMonth: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format"),
    isLocked: z.boolean(),
    remarks: z.string().trim().max(300).optional().nullable(),
  }),
  z.object({
    action: z.literal("UPSERT_COST_CENTRE"),
    id: z.string().optional(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(120),
    collegeId: z.string().trim().optional().nullable(),
    campusId: z.string().trim().optional().nullable(),
    centreType: z.enum(["ORGANIZATION", "COLLEGE", "CAMPUS", "DEPARTMENT"]).default("COLLEGE"),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("UPSERT_PAYMENT_MODE"),
    id: z.string().optional(),
    code: z.string().trim().min(2).max(24),
    name: z.string().trim().min(2).max(80),
    defaultAccountBookId: z.string().trim().optional().nullable(),
    requiresReference: z.boolean().default(false),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("UPDATE_SETTINGS"),
    openingBalanceAsOf: z.string().trim().optional().nullable(),
    enforceMakerChecker: z.boolean(),
    requireCostCentre: z.boolean(),
    defaultReceivableCode: z.string().trim().min(2).max(24),
    defaultAdvanceCode: z.string().trim().min(2).max(24),
    defaultFeeIncomeCode: z.string().trim().min(2).max(24),
    defaultDiscountCode: z.string().trim().min(2).max(24),
    defaultInterEntityCode: z.string().trim().min(2).max(24),
    defaultOpeningEquity: z.string().trim().min(2).max(24),
  }),
]);

export async function GET() {
  try {
    const ctx = await requireAuth();
    const denied = assertMasterReadAccess(ctx.role);
    if (denied) return denied;

    await ensureAccountingMaster2026Schema();

    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const orgFilter = !isSuperAdmin && ctx.organizationId ? { organizationId: ctx.organizationId } : {};

    const [
      accounts,
      accountBooks,
      financialYears,
      periodLocks,
      voucherTypes,
      voucherSequences,
      costCentres,
      paymentModes,
      settings,
    ] = await Promise.all([
      db.chartOfAccount.findMany({
        where: orgFilter,
        orderBy: [{ code: "asc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          parentAccount: { select: { id: true, code: true, name: true } },
        },
      }),
      db.accountBook.findMany({
        where: { isActive: true },
        orderBy: [{ isTrustHq: "desc" }, { name: "asc" }],
        include: { college: { select: { id: true, name: true, code: true } } },
      }),
      db.accountingFinancialYear.findMany({
        where: orgFilter,
        orderBy: [{ code: "desc" }],
      }),
      db.accountingPeriodLock.findMany({
        where: orgFilter,
        orderBy: [{ periodMonth: "desc" }],
      }),
      db.voucherTypeMaster.findMany({
        where: orgFilter,
        orderBy: [{ code: "asc" }],
      }),
      db.voucherSequence.findMany({
        where: orgFilter,
        orderBy: [{ voucherTypeCode: "asc" }],
      }),
      db.costCentre.findMany({
        where: orgFilter,
        orderBy: [{ centreType: "asc" }, { code: "asc" }],
      }),
      db.paymentModeMaster.findMany({
        where: orgFilter,
        orderBy: [{ code: "asc" }],
      }),
      db.accountingSetting.findMany({
        where: orgFilter,
      }),
    ]);

    return NextResponse.json(
      {
        accounts: accounts.map((a) => ({ ...a, openingBalance: String(a.openingBalance) })),
        accountBooks: accountBooks.map((b) => ({ ...b, openingBalance: String(b.openingBalance) })),
        financialYears,
        periodLocks,
        voucherTypes,
        voucherSequences,
        costCentres,
        paymentModes,
        settings: settings[0] ?? null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/v1/accounting-master] Error:", err);
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const denied = assertMasterWriteAccess(ctx.role);
    if (denied) return denied;

    await ensureAccountingMaster2026Schema();
    const body = await req.json();
    const parsed = actionSchema.parse(body);
    const ipAddress = await getRequestIp();

    const orgId =
      ctx.organizationId ??
      (
        await db.organization.findFirst({
          where: { OR: [{ code: "ORG-AMKA" }, { isPrimary: true }] },
          select: { id: true },
        })
      )?.id ??
      null;

    if (parsed.action === "UPSERT_ACCOUNT") {
      const cleanCode = parsed.code.toUpperCase();
      if (parsed.id) {
        const existing = await db.chartOfAccount.findUnique({ where: { id: parsed.id } });
        if (!existing) return NextResponse.json({ error: "Account not found" }, { status: 404 });
        if (existing.isSystem && existing.code !== cleanCode) {
          return NextResponse.json({ error: "System account code cannot be renamed." }, { status: 400 });
        }
        const updated = await db.chartOfAccount.update({
          where: { id: parsed.id },
          data: {
            name: parsed.name,
            group: existing.isSystem ? existing.group : parsed.group,
            parentAccountId: parsed.parentAccountId || null,
            collegeId: parsed.collegeId || null,
            openingBalance: parsed.openingBalance,
            openingDrCr: parsed.openingDrCr,
            allowManualPosting: parsed.allowManualPosting,
            isActive: existing.isSystem ? true : parsed.isActive,
          },
        });
        await writeAuditLog({
          ctx,
          collegeId: updated.collegeId,
          module: "ACCOUNTING_MASTER",
          action: "UPDATE_COA_ACCOUNT",
          entityType: "ChartOfAccount",
          entityId: updated.id,
          newValue: { code: updated.code, name: updated.name },
          ipAddress,
        });
        return NextResponse.json({ data: updated });
      }

      const created = await db.chartOfAccount.create({
        data: {
          organizationId: orgId,
          code: cleanCode,
          name: parsed.name,
          group: parsed.group,
          accountType: parsed.accountType,
          parentAccountId: parsed.parentAccountId || null,
          collegeId: parsed.collegeId || null,
          openingBalance: parsed.openingBalance,
          openingDrCr: parsed.openingDrCr,
          allowManualPosting: parsed.accountType === "GROUP" ? false : parsed.allowManualPosting,
          isSystem: false,
          isActive: parsed.isActive,
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: created.collegeId,
        module: "ACCOUNTING_MASTER",
        action: "CREATE_COA_ACCOUNT",
        entityType: "ChartOfAccount",
        entityId: created.id,
        newValue: { code: created.code, name: created.name, group: created.group },
        ipAddress,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (parsed.action === "UPDATE_VOUCHER_TYPE") {
      const updated = await db.voucherTypeMaster.update({
        where: { id: parsed.id },
        data: {
          name: parsed.name,
          prefix: parsed.prefix.toUpperCase(),
          requiresApproval: parsed.requiresApproval,
          isActive: parsed.isActive,
        },
      });
      await writeAuditLog({
        ctx,
        module: "ACCOUNTING_MASTER",
        action: "UPDATE_VOUCHER_TYPE",
        entityType: "VoucherTypeMaster",
        entityId: updated.id,
        newValue: { code: updated.code, prefix: updated.prefix, requiresApproval: updated.requiresApproval },
        ipAddress,
      });
      return NextResponse.json({ data: updated });
    }

    if (parsed.action === "TOGGLE_PERIOD_LOCK") {
      const colId = parsed.collegeId || null;
      const existing = await db.accountingPeriodLock.findFirst({
        where: {
          organizationId: orgId,
          collegeId: colId,
          periodMonth: parsed.periodMonth,
        },
      });
      const row = existing
        ? await db.accountingPeriodLock.update({
            where: { id: existing.id },
            data: {
              isLocked: parsed.isLocked,
              lockedBy: parsed.isLocked ? ctx.userId : null,
              lockedAt: parsed.isLocked ? new Date() : null,
              remarks: parsed.remarks || null,
            },
          })
        : await db.accountingPeriodLock.create({
            data: {
              organizationId: orgId,
              collegeId: colId,
              financialYearId: parsed.financialYearId,
              periodMonth: parsed.periodMonth,
              isLocked: parsed.isLocked,
              lockedBy: parsed.isLocked ? ctx.userId : null,
              lockedAt: parsed.isLocked ? new Date() : null,
              remarks: parsed.remarks || null,
            },
          });
      await writeAuditLog({
        ctx,
        collegeId: colId,
        module: "ACCOUNTING_MASTER",
        action: parsed.isLocked ? "LOCK_ACCOUNTING_PERIOD" : "UNLOCK_ACCOUNTING_PERIOD",
        entityType: "AccountingPeriodLock",
        entityId: row.id,
        newValue: { periodMonth: row.periodMonth, isLocked: row.isLocked },
        ipAddress,
      });
      return NextResponse.json({ data: row });
    }

    if (parsed.action === "UPSERT_COST_CENTRE") {
      const cleanCode = parsed.code.toUpperCase();
      const row = parsed.id
        ? await db.costCentre.update({
            where: { id: parsed.id },
            data: {
              name: parsed.name,
              collegeId: parsed.collegeId || null,
              campusId: parsed.campusId || null,
              centreType: parsed.centreType,
              isActive: parsed.isActive,
            },
          })
        : await db.costCentre.create({
            data: {
              organizationId: orgId,
              code: cleanCode,
              name: parsed.name,
              collegeId: parsed.collegeId || null,
              campusId: parsed.campusId || null,
              centreType: parsed.centreType,
              isActive: parsed.isActive,
            },
          });
      await writeAuditLog({
        ctx,
        collegeId: row.collegeId,
        module: "ACCOUNTING_MASTER",
        action: parsed.id ? "UPDATE_COST_CENTRE" : "CREATE_COST_CENTRE",
        entityType: "CostCentre",
        entityId: row.id,
        newValue: { code: row.code, name: row.name, centreType: row.centreType },
        ipAddress,
      });
      return NextResponse.json({ data: row });
    }

    if (parsed.action === "UPSERT_PAYMENT_MODE") {
      const cleanCode = parsed.code.toUpperCase();
      const row = parsed.id
        ? await db.paymentModeMaster.update({
            where: { id: parsed.id },
            data: {
              name: parsed.name,
              defaultAccountBookId: parsed.defaultAccountBookId || null,
              requiresReference: parsed.requiresReference,
              isActive: parsed.isActive,
            },
          })
        : await db.paymentModeMaster.create({
            data: {
              organizationId: orgId,
              code: cleanCode,
              name: parsed.name,
              defaultAccountBookId: parsed.defaultAccountBookId || null,
              requiresReference: parsed.requiresReference,
              isActive: parsed.isActive,
            },
          });
      await writeAuditLog({
        ctx,
        module: "ACCOUNTING_MASTER",
        action: parsed.id ? "UPDATE_PAYMENT_MODE" : "CREATE_PAYMENT_MODE",
        entityType: "PaymentModeMaster",
        entityId: row.id,
        newValue: { code: row.code, name: row.name },
        ipAddress,
      });
      return NextResponse.json({ data: row });
    }

    if (!orgId) {
      return NextResponse.json({ error: "Primary organization not found" }, { status: 400 });
    }
    const settingsRow = await db.accountingSetting.upsert({
      where: { organizationId: orgId },
      update: {
        openingBalanceAsOf: parsed.openingBalanceAsOf
          ? new Date(`${parsed.openingBalanceAsOf}T00:00:00.000Z`)
          : null,
        enforceMakerChecker: parsed.enforceMakerChecker,
        requireCostCentre: parsed.requireCostCentre,
        defaultReceivableCode: parsed.defaultReceivableCode,
        defaultAdvanceCode: parsed.defaultAdvanceCode,
        defaultFeeIncomeCode: parsed.defaultFeeIncomeCode,
        defaultDiscountCode: parsed.defaultDiscountCode,
        defaultInterEntityCode: parsed.defaultInterEntityCode,
        defaultOpeningEquity: parsed.defaultOpeningEquity,
        updatedBy: ctx.userId,
      },
      create: {
        organizationId: orgId,
        openingBalanceAsOf: parsed.openingBalanceAsOf
          ? new Date(`${parsed.openingBalanceAsOf}T00:00:00.000Z`)
          : null,
        enforceMakerChecker: parsed.enforceMakerChecker,
        requireCostCentre: parsed.requireCostCentre,
        defaultReceivableCode: parsed.defaultReceivableCode,
        defaultAdvanceCode: parsed.defaultAdvanceCode,
        defaultFeeIncomeCode: parsed.defaultFeeIncomeCode,
        defaultDiscountCode: parsed.defaultDiscountCode,
        defaultInterEntityCode: parsed.defaultInterEntityCode,
        defaultOpeningEquity: parsed.defaultOpeningEquity,
        updatedBy: ctx.userId,
      },
    });
    await writeAuditLog({
      ctx,
      module: "ACCOUNTING_MASTER",
      action: "UPDATE_ACCOUNTING_SETTINGS",
      entityType: "AccountingSetting",
      entityId: settingsRow.id,
      newValue: {
        enforceMakerChecker: settingsRow.enforceMakerChecker,
        requireCostCentre: settingsRow.requireCostCentre,
      },
      ipAddress,
    });
    return NextResponse.json({ data: settingsRow });
  } catch (err) {
    console.error("[GET /api/v1/accounting-master] Error:", err);
    return handleApiError(err);
  }
}
