import { z } from "zod";
import { AccountBookType, LedgerDirection, PaymentMethod } from "@prisma/client";

export const feeHeadSchema = z.object({
  collegeId: z.string().optional(),
  name: z.string().trim().min(2, "Fee head name is required").max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9_-]+$/, "Code may only contain letters, numbers, - and _"),
  isRecurring: z.boolean().optional(),
  isLateFineEligible: z.boolean().optional(),
});

export const assignFeeSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  feeStructureId: z.string().optional().nullable(),
  title: z.string().trim().min(2, "Title is required").max(120),
  grossAmount: z.coerce.number().positive("Amount must be positive").max(5000000),
  discountAmount: z.coerce.number().min(0).max(5000000).default(0),
  discountReason: z.string().trim().max(240).optional().or(z.literal("")),
  paymentType: z.enum(["FLEXIBLE", "FIXED"]).default("FLEXIBLE"),
  installmentsCount: z.coerce.number().int().min(1).max(24).optional().default(1),
  firstDueDate: z.string().trim().optional().or(z.literal("")),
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

export const manualPaymentSchema = z.object({
  installmentId: z.string().min(1, "Fee record is required"),
  amount: z.coerce.number().positive("Amount must be greater than zero").max(5000000),
  method: z.enum([
    PaymentMethod.CASH,
    PaymentMethod.BANK_TRANSFER,
    PaymentMethod.UPI,
    PaymentMethod.CHEQUE,
    PaymentMethod.CARD,
  ]),
  paidAt: z.string().trim().optional().or(z.literal("")),
  referenceNo: z.string().trim().max(80).optional().or(z.literal("")),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
  accountBookId: z.string().optional().nullable(),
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

/** Splits netAmount evenly across N installments, placing any rounding remainder on installment 1. */
export function splitInstallments(netAmount: number, count: number): number[] {
  const safeCount = Math.max(1, Math.floor(count));
  const totalPaise = Math.round(netAmount * 100);
  const basePaise = Math.floor(totalPaise / safeCount);
  const remainder = totalPaise - basePaise * safeCount;
  return Array.from({ length: safeCount }, (_, i) =>
    Number(((basePaise + (i === 0 ? remainder : 0)) / 100).toFixed(2))
  );
}

/** Computes running book balance: opening + INCOME - EXPENSE - PAYOUT */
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
