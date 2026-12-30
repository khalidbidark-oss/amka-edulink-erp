import { AccountBookType, AccountGroup, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { TxClient } from "@/lib/agent-commission-engine";

export interface MouFeeInclusionItem {
  key: string;
  label: string;
  status: "INCLUDED" | "EXCLUDED";
  note?: string;
}

export const DEFAULT_MOU_FEE_INCLUSIONS: MouFeeInclusionItem[] = [
  { key: "registration_fees", label: "Registration Fees", status: "INCLUDED", note: "" },
  { key: "college_tuition_fees", label: "College / Tuition Fees", status: "INCLUDED", note: "" },
  { key: "university_eligibility_fees", label: "University Eligibility Fees", status: "EXCLUDED", note: "Payable as per university norms" },
  { key: "examination_fees", label: "Examination Fees", status: "EXCLUDED", note: "Payable before exam form" },
  { key: "id_card_fees", label: "ID Card Fees", status: "INCLUDED", note: "" },
  { key: "dress_uniform_fees", label: "Dress / Uniform Fees", status: "EXCLUDED", note: "Optional / extra if applicable" },
  { key: "lab_clinical_fees", label: "Lab / Clinical Posting Fees", status: "EXCLUDED", note: "" },
  { key: "library_books_fees", label: "Library & Books Fees", status: "EXCLUDED", note: "" },
  { key: "hostel_mess_fees", label: "Hostel & Mess Fees", status: "EXCLUDED", note: "Separate if opted" },
  { key: "transport_bus_fees", label: "Transport / Bus Fees", status: "EXCLUDED", note: "Separate if opted" },
];

export const DEFAULT_MOU_TERMS = `1. Partner Agent agrees to remit the agreed Course-Wise Fixed Net Rate to AMKA EduLink HQ as per the admission payment schedule.
2. Final affiliated college allocation rests solely with AMKA EduLink HQ based on seat availability, course eligibility, and university norms.
3. Original academic certificates (10th, 12th, TC/Migration, Aadhaar) must be submitted for verification before university registration.
4. Any fee items marked as EXCLUDED in Schedule B are payable separately by the student directly to the college/AMKA EduLink as applicable.
5. In case of admission cancellation or non-eligibility, refund/adjustment shall be governed strictly by AMKA EduLink and university rules.`;

const FIXED_RATE_SCHEMA_STATEMENTS: string[] = [
  `ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "agent_quoted_student_fee" DECIMAL(12,2);`,
  `ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "amka_fixed_net_rate" DECIMAL(12,2);`,
  `ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "agent_fee_package_notes" TEXT;`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "agent_quoted_student_fee" DECIMAL(12,2);`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "amka_fixed_net_rate" DECIMAL(12,2);`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "agent_fee_package_notes" TEXT;`,
  `CREATE TABLE IF NOT EXISTS "agent_course_fixed_rates" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT,
    "academic_session_id" TEXT,
    "department" TEXT,
    "master_course_id" TEXT NOT NULL,
    "year1_fixed_rate_inr" DECIMAL(12,2) NOT NULL,
    "subsequent_year_rate_inr" DECIMAL(12,2),
    "total_package_rate_inr" DECIMAL(12,2),
    "remarks" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_course_fixed_rates_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE INDEX IF NOT EXISTS "agent_course_fixed_rates_agent_id_master_course_id_academic_session_id_idx" ON "agent_course_fixed_rates"("agent_id", "master_course_id", "academic_session_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_course_fixed_rates_master_course_id_is_active_idx" ON "agent_course_fixed_rates"("master_course_id", "is_active");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_agent_id_fkey') THEN
      ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_academic_session_id_fkey') THEN
      ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_academic_session_id_fkey" FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_master_course_id_fkey') THEN
      ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_master_course_id_fkey" FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS "agent_mou_agreements" (
    "id" TEXT NOT NULL,
    "mou_number" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "academic_session_id" TEXT,
    "effective_from" DATE,
    "valid_until" DATE,
    "fee_inclusions_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "terms_and_conditions" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "signed_copy_url" TEXT,
    "signed_at" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_mou_agreements_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "agent_mou_agreements_mou_number_key" ON "agent_mou_agreements"("mou_number");`,
  `CREATE INDEX IF NOT EXISTS "agent_mou_agreements_agent_id_academic_session_id_idx" ON "agent_mou_agreements"("agent_id", "academic_session_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_mou_agreements_status_idx" ON "agent_mou_agreements"("status");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_mou_agreements_agent_id_fkey') THEN
      ALTER TABLE "agent_mou_agreements" ADD CONSTRAINT "agent_mou_agreements_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_mou_agreements_academic_session_id_fkey') THEN
      ALTER TABLE "agent_mou_agreements" ADD CONSTRAINT "agent_mou_agreements_academic_session_id_fkey" FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS "agent_amka_payments" (
    "id" TEXT NOT NULL,
    "voucher_no" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "student_id" TEXT,
    "college_id" TEXT,
    "master_course_id" TEXT,
    "payment_date" DATE NOT NULL,
    "amount_inr" DECIMAL(12,2) NOT NULL,
    "payment_mode" TEXT NOT NULL,
    "reference_utr" TEXT,
    "deposit_account_id" TEXT NOT NULL,
    "journal_voucher_id" TEXT,
    "remarks" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "recorded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_amka_payments_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "agent_amka_payments_voucher_no_key" ON "agent_amka_payments"("voucher_no");`,
  `CREATE INDEX IF NOT EXISTS "agent_amka_payments_agent_id_payment_date_idx" ON "agent_amka_payments"("agent_id", "payment_date");`,
  `CREATE INDEX IF NOT EXISTS "agent_amka_payments_student_id_idx" ON "agent_amka_payments"("student_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_amka_payments_status_idx" ON "agent_amka_payments"("status");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_agent_id_fkey') THEN
      ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_student_id_fkey') THEN
      ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_college_id_fkey') THEN
      ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_master_course_id_fkey') THEN
      ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_master_course_id_fkey" FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_deposit_account_id_fkey') THEN
      ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_deposit_account_id_fkey" FOREIGN KEY ("deposit_account_id") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_amka_payments_journal_voucher_id_fkey') THEN
      ALTER TABLE "agent_amka_payments" ADD CONSTRAINT "agent_amka_payments_journal_voucher_id_fkey" FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
];

const fixedRatesGlobalKey = "__amkaAgentFixedRates2026SchemaReady";
type GlobalWithFR = typeof globalThis & { [fixedRatesGlobalKey]?: Promise<void> | null };

export async function ensureAgentFixedRates2026Schema(): Promise<void> {
  const g = globalThis as GlobalWithFR;
  if (!g[fixedRatesGlobalKey]) {
    g[fixedRatesGlobalKey] = (async () => {
      try {
        const probe = await db.$queryRawUnsafe<Array<{ ok: boolean }>>(`
          SELECT (
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Lead' AND column_name = 'agent_quoted_student_fee')
            AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Student' AND column_name = 'agent_quoted_student_fee')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'agent_course_fixed_rates')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'agent_mou_agreements')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'agent_amka_payments')
          ) AS ok
        `);
        if (probe[0]?.ok === true) return;
      } catch {
        // fall through
      }
      for (const stmt of FIXED_RATE_SCHEMA_STATEMENTS) {
        await db.$executeRawUnsafe(stmt);
      }
    })().catch((err) => {
      g[fixedRatesGlobalKey] = null;
      console.error("[AgentFixedRates2026Schema] Failed:", err);
      throw err;
    });
  }
  await g[fixedRatesGlobalKey];
}

export async function generateNextMouNumber(tx: TxClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `AMKA-MOU-${year}-`;
  const rows = await tx.agentMouAgreement.findMany({
    where: { mouNumber: { startsWith: prefix } },
    select: { mouNumber: true },
  });
  let maxSeq = 0;
  for (const r of rows) {
    const m = r.mouNumber.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function generateNextAgentAmkaVoucherNo(tx: TxClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `APAY-${year}-`;
  const rows = await tx.agentAmkaPayment.findMany({
    where: { voucherNo: { startsWith: prefix } },
    select: { voucherNo: true },
  });
  let maxSeq = 0;
  for (const r of rows) {
    const m = r.voucherNo.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function resolveEffectiveFixedRate(params: {
  agentId?: string | null;
  masterCourseId: string;
  academicSessionId?: string | null;
}) {
  await ensureAgentFixedRates2026Schema();
  const candidates = await db.agentCourseFixedRate.findMany({
    where: {
      masterCourseId: params.masterCourseId,
      isActive: true,
      OR: [
        ...(params.agentId ? [{ agentId: params.agentId }] : []),
        { agentId: null },
      ],
    },
    include: {
      masterCourse: { select: { id: true, name: true, code: true, department: true } },
      academicSession: { select: { id: true, label: true } },
    },
  });

  if (candidates.length === 0) return null;

  const score = (r: (typeof candidates)[number]) => {
    let s = 0;
    if (params.agentId && r.agentId === params.agentId) s += 10;
    else if (r.agentId === null) s += 1;
    if (params.academicSessionId && r.academicSessionId === params.academicSessionId) s += 5;
    else if (r.academicSessionId === null) s += 1;
    return s;
  };

  candidates.sort((a, b) => score(b) - score(a));
  return candidates[0] ?? null;
}

export async function ensureAgentAmkaPaymentChartAccounts(
  tx: TxClient,
  collegeId: string | null,
  bookType: AccountBookType
) {
  const incomeCode = "4201-AGENT-RECEIPT";
  const assetCode = bookType === AccountBookType.CASH ? "1001-CASH-BOOK" : "1002-BANK-BOOK";

  const [incomeAcc, assetAcc] = await Promise.all([
    tx.chartOfAccount.upsert({
      where: { code: incomeCode },
      update: {},
      create: {
        code: incomeCode,
        name: "Agent Fixed-Rate Receipts (AMKA EduLink)",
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

export function normalizeFeeInclusions(raw: unknown): MouFeeInclusionItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_MOU_FEE_INCLUSIONS.map((item) => ({ ...item }));
  }
  return raw
    .map((item, idx) => {
      const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      const label = String(obj.label ?? "").trim();
      if (!label) return null;
      const status = String(obj.status ?? "").toUpperCase() === "INCLUDED" ? "INCLUDED" : "EXCLUDED";
      const key = String(obj.key ?? `custom_${idx + 1}`).trim() || `custom_${idx + 1}`;
      const note = String(obj.note ?? "").trim();
      return { key, label, status, note } as MouFeeInclusionItem;
    })
    .filter((x): x is MouFeeInclusionItem => x !== null);
}

export function toNum(val: Prisma.Decimal | number | string | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}
