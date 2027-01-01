import {
  FeeHeadFrequency,
  InstallmentStatus,
  Prisma,
} from "@prisma/client";
import { db } from "@/lib/db";
import { postFeeBillVoucherInTx } from "@/lib/fee-accounting";

type TxClient = Prisma.TransactionClient | typeof db;

export const STANDARD_FEE_HEADS: Array<{
  name: string;
  code: string;
  frequency: FeeHeadFrequency;
  eligibilityScope: "ALL" | "NON_KARNATAKA";
  isRecurring: boolean;
  isLateFineEligible: boolean;
  sortOrder: number;
  description: string;
}> = [
  {
    name: "College / Tuition Fee",
    code: "TUITION",
    frequency: FeeHeadFrequency.ANNUAL,
    eligibilityScope: "ALL",
    isRecurring: true,
    isLateFineEligible: true,
    sortOrder: 1,
    description: "Core annual academic tuition fee",
  },
  {
    name: "University Registration Fee",
    code: "UNIV_REG",
    frequency: FeeHeadFrequency.ONE_TIME_YEAR_1,
    eligibilityScope: "ALL",
    isRecurring: false,
    isLateFineEligible: false,
    sortOrder: 2,
    description: "One-time 1st year university registration fee",
  },
  {
    name: "Eligibility Fee",
    code: "ELIGIBILITY",
    frequency: FeeHeadFrequency.ONE_TIME_YEAR_1,
    eligibilityScope: "NON_KARNATAKA",
    isRecurring: false,
    isLateFineEligible: false,
    sortOrder: 3,
    description: "1st year eligibility fee (All or Non-Karnataka / Other Board Only)",
  },
  {
    name: "Library Fee",
    code: "LIBRARY",
    frequency: FeeHeadFrequency.ANNUAL,
    eligibilityScope: "ALL",
    isRecurring: true,
    isLateFineEligible: false,
    sortOrder: 4,
    description: "Annual library & digital resource access fee",
  },
  {
    name: "Sports & Cultural Fee",
    code: "SPORTS",
    frequency: FeeHeadFrequency.ANNUAL,
    eligibilityScope: "ALL",
    isRecurring: true,
    isLateFineEligible: false,
    sortOrder: 5,
    description: "Annual sports, events & cultural activities fee",
  },
  {
    name: "ID Card & Dress / Uniform Fee",
    code: "ID_UNIFORM",
    frequency: FeeHeadFrequency.ONE_TIME_YEAR_1,
    eligibilityScope: "ALL",
    isRecurring: false,
    isLateFineEligible: false,
    sortOrder: 6,
    description: "College ID card, lanyard, apron & uniform kit",
  },
  {
    name: "Laboratory / Clinical Fee",
    code: "LAB_CLINICAL",
    frequency: FeeHeadFrequency.ANNUAL,
    eligibilityScope: "ALL",
    isRecurring: true,
    isLateFineEligible: false,
    sortOrder: 7,
    description: "Annual lab, practical & hospital clinical posting fee",
  },
  {
    name: "University Examination Fee",
    code: "EXAM",
    frequency: FeeHeadFrequency.OPTIONAL,
    eligibilityScope: "ALL",
    isRecurring: true,
    isLateFineEligible: true,
    sortOrder: 8,
    description: "Annual/semester university examination fee",
  },
  {
    name: "Admission / Prospectus Fee",
    code: "ADMISSION",
    frequency: FeeHeadFrequency.ONE_TIME_YEAR_1,
    eligibilityScope: "ALL",
    isRecurring: false,
    isLateFineEligible: false,
    sortOrder: 9,
    description: "One-time admission processing & prospectus charge",
  },
  {
    name: "Miscellaneous / Custom Fee",
    code: "MISC",
    frequency: FeeHeadFrequency.OPTIONAL,
    eligibilityScope: "ALL",
    isRecurring: false,
    isLateFineEligible: false,
    sortOrder: 10,
    description: "Ad-hoc or custom fee head",
  },
];

export function formatYearLabel(yearNumber: number): string {
  const n = Math.max(1, Math.floor(yearNumber));
  if (n === 1) return "1st Year";
  if (n === 2) return "2nd Year";
  if (n === 3) return "3rd Year";
  return `${n}th Year`;
}

export function getDefaultCourseYears(durationMonths: number): number {
  if (!Number.isFinite(durationMonths) || durationMonths <= 12) return 1;
  if (durationMonths <= 24) return 2;
  if (durationMonths <= 36) return 3;
  // 48m and 54m (e.g. 4 yrs + 6m internship) default cleanly to 4 academic years
  if (durationMonths <= 54) return 4;
  return Math.min(6, Math.ceil(durationMonths / 12));
}

