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
  collegeId?: string | null;
  masterCourseId: string;
  academicSessionId?: string | null;
}) {
  await ensureThreeLedgerAgent2026Schema();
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
      college: { select: { id: true, name: true, code: true } },
      masterCourse: { select: { id: true, name: true, code: true, department: true } },
      academicSession: { select: { id: true, label: true } },
    },
  });

  // Filter out rates bound to a DIFFERENT college when collegeId is known
  const filtered = candidates.filter(
    (c) => c.collegeId === null || (params.collegeId && c.collegeId === params.collegeId)
  );
  if (filtered.length === 0) return null;

  const score = (r: (typeof filtered)[number]) => {
    let s = 0;
    // Priority: 1) agent+college+course, 2) agent+course, 3) global+college+course, 4) global+course
    if (params.agentId && r.agentId === params.agentId) s += 100;
    else if (r.agentId === null) s += 10;
    if (params.collegeId && r.collegeId === params.collegeId) s += 40;
    else if (r.collegeId === null) s += 5;
    if (params.academicSessionId && r.academicSessionId === params.academicSessionId) s += 8;
    else if (r.academicSessionId === null) s += 1;
    return s;
  };

  filtered.sort((a, b) => score(b) - score(a));
  return filtered[0] ?? null;
}

export async function resolveEffectiveCollegeRate(params: {
  collegeId: string;
  masterCourseId: string;
  academicSessionId?: string | null;
}) {
  await ensureThreeLedgerAgent2026Schema();
  const candidates = await db.collegeCourseAgreedRate.findMany({
    where: {
      collegeId: params.collegeId,
      masterCourseId: params.masterCourseId,
      isActive: true,
    },
    include: {
      college: { select: { id: true, name: true, code: true } },
      masterCourse: { select: { id: true, name: true, code: true } },
      academicSession: { select: { id: true, label: true } },
    },
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const sa = params.academicSessionId && a.academicSessionId === params.academicSessionId ? 10 : 1;
    const sb = params.academicSessionId && b.academicSessionId === params.academicSessionId ? 10 : 1;
    return sb - sa;
  });
  return candidates[0] ?? null;
}

const THREE_LEDGER_STATEMENTS: string[] = [
  `ALTER TABLE "agent_course_fixed_rates" ADD COLUMN IF NOT EXISTS "college_id" TEXT;`,
  `CREATE INDEX IF NOT EXISTS "agent_course_fixed_rates_agent_college_course_session_idx" ON "agent_course_fixed_rates"("agent_id", "college_id", "master_course_id", "academic_session_id");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_course_fixed_rates_college_id_fkey') THEN
      ALTER TABLE "agent_course_fixed_rates" ADD CONSTRAINT "agent_course_fixed_rates_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "locked_amka_rate_inr" DECIMAL(12,2);`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "locked_college_rate_inr" DECIMAL(12,2);`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "rate_locked_at" TIMESTAMP(3);`,
  `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "rate_locked_by" TEXT;`,
  `UPDATE "Student" SET "locked_amka_rate_inr" = "amka_fixed_net_rate", "rate_locked_at" = COALESCE("rate_locked_at", "admittedAt") WHERE "locked_amka_rate_inr" IS NULL AND "amka_fixed_net_rate" IS NOT NULL;`,
  `CREATE TABLE IF NOT EXISTS "college_course_agreed_rates" (
    "id" TEXT NOT NULL,
    "college_id" TEXT NOT NULL,
    "master_course_id" TEXT NOT NULL,
    "academic_session_id" TEXT,
    "agreed_college_rate_inr" DECIMAL(12,2) NOT NULL,
    "subsequent_year_college_rate_inr" DECIMAL(12,2),
    "remarks" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "college_course_agreed_rates_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE INDEX IF NOT EXISTS "college_course_agreed_rates_college_course_session_idx" ON "college_course_agreed_rates"("college_id", "master_course_id", "academic_session_id");`,
  `CREATE INDEX IF NOT EXISTS "college_course_agreed_rates_is_active_idx" ON "college_course_agreed_rates"("is_active");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_course_agreed_rates_college_id_fkey') THEN
      ALTER TABLE "college_course_agreed_rates" ADD CONSTRAINT "college_course_agreed_rates_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_course_agreed_rates_master_course_id_fkey') THEN
      ALTER TABLE "college_course_agreed_rates" ADD CONSTRAINT "college_course_agreed_rates_master_course_id_fkey" FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'college_course_agreed_rates_academic_session_id_fkey') THEN
      ALTER TABLE "college_course_agreed_rates" ADD CONSTRAINT "college_course_agreed_rates_academic_session_id_fkey" FOREIGN KEY ("academic_session_id") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS "agent_student_collections" (
    "id" TEXT NOT NULL,
    "receipt_no" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "student_id" TEXT,
    "lead_id" TEXT,
    "college_id" TEXT,
    "master_course_id" TEXT,
    "payment_date" DATE NOT NULL,
    "amount_inr" DECIMAL(12,2) NOT NULL,
    "payment_mode" TEXT NOT NULL,
    "reference_utr" TEXT,
    "remarks" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "recorded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_student_collections_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "agent_student_collections_receipt_no_key" ON "agent_student_collections"("receipt_no");`,
  `CREATE INDEX IF NOT EXISTS "agent_student_collections_agent_id_payment_date_idx" ON "agent_student_collections"("agent_id", "payment_date");`,
  `CREATE INDEX IF NOT EXISTS "agent_student_collections_student_id_idx" ON "agent_student_collections"("student_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_student_collections_lead_id_idx" ON "agent_student_collections"("lead_id");`,
  `CREATE INDEX IF NOT EXISTS "agent_student_collections_status_idx" ON "agent_student_collections"("status");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_agent_id_fkey') THEN
      ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_student_id_fkey') THEN
      ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_lead_id_fkey') THEN
      ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_college_id_fkey') THEN
      ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_student_collections_master_course_id_fkey') THEN
      ALTER TABLE "agent_student_collections" ADD CONSTRAINT "agent_student_collections_master_course_id_fkey" FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS "amka_college_payments" (
    "id" TEXT NOT NULL,
    "voucher_no" TEXT NOT NULL,
    "college_id" TEXT NOT NULL,
    "student_id" TEXT,
    "agent_id" TEXT,
    "master_course_id" TEXT,
    "payment_date" DATE NOT NULL,
    "amount_inr" DECIMAL(12,2) NOT NULL,
    "payment_mode" TEXT NOT NULL,
    "reference_utr" TEXT,
    "source_account_id" TEXT NOT NULL,
    "journal_voucher_id" TEXT,
    "remarks" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "recorded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "amka_college_payments_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "amka_college_payments_voucher_no_key" ON "amka_college_payments"("voucher_no");`,
  `CREATE INDEX IF NOT EXISTS "amka_college_payments_college_id_payment_date_idx" ON "amka_college_payments"("college_id", "payment_date");`,
  `CREATE INDEX IF NOT EXISTS "amka_college_payments_student_id_idx" ON "amka_college_payments"("student_id");`,
  `CREATE INDEX IF NOT EXISTS "amka_college_payments_agent_id_idx" ON "amka_college_payments"("agent_id");`,
  `CREATE INDEX IF NOT EXISTS "amka_college_payments_status_idx" ON "amka_college_payments"("status");`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_college_id_fkey') THEN
      ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "College"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_student_id_fkey') THEN
      ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_agent_id_fkey') THEN
      ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_master_course_id_fkey') THEN
      ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_master_course_id_fkey" FOREIGN KEY ("master_course_id") REFERENCES "master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_source_account_id_fkey') THEN
      ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'amka_college_payments_journal_voucher_id_fkey') THEN
      ALTER TABLE "amka_college_payments" ADD CONSTRAINT "amka_college_payments_journal_voucher_id_fkey" FOREIGN KEY ("journal_voucher_id") REFERENCES "journal_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$;`,
];

