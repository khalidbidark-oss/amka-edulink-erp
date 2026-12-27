import { Prisma, StudentStatus } from "@prisma/client";
import { detectProgramCategory } from "@/lib/registration-level";

export const TX_OPTIONS = {
  maxWait: 10000,
  timeout: 25000,
};

export interface OriginalDocChecklistItem {
  key: string;
  label: string;
  masterOnly?: boolean;
}

export const ORIGINAL_DOC_ITEMS: OriginalDocChecklistItem[] = [
  { key: "MARKSHEET_10TH", label: "10th Marks Card (Original)" },
  { key: "MARKSHEET_12TH", label: "12th / PUC Marks Card (Original)" },
  { key: "TC_12TH", label: "12th Transfer Certificate (TC)" },
  { key: "BACHELOR_ORIGINALS", label: "Bachelor's Degree — ALL Originals (Marks Cards, Degree, TC/Migration, Reg.)", masterOnly: true },
  { key: "AADHAAR", label: "Aadhaar Card (Original + Photocopy)" },
  { key: "MIGRATION", label: "Migration Certificate" },
  { key: "NEET_SCORECARD", label: "NEET Scorecard" },
  { key: "PHOTOS", label: "Recent Passport-Size Photographs" },
];

export function getChecklistForStudent(courseName?: string | null, courseLevel?: string | null) {
  const isMaster = detectProgramCategory(courseName, courseLevel) === "MASTER";
  return ORIGINAL_DOC_ITEMS.filter((item) => !item.masterOnly || isMaster);
}

/**
 * Counts how many linked records exist for a student (for safe delete warning modals).
 */
export async function getStudentLinkedCounts(
  tx: Prisma.TransactionClient,
  studentId: string
) {
  const [
    paidPayments,
    totalFeePlans,
    activeHostel,
    activeTransport,
    documents,
    idCards,
  ] = await Promise.all([
    tx.payment.count({ where: { studentId, status: "CAPTURED" } }),
    tx.studentFeeAssignment.count({ where: { studentId } }),
    tx.hostelAllocation.count({ where: { studentId, isActive: true } }),
    tx.transportAllocation.count({ where: { studentId, isActive: true } }),
    tx.document.count({ where: { studentId } }),
    tx.idCard.count({ where: { studentId } }),
  ]);

  return {
    paidPayments,
    totalFeePlans,
    activeHostel,
    activeTransport,
    documents,
    idCards,
  };
}

/**
 * Shared atomic safe deletion helper for a Student record.
 * - mode = "deactivate": marks WITHDRAWN and frees Hostel/Transport seats/beds cleanly (preserves finance!)
 * - mode = "permanent": only succeeds if paidPayments === 0 (frees hostel/transport, clears unpaid fees, deletes student)
 * - mode = "force_delete": SUPER_ADMIN override — also deletes payments/receipts/linked LedgerTransactions
 */