export async function ensureStandardFeeHeadsForCollege(
  tx: TxClient,
  collegeId: string
): Promise<number> {
  const existing = await tx.feeHead.findMany({
    where: { collegeId },
    select: { code: true },
  });
  const haveCodes = new Set(existing.map((e) => e.code.toUpperCase()));

  let created = 0;
  for (const h of STANDARD_FEE_HEADS) {
    if (haveCodes.has(h.code)) continue;
    await tx.feeHead.create({
      data: {
        collegeId,
        name: h.name,
        code: h.code,
        frequency: h.frequency,
        eligibilityScope: h.eligibilityScope,
        description: h.description,
        sortOrder: h.sortOrder,
        isRecurring: h.isRecurring,
        isLateFineEligible: h.isLateFineEligible,
        isActive: true,
      },
    });
    created += 1;
  }
  return created;
}

/**
 * Finds the best matching active CourseYearFeeStructure for a given college/course/session/year.
 * First looks for the exact sessionId; if none exists, falls back to the latest active structure
 * for that (collegeId, courseId, yearNumber).
 */
export async function findYearFeeStructure(
  tx: TxClient,
  params: {
    collegeId: string;
    courseId: string;
    sessionId: string;
    yearNumber: number;
    channel?: "COLLEGE_DIRECT" | "AMKA_DIRECT";
  }
) {
  const channelsToTry: Array<"COLLEGE_DIRECT" | "AMKA_DIRECT"> =
    params.channel === "AMKA_DIRECT"
      ? ["AMKA_DIRECT", "COLLEGE_DIRECT"]
      : ["COLLEGE_DIRECT"];

  for (const ch of channelsToTry) {
    const exact = await tx.courseYearFeeStructure.findUnique({
      where: {
        collegeId_courseId_sessionId_yearNumber_channel: {
          collegeId: params.collegeId,
          courseId: params.courseId,
          sessionId: params.sessionId,
          yearNumber: params.yearNumber,
          channel: ch,
        },
      },
      include: {
        session: { select: { id: true, label: true } },
        items: {
          orderBy: [{ sortOrder: "asc" }, { headName: "asc" }],
        },
      },
    });
    if (exact && exact.isActive && exact.items.length > 0) return exact;
  }

  for (const ch of channelsToTry) {
    const fallback = await tx.courseYearFeeStructure.findFirst({
      where: {
        collegeId: params.collegeId,
        courseId: params.courseId,
        yearNumber: params.yearNumber,
        channel: ch,
        isActive: true,
        items: { some: {} },
      },
      orderBy: [{ updatedAt: "desc" }],
      include: {
        session: { select: { id: true, label: true } },
        items: {
          orderBy: [{ sortOrder: "asc" }, { headName: "asc" }],
        },
      },
    });
    if (fallback) return fallback;
  }
  return null;
}

/**
 * Idempotently assigns itemized year-wise fees to a student inside a DB transaction.
 * - Creates ONE StudentFeeAssignment + ONE open flexible FeeInstallment per fee head so
 *   partial payments, head-level discounts, dual-copy receipt PDFs, and Edit/Void work natively.
 * - Respects Non-Karnataka Eligibility Fee flag when `isKarnatakaStudent === true`.
 * - Applies optional `tuitionDiscountAmount` strictly to the TUITION head.
 */