const threeLedgerGlobalKey = "__amkaThreeLedger2026SchemaReady";
type GlobalWith3L = typeof globalThis & { [threeLedgerGlobalKey]?: Promise<void> | null };

export async function ensureThreeLedgerAgent2026Schema(): Promise<void> {
  await ensureAgentFixedRates2026Schema();
  const g = globalThis as GlobalWith3L;
  if (!g[threeLedgerGlobalKey]) {
    g[threeLedgerGlobalKey] = (async () => {
      try {
        const probe = await db.$queryRawUnsafe<Array<{ ok: boolean }>>(`
          SELECT (
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'agent_course_fixed_rates' AND column_name = 'college_id')
            AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Student' AND column_name = 'locked_college_rate_inr')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'college_course_agreed_rates')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'agent_student_collections')
            AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'amka_college_payments')
          ) AS ok
        `);
        if (probe[0]?.ok === true) return;
      } catch {
        // fall through
      }
      for (const stmt of THREE_LEDGER_STATEMENTS) {
        await db.$executeRawUnsafe(stmt);
      }
    })().catch((err) => {
      g[threeLedgerGlobalKey] = null;
      console.error("[ThreeLedger2026Schema] Failed:", err);
      throw err;
    });
  }
  await g[threeLedgerGlobalKey];
}

export async function generateNextStudentCollectionReceiptNo(
  tx: TxClient = db
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `ASR-${year}-`;
  const rows = await tx.agentStudentCollection.findMany({
    where: { receiptNo: { startsWith: prefix } },
    select: { receiptNo: true },
  });
  let maxSeq = 0;
  for (const r of rows) {
    const m = r.receiptNo.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function generateNextAmkaCollegeVoucherNo(
  tx: TxClient = db
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CPAY-${year}-`;
  const rows = await tx.amkaCollegePayment.findMany({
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

export async function ensureAmkaCollegePaymentChartAccounts(
  tx: TxClient,
  collegeId: string | null,
  bookType: AccountBookType
) {
  const expenseCode = "5301-COLLEGE-PAYOUT";
  const assetCode = bookType === AccountBookType.CASH ? "1001-CASH-BOOK" : "1002-BANK-BOOK";

  const [expenseAcc, assetAcc] = await Promise.all([
    tx.chartOfAccount.upsert({
      where: { code: expenseCode },
      update: {},
      create: {
        code: expenseCode,
        name: "College Institutional Payouts (AMKA EduLink)",
        group: AccountGroup.EXPENSE,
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

  return { expenseAcc, assetAcc };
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