export async function cleanupOrDeleteStudentInTx(
  tx: Prisma.TransactionClient,
  params: {
    studentId: string;
    mode: "deactivate" | "permanent" | "force_delete";
    reason?: string;
    actor: { userId: string; email: string; role: string };
    ipAddress: string | null;
  }
) {
  const student = await tx.student.findUnique({
    where: { id: params.studentId },
    include: {
      college: { select: { name: true, code: true } },
      course: { select: { id: true, name: true, code: true, filledSeats: true } },
    },
  });
  if (!student) {
    return { error: "Student not found.", status: 404 as const };
  }

  const counts = await getStudentLinkedCounts(tx, student.id);
  const activeHostelRows = await tx.hostelAllocation.findMany({
    where: { studentId: student.id, isActive: true, bedId: { not: null } },
    select: { bedId: true },
  });
  const bedIdsToFree = activeHostelRows
    .map((h) => h.bedId)
    .filter((x): x is string => Boolean(x));

  if (params.mode === "deactivate") {
    await Promise.all([
      tx.student.update({
        where: { id: student.id },
        data: { status: StudentStatus.WITHDRAWN },
      }),
      tx.hostelAllocation.updateMany({
        where: { studentId: student.id, isActive: true },
        data: {
          isActive: false,
          vacatedAt: new Date(),
          vacateReason: params.reason || "Student marked Withdrawn",
        },
      }),
      ...(bedIdsToFree.length > 0
        ? [
            tx.hostelBed.updateMany({
              where: { id: { in: bedIdsToFree } },
              data: { status: "VACANT" },
            }),
          ]
        : []),
      tx.transportAllocation.updateMany({
        where: { studentId: student.id, isActive: true },
        data: {
          isActive: false,
          cancelledAt: new Date(),
          cancelReason: params.reason || "Student marked Withdrawn",
        },
      }),
      tx.auditLog.create({
        data: {
          collegeId: student.collegeId,
          actorUserId: params.actor.userId,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          module: "STUDENTS",
          action: "DEACTIVATE_WITHDRAW_STUDENT",
          entityType: "Student",
          entityId: student.id,
          oldValue: { status: student.status } as Prisma.InputJsonValue,
          newValue: {
            status: "WITHDRAWN",
            reason: params.reason || "Deactivated via delete dialog",
            freedHostelBeds: counts.activeHostel,
            freedTransportSeats: counts.activeTransport,
          } as Prisma.InputJsonValue,
          ipAddress: params.ipAddress,
        },
      }),
    ]);

    return {
      action: "deactivated" as const,
      enrollmentNo: student.enrollmentNo,
      fullName: student.fullName,
      counts,
    };
  }

  if (params.mode === "permanent" && counts.paidPayments > 0) {
    return {
      error: `Student "${student.fullName}" has ${counts.paidPayments} paid fee receipt(s). Choose "Deactivate / Mark Withdrawn" to preserve financial history, or use "Force Permanent Delete" with a mandatory reason.`,
      status: 409 as const,
      requiresForce: true,
      counts,
    };
  }

  // Delete student's linked LedgerTransactions & Payments cleanly (for unpaid OR force_delete)
  const paymentIds = (
    await tx.payment.findMany({
      where: { studentId: student.id },
      select: { id: true },
    })
  ).map((p) => p.id);

  if (paymentIds.length > 0) {
    await tx.ledgerTransaction.deleteMany({
      where: {
        referenceId: { in: paymentIds },
        referenceType: { in: ["PAYMENT", "PAYMENT_VOID", "PAYMENT_REFUND"] },
      },
    });
  }

  // Free hostel/transport beds/seats, unlink Leads pointing to this studentId, snapshot AuditLog
  const snapshot = {
    studentId: student.id,
    enrollmentNo: student.enrollmentNo,
    fullName: student.fullName,
    email: student.email,
    phone: student.phone,
    collegeName: student.college.name,
    courseName: student.course.name,
    status: student.status,
    mode: params.mode,
    reason: params.reason || null,
    linkedCounts: counts,
    deletedBy: params.actor.email,
    deletedAt: new Date().toISOString(),
  };

  await Promise.all([
    ...(bedIdsToFree.length > 0
      ? [
          tx.hostelBed.updateMany({
            where: { id: { in: bedIdsToFree } },
            data: { status: "VACANT" },
          }),
        ]
      : []),
    tx.hostelAllocation.deleteMany({ where: { studentId: student.id } }),
    tx.transportAllocation.deleteMany({ where: { studentId: student.id } }),
    tx.payment.deleteMany({ where: { studentId: student.id } }),
    tx.studentFeeAssignment.deleteMany({ where: { studentId: student.id } }),
    tx.lead.updateMany({
      where: { approvedStudentId: student.id },
      data: { approvedStudentId: null },
    }),
    tx.auditLog.create({
      data: {
        collegeId: student.collegeId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        module: "STUDENTS",
        action:
          params.mode === "force_delete"
            ? "FORCE_DELETE_STUDENT"
            : "DELETE_STUDENT",
        entityType: "Student",
        entityId: student.id,
        oldValue: snapshot as Prisma.InputJsonValue,
        newValue: { deleted: true, reason: params.reason || null } as Prisma.InputJsonValue,
        ipAddress: params.ipAddress,
      },
    }),
  ]);

  if (student.course.filledSeats > 0) {
    await tx.course.update({
      where: { id: student.course.id },
      data: { filledSeats: { decrement: 1 } },
    });
  }

  await tx.student.delete({ where: { id: student.id } });

  return {
    action: "deleted" as const,
    enrollmentNo: student.enrollmentNo,
    fullName: student.fullName,
    counts,
  };
}
