import { db } from "@/lib/db";
import { parseDbDataUri } from "@/lib/site-settings";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";

export function formatReceiptPaymentMethod(method: string): string {
  switch (method) {
    case "BANK_TRANSFER":
      return "Bank Transfer";
    case "RAZORPAY":
      return "Razorpay Online";
    case "UPI":
      return "UPI";
    case "CHEQUE":
      return "Cheque";
    case "CARD":
      return "Card";
    case "CASH":
      return "Cash";
    default:
      return method;
  }
}

export interface LoadedReceiptData {
  id: string;
  collegeId: string;
  studentId: string;
  receiptNo: string;
  issuedAt: Date;
  collegeName: string;
  collegeCode: string;
  collegeAddress: string;
  collegePhone: string;
  collegeEmail: string;
  studentName: string;
  fatherName: string | null;
  enrollmentNo: string;
  courseName: string;
  sessionLabel: string;
  paymentMethod: string;
  referenceNo: string;
  receivedByName: string | null;
  remarks: string | null;
  status: string;
  voidReason: string | null;
  totalAmount: number;
  totalNetFee: number | undefined;
  totalPaidTillDate: number | undefined;
  remainingBalance: number | undefined;
  isTestMode: boolean;
  allocations: Array<{ label: string; amount: number }>;
  logoUrl: string;
  customLogoSetting: {
    driver: string;
    storageKey: string;
    mimeType: string;
  } | null;
}

