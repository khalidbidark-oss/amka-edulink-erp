import { z } from "zod";
import { AccountBookType, FeeHeadFrequency, LedgerDirection, PaymentMethod } from "@prisma/client";

export const feeHeadSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  name: z.string().trim().min(2, "Fee head name is required").max(100),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(24)
    .regex(/^[A-Z0-9_-]+$/, "Code may only contain letters, numbers, - and _"),
  frequency: z.nativeEnum(FeeHeadFrequency).optional().default(FeeHeadFrequency.ANNUAL),
  eligibilityScope: z.enum(["ALL", "NON_KARNATAKA"]).optional().default("ALL"),
  description: z.string().trim().max(240).optional().or(z.literal("")),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
  isRecurring: z.boolean().optional(),
  isLateFineEligible: z.boolean().optional(),
  isActive: z.boolean().optional().default(true),
});

export const feeHeadUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(24)
    .regex(/^[A-Z0-9_-]+$/, "Code may only contain letters, numbers, - and _")
    .optional(),
  frequency: z.nativeEnum(FeeHeadFrequency).optional(),
  eligibilityScope: z.enum(["ALL", "NON_KARNATAKA"]).optional(),
  description: z.string().trim().max(240).optional().nullable().or(z.literal("")),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  isRecurring: z.boolean().optional(),
  isLateFineEligible: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const assignFeeSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  feeStructureId: z.string().optional().nullable(),
  sessionId: z.string().trim().optional().nullable(),
  yearNumber: z.coerce.number().int().min(1).max(6).optional().nullable(),
  yearLabel: z.string().trim().max(40).optional().nullable(),
  feeHeadId: z.string().trim().optional().nullable(),
  headCode: z.string().trim().max(24).optional().nullable(),
  title: z.string().trim().min(2, "Title is required").max(120),
  grossAmount: z.coerce.number().positive("Amount must be positive").max(5000000),
  discountAmount: z.coerce.number().min(0).max(5000000).default(0),
  discountReason: z.string().trim().max(240).optional().or(z.literal("")),
  paymentType: z.enum(["FLEXIBLE", "FIXED"]).default("FLEXIBLE"),
  installmentsCount: z.coerce.number().int().min(1).max(24).optional().default(1),
  firstDueDate: z.string().trim().optional().or(z.literal("")),
});

export const updateAssignmentSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(120).optional(),
  grossAmount: z.coerce.number().positive("Gross amount must be positive").max(5000000).optional(),
  discountAmount: z.coerce.number().min(0).max(5000000).optional(),
  discountReason: z.string().trim().max(240).optional().or(z.literal("")),
  dueDate: z.string().trim().optional().or(z.literal("")),
});

export const bulkAssignFeeSchema = z.object({
  feeStructureId: z.string().trim().optional().nullable(),
  collegeId: z.string().trim().optional().nullable(),
  courseId: z.string().trim().optional().nullable(),
  sessionId: z.string().trim().optional().nullable(),
  title: z.string().trim().min(2, "Fee title is required").max(120),
  grossAmount: z.coerce.number().positive("Amount must be positive").max(5000000),
  discountAmount: z.coerce.number().min(0).max(5000000).default(0),
  discountReason: z.string().trim().max(240).optional().or(z.literal("")),
  dueDate: z.string().trim().optional().or(z.literal("")),
});

export const lateFineSchema = z.object({
  lateFine: z.coerce.number().min(0, "Late fine cannot be negative").max(100000),
  reason: z.string().trim().max(200).optional().or(z.literal("")),
});

export const createPaymentOrderSchema = z.object({
  installmentId: z.string().min(1, "Installment is required"),
  amount: z.coerce.number().positive("Amount must be positive").max(5000000),
});

export const verifyRazorpaySchema = z.object({
  paymentId: z.string().min(1),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
});

const manualMethodSchema = z.enum([
  PaymentMethod.CASH,
  PaymentMethod.BANK_TRANSFER,
  PaymentMethod.UPI,
  PaymentMethod.CHEQUE,
  PaymentMethod.CARD,
]);

