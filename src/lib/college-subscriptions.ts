import { AccountBookType, AccountGroup } from "@prisma/client";
import { db } from "@/lib/db";
import type { TxClient } from "@/lib/agent-commission-engine";
import { ALL_COLLEGE_MODULE_KEYS, sanitizeCollegeModuleKeys } from "@/lib/college-modules";

const SUBSCRIPTION_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "erp_subscription_plans" (
    "id" TEXT NOT NULL,
    "plan_name" TEXT NOT NULL,
    "billing_cycle" TEXT NOT NULL DEFAULT 'YEARLY',
    "price_inr" DECIMAL(12,2) NOT NULL,
    "max_students" INTEGER,
    "max_staff" INTEGER,
    "enabled_modules_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "erp_subscription_plans_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "erp_subscription_plans_plan_name_key" ON "erp_subscription_plans"("plan_name");`,
  `CREATE INDEX IF NOT EXISTS "erp_subscription_plans_is_active_idx" ON "erp_subscription_plans"("is_active");`,
  `CREATE TABLE IF NOT EXISTS "college_subscriptions" (
    "id" TEXT NOT NULL,
    "college_id" TEXT NOT NULL,
    "plan_id" TEXT,
    "is_rented_client" BOOLEAN NOT NULL DEFAULT true,
    "subscription_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "billing_cycle" TEXT NOT NULL DEFAULT 'YEARLY',
    "rent_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "start_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "expiry_date" DATE,
    "max_students" INTEGER,
    "max_staff" INTEGER,
    "enabled_modules_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "custom_brand_name" TEXT,
    "custom_logo_url" TEXT,
    "custom_header_subtitle" TEXT,
    "custom_address" TEXT,
    "custom_phone" TEXT,
    "custom_email" TEXT,
    "suspension_reason" TEXT,
    "notes" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "college_subscriptions_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "college_subscriptions_college_id_key" ON "college_subscriptions"("college_id");`,
  `CREATE INDEX IF NOT EXISTS "college_subscriptions_subscription_status_idx" ON "college_subscriptions"("subscription_status");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscriptions_college_id_fkey') THEN
      ALTER TABLE "college_subscriptions" ADD CONSTRAINT "college_subscriptions_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscriptions_plan_id_fkey') THEN
      ALTER TABLE "college_subscriptions" ADD CONSTRAINT "college_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "erp_subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS "college_subscription_invoices" (
    "id" TEXT NOT NULL,
    "invoice_no" TEXT NOT NULL,
    "college_id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "billing_period_label" TEXT NOT NULL,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE,
    "base_amount_inr" DECIMAL(12,2) NOT NULL,
    "gst_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_amount_inr" DECIMAL(12,2) NOT NULL,
    "paid_amount_inr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payment_status" TEXT NOT NULL DEFAULT 'UNPAID',
    "payment_mode" TEXT,
    "reference_utr" TEXT,
    "deposit_account_id" TEXT,
    "journal_voucher_id" TEXT,
    "paid_at" TIMESTAMP(3),
    "remarks" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "college_subscription_invoices_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "college_subscription_invoices_invoice_no_key" ON "college_subscription_invoices"("invoice_no");`,
  `CREATE INDEX IF NOT EXISTS "college_subscription_invoices_college_id_invoice_date_idx" ON "college_subscription_invoices"("college_id", "invoice_date");`,
  `CREATE INDEX IF NOT EXISTS "college_subscription_invoices_payment_status_idx" ON "college_subscription_invoices"("payment_status");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_college_id_fkey') THEN
      ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_subscription_id_fkey') THEN
      ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "college_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_deposit_account_id_fkey') THEN
      ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_deposit_account_id_fkey" FOREIGN KEY ("deposit_account_id") REFERENCES "AccountBook"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_subscription_invoices_journal_voucher_id_fkey') THEN
      ALTER TABLE "college_subscription_invoices" ADD CONSTRAINT "college_subscription_invoices_journal_voucher_id_fkey" FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
];

const globalSubKey = "__amkaCollegeSubscriptions2026Ready";
type GlobalWithSubs = typeof globalThis & { [globalSubKey]?: Promise<void> | null };

export async function ensureCollegeSubscriptions2026Schema(): Promise<void> {
  const g = globalThis as GlobalWithSubs;
  if (!g[globalSubKey]) {
    g[globalSubKey] = (async () => {
      try {
        const probe = await db.$queryRawUnsafe<Array<{ ok: boolean }>>(`
          SELECT (
            EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'erp_subscription_plans')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'college_subscriptions')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'college_subscription_invoices')
          ) AS ok
        `);
        if (probe[0]?.ok !== true) {
          for (const stmt of SUBSCRIPTION_STATEMENTS) {
            await db.$executeRawUnsafe(stmt);
          }
        }
      } catch {
        for (const stmt of SUBSCRIPTION_STATEMENTS) {
          await db.$executeRawUnsafe(stmt);
        }
      }

      // Seed 3 starter plans if empty
      const planCount = await db.erpSubscriptionPlan.count();
      if (planCount === 0) {
        await db.erpSubscriptionPlan.createMany({
          data: [
            {
              planName: "Basic",
              billingCycle: "YEARLY",
              priceInr: 36000,
              maxStudents: 500,
              maxStaff: 50,
              enabledModulesJson: [
                "courses_setup",
                "student_admission_form",
                "registrations_approvals",
                "students",
                "fee_structure",
                "fee_collection",
              ],
              description: "Essential admissions, student directory & fee collection",
              isActive: true,
            },
            {
              planName: "Standard",
              billingCycle: "YEARLY",
              priceInr: 60000,
              maxStudents: 1500,
              maxStaff: 150,
              enabledModulesJson: [
                "courses_setup",
                "student_admission_form",
                "registrations_approvals",
                "students",
                "student_promotion",
                "id_cards",
                "faculty_staff",
                "timetable",
                "attendance",
                "fee_structure",
                "fee_collection",
                "day_book",
                "reports_exports",
              ],
              description: "Complete campus academics, attendance, timetable, fees & day book",
              isActive: true,
            },
            {
              planName: "Full Campus",
              billingCycle: "YEARLY",
              priceInr: 96000,
              maxStudents: null,
              maxStaff: null,
              enabledModulesJson: ALL_COLLEGE_MODULE_KEYS,
              description: "All 21 campus, finance, library, LMS, hostel, payroll & portal modules",
              isActive: true,
            },
          ],
          skipDuplicates: true,
        });
      }
    })().catch((err) => {
      g[globalSubKey] = null;
      console.error("[CollegeSubscriptions2026Schema] Failed:", err);
      throw err;
    });
  }
  await g[globalSubKey];
}

export async function generateNextRentInvoiceNo(tx: TxClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `AMKA-RENT-${year}-`;
  const rows = await tx.collegeSubscriptionInvoice.findMany({
    where: { invoiceNo: { startsWith: prefix } },
    select: { invoiceNo: true },
  });
  let maxSeq = 0;
  for (const r of rows) {
    const m = r.invoiceNo.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function ensureRentIncomeChartAccounts(
  tx: TxClient,
  collegeId: string | null,
  bookType: AccountBookType
) {
  const incomeCode = "4301-ERP-RENT-INCOME";
  const assetCode = bookType === AccountBookType.CASH ? "1001-CASH-BOOK" : "1002-BANK-BOOK";

  const [incomeAcc, assetAcc] = await Promise.all([
    tx.chartOfAccount.upsert({
      where: { code: incomeCode },
      update: {},
      create: {
        code: incomeCode,
        name: "College ERP Subscription & Rent Income",
        group: AccountGroup.INCOME,
        collegeId,
        isSystem: true,
        isActive: true,
      },
    }),
    tx.chartOfAccount.upsert({
      where: { code: assetCode },
      update: {},
      create: {
        code: assetCode,
        name: bookType === AccountBookType.CASH ? "Cash in Hand" : "Bank / UPI Accounts",
        group: AccountGroup.ASSET,
        collegeId,
        isSystem: true,
        isActive: true,
      },
    }),
  ]);

  return { incomeAcc, assetAcc };
}

export interface TenantSubscriptionContext {
  hasSubscription: boolean;
  isLocked: boolean;
  lockReason: string | null;
  subscriptionStatus: string;
  enabledCollegeModules: string[];
  branding: {
    customBrandName: string | null;
    customLogoUrl: string | null;
    customHeaderSubtitle: string | null;
    customAddress: string | null;
    customPhone: string | null;
    customEmail: string | null;
  } | null;
}

export async function getActiveCollegeSubscription(
  collegeId: string | null | undefined
): Promise<TenantSubscriptionContext | null> {
  if (!collegeId) return null;
  try {
    await ensureCollegeSubscriptions2026Schema();
    const sub = await db.collegeSubscription.findUnique({
      where: { collegeId },
    });
    if (!sub || !sub.isRentedClient) return null;

    const now = new Date();
    const isExpiredByDate =
      Boolean(sub.expiryDate) &&
      sub.expiryDate! < new Date(now.toISOString().slice(0, 10)) &&
      sub.subscriptionStatus !== "GRACE";

    const isLocked =
      sub.subscriptionStatus === "SUSPENDED" ||
      sub.subscriptionStatus === "EXPIRED" ||
      isExpiredByDate;

    const lockReason = isLocked
      ? sub.suspensionReason ||
        (sub.subscriptionStatus === "EXPIRED" || isExpiredByDate
          ? "Your college ERP subscription has expired. Please contact AMKA EduLink HQ to renew."
          : "Your college ERP access has been temporarily suspended. Please contact AMKA EduLink HQ.")
      : null;

    return {
      hasSubscription: true,
      isLocked,
      lockReason,
      subscriptionStatus: sub.subscriptionStatus,
      enabledCollegeModules: sanitizeCollegeModuleKeys(sub.enabledModulesJson),
      branding: {
        customBrandName: sub.customBrandName,
        customLogoUrl: sub.customLogoUrl,
        customHeaderSubtitle: sub.customHeaderSubtitle,
        customAddress: sub.customAddress,
        customPhone: sub.customPhone,
        customEmail: sub.customEmail,
      },
    };
  } catch {
    return null;
  }
}
