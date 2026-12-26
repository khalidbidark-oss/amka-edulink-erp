import { InstallmentStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export interface LinkedFeeSummary {
  id: string;
  title: string;
  netAmount: number;
  paidAmount: number;
  pendingAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
}

/**
 * Checks whether a student's gender conflicts with a BOYS/GIRLS hostel type.
 * Returns null when compatible or when student gender is unspecified / COED hostel.
 */
export function checkGenderHostelMismatch(
  studentGender: string | null | undefined,
  hostelType: string
): string | null {
  if (!studentGender || hostelType === "COED") return null;
  const g = studentGender.trim().toLowerCase();
  const isFemale = g === "female" || g === "f" || g === "girl";
  const isMale = g === "male" || g === "m" || g === "boy";
  if (hostelType === "BOYS" && isFemale) {
    return `Gender mismatch: student is Female, selected hostel is BOYS.`;
  }
  if (hostelType === "GIRLS" && isMale) {
    return `Gender mismatch: student is Male, selected hostel is GIRLS.`;
  }
  return null;
}

/**
 * Fetches paid/pending balance summaries for a set of StudentFeeAssignment IDs.
 */
export async function getFeeSummaryMap(
  feeAssignmentIds: Array<string | null | undefined>
): Promise<Map<string, LinkedFeeSummary>> {
  const uniqueIds = Array.from(new Set(feeAssignmentIds.filter((x): x is string => Boolean(x))));
  const map = new Map<string, LinkedFeeSummary>();
  if (uniqueIds.length === 0) return map;

  const assignments = await db.studentFeeAssignment.findMany({
    where: { id: { in: uniqueIds } },
    include: {
      installments: {
        select: { amountDue: true, lateFine: true, amountPaid: true },
      },
    },
  });

  for (const a of assignments) {
    const net = a.installments.reduce(
      (s, i) => s + Number(i.amountDue) + Number(i.lateFine),
      0
    );
    const paid = a.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
    const pending = Math.max(0, net - paid);
    const status: LinkedFeeSummary["status"] =
      paid <= 0 ? "UNPAID" : pending <= 0.009 ? "PAID" : "PARTIAL";
    map.set(a.id, {
      id: a.id,
      title: a.title,
      netAmount: Math.round(net * 100) / 100,
      paidAmount: Math.round(paid * 100) / 100,
      pendingAmount: Math.round(pending * 100) / 100,
      status,
    });
  }
  return map;
}

/**
 * Creates a Flexible Partial Payment fee assignment in /fees (single open balance).
 */
export async function createFlexibleLinkedFee(
  tx: Prisma.TransactionClient,
  params: {
    collegeId: string;
    studentId: string;
    title: string;
    amount: number;
    dueDate: Date;
    label: string;
  }
) {
  return tx.studentFeeAssignment.create({
    data: {
      collegeId: params.collegeId,
      studentId: params.studentId,
      title: params.title,
      grossAmount: params.amount,
      discountAmount: 0,
      netAmount: params.amount,
      installments: {
        create: {
          collegeId: params.collegeId,
          installmentNo: 1,
          label: params.label,
          dueDate: params.dueDate,
          amountDue: params.amount,
          status: InstallmentStatus.PENDING,
        },
      },
    },
  });
}

/**
 * Attempts to remove an unpaid linked fee assignment cleanly when vacating/canceling.
 * Returns { removed, reason }. Never deletes fees that already have payments recorded.
 */
export async function tryCancelUnpaidLinkedFee(
  tx: Prisma.TransactionClient,
  feeAssignmentId: string | null | undefined
): Promise<{ removed: boolean; note: string }> {
  if (!feeAssignmentId) return { removed: false, note: "No linked fee." };
  const assignment = await tx.studentFeeAssignment.findUnique({
    where: { id: feeAssignmentId },
    include: {
      installments: {
        include: { allocations: { select: { id: true } } },
      },
    },
  });
  if (!assignment) return { removed: false, note: "Linked fee already removed." };

  const totalPaid = assignment.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
  const hasAlloc = assignment.installments.some((i) => i.allocations.length > 0);
  if (totalPaid > 0 || hasAlloc) {
    return {
      removed: false,
      note: `Linked fee kept because ₹${totalPaid.toLocaleString("en-IN")} has already been paid.`,
    };
  }

  await tx.studentFeeAssignment.delete({ where: { id: assignment.id } });
  return { removed: true, note: "Unpaid linked fee removed from /fees." };
}