export const manualPaymentSchema = z
  .object({
    // Legacy single-head payload
    installmentId: z.string().min(1).optional(),
    amount: z.coerce.number().positive("Amount must be greater than zero").max(5000000).optional(),
    // Multi-head combined payment payload
    allocations: z
      .array(
        z.object({
          installmentId: z.string().min(1, "Fee head is required"),
          amount: z.coerce.number().positive("Allocation amount must be positive").max(5000000),
        })
      )
      .min(1)
      .optional(),
    method: manualMethodSchema,
    paidAt: z.string().trim().optional().or(z.literal("")),
    referenceNo: z.string().trim().max(80).optional().or(z.literal("")),
    notes: z.string().trim().max(300).optional().or(z.literal("")),
    accountBookId: z.string().optional().nullable(),
  })
  .refine(
    (d) => (Array.isArray(d.allocations) && d.allocations.length > 0) || (Boolean(d.installmentId) && Boolean(d.amount)),
    { message: "Specify at least one fee head and a positive amount to collect." }
  );

export const voidPaymentSchema = z.object({
  action: z.enum(["VOID", "REFUND"]).default("VOID"),
  reason: z.string().trim().min(3, "Please enter a clear reason (min 3 characters)").max(300),
});

export const updatePaymentSchema = z.object({
  amount: z.coerce.number().positive("Amount paid must be greater than zero").max(5000000),
  paidAt: z.string().trim().min(1, "Payment date is required"),
  method: z.enum([
    PaymentMethod.CASH,
    PaymentMethod.UPI,
    PaymentMethod.BANK_TRANSFER,
    PaymentMethod.CHEQUE,
    PaymentMethod.CARD,
    PaymentMethod.RAZORPAY,
  ]),
  referenceNo: z.string().trim().max(80).optional().or(z.literal("")),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
  correctionReason: z
    .string()
    .trim()
    .min(3, "Please provide a correction reason (min 3 characters)")
    .max(300),
  allocations: z
    .array(
      z.object({
        allocationId: z.string().min(1),
        amount: z.coerce.number().positive("Allocation amount must be positive").max(5000000),
      })
    )
    .min(1)
    .optional(),
});

export const deletePaymentSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Please enter a reason for deletion (min 3 characters)")
    .max(300),
});

export const accountBookSchema = z.object({
  collegeId: z.string().optional(),
  name: z.string().trim().min(2, "Book name required").max(100),
  bookType: z.nativeEnum(AccountBookType).default(AccountBookType.CASH),
  bankName: z.string().trim().max(100).optional().or(z.literal("")),
  accountNoMask: z.string().trim().max(30).optional().or(z.literal("")),
  openingBalance: z.coerce.number().min(0).max(1000000000).default(0),
  isDefault: z.boolean().optional(),
});

export const expenseCategorySchema = z.object({
  collegeId: z.string().optional(),
  name: z.string().trim().min(2, "Category name required").max(80),
});

export const ledgerTxnSchema = z.object({
  collegeId: z.string().optional(),
  accountBookId: z.string().min(1, "Account book is required"),
  categoryId: z.string().optional().nullable(),
  direction: z.nativeEnum(LedgerDirection),
  amount: z.coerce.number().positive("Amount must be positive").max(100000000),
  description: z.string().trim().min(2, "Description is required").max(300),
  txnDate: z.string().min(1, "Transaction date is required"),
});

export function splitInstallments(netAmount: number, count: number): number[] {
  const safeCount = Math.max(1, Math.floor(count));
  const totalPaise = Math.round(netAmount * 100);
  const basePaise = Math.floor(totalPaise / safeCount);
  const remainder = totalPaise - basePaise * safeCount;
  return Array.from({ length: safeCount }, (_, i) =>
    Number(((basePaise + (i === 0 ? remainder : 0)) / 100).toFixed(2))
  );
}

export function computeBookBalance(
  openingBalance: number,
  txns: Array<{ direction: LedgerDirection; amount: number }>
): number {
  let bal = openingBalance;
  for (const t of txns) {
    if (t.direction === LedgerDirection.INCOME) bal += t.amount;
    else bal -= t.amount;
  }
  return Math.round(bal * 100) / 100;
}

/**
 * Safely parses YYYY-MM-DD, MM/DD/YYYY, DD-MM-YYYY, or ISO date strings.
 */
export function parseFlexibleDate(raw: string | null | undefined): Date {
  if (!raw || !raw.trim()) return new Date();
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T12:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const mm = mdy[1].padStart(2, "0");
    const dd = mdy[2].padStart(2, "0");
    const d = new Date(`${mdy[3]}-${mm}-${dd}T12:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}
