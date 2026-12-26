export interface PaymentAllocationItem {
  id: string;
  amount: string;
  payment: {
    id: string;
    amount: string;
    method: string;
    status: string;
    referenceNo: string | null;
    notes: string | null;
    isTestMode: boolean;
    receivedByName?: string | null;
    voidedAt?: string | null;
    voidReason?: string | null;
    paidAt: string | null;
    createdAt: string;
    receipt: { id: string; receiptNo: string; issuedAt?: string } | null;
  };
}

export interface InstallmentItem {
  id: string;
  installmentNo: number;
  label: string;
  dueDate: string;
  amountDue: string;
  lateFine: string;
  amountPaid: string;
  status: string;
  allocations: PaymentAllocationItem[];
}

export interface AssignmentRow {
  id: string;
  title: string;
  grossAmount: string;
  discountAmount: string;
  discountReason: string | null;
  netAmount: string;
  college: { id?: string; code: string; name?: string };
  student: {
    id: string;
    enrollmentNo: string;
    fullName: string;
    phone?: string | null;
    guardianName?: string | null;
    collegeId?: string;
    course: { id?: string; code: string; name?: string };
    session: { id?: string; label: string };
  };
  installments: InstallmentItem[];
}

export interface StudentGroup {
  studentId: string;
  student: AssignmentRow["student"];
  college: AssignmentRow["college"];
  assignments: AssignmentRow[];
  totalBilled: number;
  totalPaid: number;
  totalPending: number;
  paymentsCount: number;
  status: "Unpaid" | "Partial" | "Paid";
}

export type PaymentModeOption =
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER"
  | "CHEQUE"
  | "CARD"
  | "RAZORPAY";

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatMethodLabel(method: string): string {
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

export function buildWhatsAppShareUrl(phone: string | null | undefined, message: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function getAssignmentMetrics(a: AssignmentRow) {
  const totalBilled = a.installments.reduce(
    (s, i) => s + Number(i.amountDue) + Number(i.lateFine),
    0
  );
  const totalFine = a.installments.reduce((s, i) => s + Number(i.lateFine), 0);
  const totalPaid = a.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
  const remaining = Math.max(0, Math.round((totalBilled - totalPaid) * 100) / 100);

  const paymentsMap = new Map<
    string,
    {
      paymentId: string;
      amount: number;
      method: string;
      status: string;
      referenceNo: string | null;
      notes: string | null;
      receivedByName: string | null;
      voidReason: string | null;
      paidAt: string;
      receiptId: string | null;
      receiptNo: string | null;
    }
  >();

  for (const inst of a.installments) {
    for (const al of inst.allocations) {
      const existing = paymentsMap.get(al.payment.id);
      if (existing) {
        existing.amount += Number(al.amount);
      } else {
        paymentsMap.set(al.payment.id, {
          paymentId: al.payment.id,
          amount: Number(al.amount),
          method: al.payment.method,
          status: al.payment.status,
          referenceNo: al.payment.referenceNo,
          notes: al.payment.notes,
          receivedByName: al.payment.receivedByName ?? null,
          voidReason: al.payment.voidReason ?? null,
          paidAt: al.payment.paidAt ?? al.payment.createdAt,
          receiptId: al.payment.receipt?.id ?? null,
          receiptNo: al.payment.receipt?.receiptNo ?? null,
        });
      }
    }
  }

  const allHistory = Array.from(paymentsMap.values()).sort(
    (x, y) => new Date(x.paidAt).getTime() - new Date(y.paidAt).getTime()
  );

  let runningPaid = 0;
  const history = allHistory.map((entry, idx) => {
    if (entry.status === "CAPTURED") runningPaid += entry.amount;
    return {
      ...entry,
      seq: idx + 1,
      runningBalance: Math.max(0, Math.round((totalBilled - runningPaid) * 100) / 100),
    };
  });

  const capturedCount = allHistory.filter((p) => p.status === "CAPTURED").length;
  const status: "Unpaid" | "Partial" | "Paid" =
    totalPaid <= 0.01 ? "Unpaid" : remaining <= 0.01 ? "Paid" : "Partial";

  const targetInstallment =
    a.installments.find(
      (i) => Number(i.amountDue) + Number(i.lateFine) - Number(i.amountPaid) > 0.01
    ) ?? a.installments[0] ?? null;

  return {
    totalBilled,
    totalFine,
    totalPaid,
    remaining,
    paymentsCount: capturedCount,
    history,
    status,
    targetInstallment,
    isFlexible: a.installments.length === 1 && a.installments[0]?.label === "Flexible Fee Balance",
  };
}

export function groupAssignmentsByStudent(items: AssignmentRow[]): StudentGroup[] {
  const map = new Map<string, StudentGroup>();
  for (const a of items) {
    const m = getAssignmentMetrics(a);
    let g = map.get(a.student.id);
    if (!g) {
      g = {
        studentId: a.student.id,
        student: a.student,
        college: a.college,
        assignments: [],
        totalBilled: 0,
        totalPaid: 0,
        totalPending: 0,
        paymentsCount: 0,
        status: "Unpaid",
      };
      map.set(a.student.id, g);
    }
    g.assignments.push(a);
    g.totalBilled += m.totalBilled;
    g.totalPaid += m.totalPaid;
    g.totalPending += m.remaining;
    g.paymentsCount += m.paymentsCount;
  }

  return Array.from(map.values())
    .map((g) => ({
      ...g,
      totalBilled: Math.round(g.totalBilled * 100) / 100,
      totalPaid: Math.round(g.totalPaid * 100) / 100,
      totalPending: Math.max(0, Math.round(g.totalPending * 100) / 100),
      status: (g.totalPaid <= 0.01
        ? "Unpaid"
        : g.totalPending <= 0.01
          ? "Paid"
          : "Partial") as StudentGroup["status"],
    }))
    .sort((x, y) => x.student.fullName.localeCompare(y.student.fullName));
}