export async function loadReceiptData(receiptId: string): Promise<LoadedReceiptData | null> {
  const [receipt, logoSetting] = await Promise.all([
    db.receipt.findUnique({
      where: { id: receiptId },
      include: {
        college: true,
        payment: {
          include: {
            student: {
              include: {
                course: { select: { name: true, code: true } },
                session: { select: { label: true } },
              },
            },
            allocations: {
              orderBy: { id: "asc" },
              include: {
                installment: {
                  include: {
                    assignment: {
                      select: {
                        id: true,
                        title: true,
                        yearNumber: true,
                        yearLabel: true,
                        session: { select: { label: true } },
                        installments: {
                          select: {
                            amountDue: true,
                            lateFine: true,
                            allocations: {
                              select: {
                                amount: true,
                                payment: {
                                  select: {
                                    id: true,
                                    status: true,
                                    paidAt: true,
                                    createdAt: true,
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    db.siteSetting.findUnique({ where: { key: "custom_logo" } }),
  ]);

  if (!receipt) return null;

  const thisPaidTime = (receipt.payment.paidAt ?? receipt.payment.createdAt).getTime();
  const seenAssignmentIds = new Set<string>();
  let totalNetFee = 0;
  let totalPaidTillDate = 0;

  for (const alloc of receipt.payment.allocations) {
    const asg = alloc.installment.assignment;
    if (seenAssignmentIds.has(asg.id)) continue;
    seenAssignmentIds.add(asg.id);
    totalNetFee += asg.installments.reduce(
      (sum, inst) => sum + Number(inst.amountDue) + Number(inst.lateFine),
      0
    );
    totalPaidTillDate += asg.installments.reduce((sum, inst) => {
      return (
        sum +
        inst.allocations.reduce((s, a) => {
          if (a.payment.status !== "CAPTURED") return s;
          const t = (a.payment.paidAt ?? a.payment.createdAt).getTime();
          if (t < thisPaidTime || (t === thisPaidTime && a.payment.id <= receipt.payment.id)) {
            return s + Number(a.amount);
          }
          return s;
        }, 0)
      );
    }, 0);
  }
  const remainingBalance = Math.max(0, Math.round((totalNetFee - totalPaidTillDate) * 100) / 100);
  const addressParts = [
    receipt.college.address?.trim(),
    receipt.college.city?.trim(),
    receipt.college.state?.trim(),
  ].filter(Boolean);

  const receiptYears = Array.from(
    new Set(
      receipt.payment.allocations
        .map((a) => a.installment.assignment.yearLabel)
        .filter((v): v is string => Boolean(v))
    )
  );
  const receiptSessions = Array.from(
    new Set(
      receipt.payment.allocations
        .map((a) => a.installment.assignment.session?.label)
        .filter((v): v is string => Boolean(v))
    )
  );
  const sessionDisplay =
    receiptSessions.length > 0 && receiptYears.length > 0
      ? `${receiptSessions.join("/")} · ${receiptYears.join(", ")}`
      : receiptSessions.length > 0
        ? receiptSessions.join("/")
        : receipt.payment.student.session.label;

  return {
    id: receipt.id,
    collegeId: receipt.collegeId,
    studentId: receipt.payment.studentId,
    receiptNo: receipt.receiptNo,
    issuedAt: receipt.payment.paidAt ?? receipt.issuedAt,
    collegeName: receipt.college.name,
    collegeCode: receipt.college.code,
    collegeAddress: addressParts.join(", "),
    collegePhone: receipt.college.contactPhone,
    collegeEmail: receipt.college.contactEmail,
    studentName: receipt.payment.student.fullName,
    fatherName: receipt.payment.student.guardianName ?? null,
    enrollmentNo: receipt.payment.student.enrollmentNo,
    courseName: `${receipt.payment.student.course.name} (${receipt.payment.student.course.code})`,
    sessionLabel: sessionDisplay,
    paymentMethod: formatReceiptPaymentMethod(receipt.payment.method),
    referenceNo:
      receipt.payment.razorpayPaymentId ??
      receipt.payment.referenceNo ??
      receipt.payment.id.slice(-8).toUpperCase(),
    receivedByName: receipt.payment.receivedByName ?? "Accounts Office",
    remarks: receipt.payment.notes ?? null,
    status: receipt.payment.status,
    voidReason: receipt.payment.voidReason ?? null,
    totalAmount: Number(receipt.payment.amount),
    totalNetFee: seenAssignmentIds.size > 0 ? Math.round(totalNetFee * 100) / 100 : undefined,
    totalPaidTillDate:
      seenAssignmentIds.size > 0 ? Math.round(totalPaidTillDate * 100) / 100 : undefined,
    remainingBalance: seenAssignmentIds.size > 0 ? remainingBalance : undefined,
    isTestMode: receipt.payment.isTestMode,
    allocations: receipt.payment.allocations.map((a) => {
      const asg = a.installment.assignment;
      const yearTag = asg.yearLabel ? ` (${asg.yearLabel})` : "";
      const instTag =
        a.installment.label !== "Flexible Fee Balance" ? ` — ${a.installment.label}` : "";
      return {
        label: `${asg.title}${yearTag}${instTag}`,
        amount: Number(a.amount),
      };
    }),
    logoUrl: logoSetting
      ? `/api/public/media/site-logo?v=${logoSetting.updatedAt.getTime()}`
      : "/logo.svg",
    customLogoSetting: logoSetting
      ? {
          driver: logoSetting.driver || "blob",
          storageKey: logoSetting.value,
          mimeType: logoSetting.mimeType || "image/png",
        }
      : null,
  };
}

/**
 * Loads custom uploaded PNG/JPG logo as a Buffer for PDFKit embedding.
 * Returns null if no custom logo is uploaded, if WebP/SVG (unsupported by PDFKit), or on read error.
 */
export async function loadCustomLogoBufferForPdf(
  setting: LoadedReceiptData["customLogoSetting"]
): Promise<Buffer | null> {
  if (!setting) return null;
  if (setting.mimeType !== "image/png" && setting.mimeType !== "image/jpeg") {
    return null;
  }
  try {
    if (setting.driver === "db") {
      const decoded = parseDbDataUri(setting.storageKey);
      return decoded ? decoded.buffer : null;
    }
    if (setting.driver === "blob") {
      const result = await readPrivateBlobObject(setting.storageKey);
      if (!result || result.statusCode !== 200) return null;
      const chunks: Buffer[] = [];
      const reader = result.stream.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    }
    return await readLocalPrivateObject(setting.storageKey);
  } catch {
    return null;
  }
}