export async function assignYearFeesToStudentInTx(
  tx: Prisma.TransactionClient,
  params: {
    studentId: string;
    collegeId: string;
    courseId: string;
    sessionId: string;
    yearNumber: number;
    isKarnatakaStudent?: boolean | null;
    excludedFeeHeadIds?: string[];
    tuitionDiscountAmount?: number;
    tuitionDiscountReason?: string | null;
    promotionBatchId?: string | null;
    dueDate?: Date | null;
    channel?: "COLLEGE_DIRECT" | "AMKA_DIRECT";
    actorUserId?: string | null;
  }
) {
  const [structure, college] = await Promise.all([
    findYearFeeStructure(tx, {
      collegeId: params.collegeId,
      courseId: params.courseId,
      sessionId: params.sessionId,
      yearNumber: params.yearNumber,
      channel: params.channel,
    }),
    tx.college.findUnique({
      where: { id: params.collegeId },
      select: { isCentralIntake: true },
    }),
  ]);
  const isCentralIntake = Boolean(college?.isCentralIntake);

  if (!structure || structure.items.length === 0) {
    return {
      assignedCount: 0,
      skippedCount: 0,
      totalNetAmount: 0,
      structureId: null,
      yearLabel: formatYearLabel(params.yearNumber),
      assignedItems: [] as Array<{ id: string; headName: string; netAmount: number }>,
    };
  }

  const excludedSet = new Set(params.excludedFeeHeadIds ?? []);
  const yearLabel = formatYearLabel(params.yearNumber);
  const dueDate =
    params.dueDate ??
    (() => {
      const d = new Date();
      d.setFullYear(d.getFullYear() + 1);
      return d;
    })();

  // Idempotency: check which heads are already assigned for this student + year + session
  const existing = await tx.studentFeeAssignment.findMany({
    where: {
      studentId: params.studentId,
      yearNumber: params.yearNumber,
      sessionId: params.sessionId,
    },
    select: { feeHeadId: true, headCode: true },
  });
  const alreadyAssignedHeadIds = new Set(
    existing.map((e) => e.feeHeadId).filter((v): v is string => Boolean(v))
  );
  const alreadyAssignedCodes = new Set(
    existing.map((e) => e.headCode).filter((v): v is string => Boolean(v))
  );

  let assignedCount = 0;
  let skippedCount = 0;
  let totalNetAmount = 0;
  const assignedItems: Array<{ id: string; headName: string; netAmount: number }> = [];

  for (const item of structure.items) {
    const amt = Math.round(Number(item.amount) * 100) / 100;
    if (amt <= 0) continue;

    if (excludedSet.has(item.feeHeadId)) {
      skippedCount += 1;
      continue;
    }

    // Automatically skip Non-Karnataka eligibility fee if explicitly flagged Karnataka local
    if (
      params.isKarnatakaStudent === true &&
      item.eligibilityScope === "NON_KARNATAKA" &&
      item.headCode === "ELIGIBILITY"
    ) {
      skippedCount += 1;
      continue;
    }

    if (
      alreadyAssignedHeadIds.has(item.feeHeadId) ||
      alreadyAssignedCodes.has(item.headCode)
    ) {
      skippedCount += 1;
      continue;
    }

    let discount = 0;
    let discountReason: string | null = null;
    if (
      item.headCode === "TUITION" &&
      params.tuitionDiscountAmount &&
      params.tuitionDiscountAmount > 0
    ) {
      discount = Math.min(amt, Math.round(params.tuitionDiscountAmount * 100) / 100);
      discountReason = params.tuitionDiscountReason || "Tuition Concession / Discount";
    }
    const netAmount = Math.max(0, Math.round((amt - discount) * 100) / 100);

    const created = await tx.studentFeeAssignment.create({
      data: {
        collegeId: params.collegeId,
        studentId: params.studentId,
        yearFeeStructureId: structure.id,
        sessionId: params.sessionId,
        yearNumber: params.yearNumber,
        yearLabel,
        feeHeadId: item.feeHeadId,
        headCode: item.headCode,
        promotionBatchId: params.promotionBatchId ?? null,
        title: item.headName,
        grossAmount: amt,
        discountAmount: discount,
        discountReason,
        netAmount,
        installments: {
          create: [
            {
              collegeId: params.collegeId,
              installmentNo: 1,
              label: "Flexible Fee Balance",
              dueDate,
              amountDue: netAmount,
              status:
                netAmount <= 0.01 ? InstallmentStatus.PAID : InstallmentStatus.PENDING,
            },
          ],
        },
      },
      select: { id: true, title: true, netAmount: true },
    });

    assignedCount += 1;
    totalNetAmount = Math.round((totalNetAmount + netAmount) * 100) / 100;
    assignedItems.push({
      id: created.id,
      headName: created.title,
      netAmount,
    });

    if (!isCentralIntake && netAmount > 0) {
      await postFeeBillVoucherInTx(tx, {
        assignmentId: created.id,
        collegeId: params.collegeId,
        isCentralIntake: false,
        studentId: params.studentId,
        amount: netAmount,
        billDate: new Date(),
        narration: `Fee Billed (${yearLabel}): ${created.title}`,
        actorUserId: params.actorUserId ?? null,
      });
    }
  }

  return {
    assignedCount,
    skippedCount,
    totalNetAmount,
    structureId: structure.id,
    yearLabel,
    assignedItems,
  };
}

export async function getStudentFeePendingTotal(
  tx: TxClient,
  studentId: string
): Promise<number> {
  const rows = await tx.feeInstallment.findMany({
    where: { assignment: { studentId } },
    select: { amountDue: true, lateFine: true, amountPaid: true },
  });
  const total = rows.reduce((sum, r) => {
    const due = Number(r.amountDue) + Number(r.lateFine);
    return sum + Math.max(0, due - Number(r.amountPaid));
  }, 0);
  return Math.round(total * 100) / 100;
}
