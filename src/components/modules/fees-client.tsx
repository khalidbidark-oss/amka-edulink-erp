"use client";

import * as React from "react";
import {
  Plus,
  Search,
  Download,
  IndianRupee,
  CreditCard,
  ReceiptText,
  AlertTriangle,
  CheckCircle2,
  Wallet,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  StatCard,
  TableSkeleton,
} from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

interface PaymentAllocationItem {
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
    paidAt: string | null;
    createdAt: string;
    receipt: { id: string; receiptNo: string; issuedAt?: string } | null;
  };
}

interface InstallmentItem {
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

interface AssignmentRow {
  id: string;
  title: string;
  grossAmount: string;
  discountAmount: string;
  discountReason: string | null;
  netAmount: string;
  college: { code: string };
  student: {
    id: string;
    enrollmentNo: string;
    fullName: string;
    course: { code: string };
    session: { label: string };
  };
  installments: InstallmentItem[];
}

type PaymentModeOption =
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER"
  | "CHEQUE"
  | "CARD"
  | "RAZORPAY";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getAssignmentMetrics(a: AssignmentRow) {
  const totalBilled = a.installments.reduce(
    (s, i) => s + Number(i.amountDue) + Number(i.lateFine),
    0
  );
  const totalFine = a.installments.reduce((s, i) => s + Number(i.lateFine), 0);
  const totalPaid = a.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
  const remaining = Math.max(0, totalBilled - totalPaid);

  const paymentsMap = new Map<
    string,
    {
      paymentId: string;
      amount: number;
      method: string;
      referenceNo: string | null;
      notes: string | null;
      paidAt: string;
      receiptId: string | null;
      receiptNo: string | null;
      label: string;
    }
  >();

  for (const inst of a.installments) {
    for (const al of inst.allocations) {
      if (al.payment.status !== "CAPTURED") continue;
      const existing = paymentsMap.get(al.payment.id);
      if (existing) {
        existing.amount += Number(al.amount);
      } else {
        paymentsMap.set(al.payment.id, {
          paymentId: al.payment.id,
          amount: Number(al.amount),
          method: al.payment.method,
          referenceNo: al.payment.referenceNo,
          notes: al.payment.notes,
          paidAt: al.payment.paidAt ?? al.payment.createdAt,
          receiptId: al.payment.receipt?.id ?? null,
          receiptNo: al.payment.receipt?.receiptNo ?? null,
          label: inst.label,
        });
      }
    }
  }

  const historyAsc = Array.from(paymentsMap.values()).sort((x, y) => {
    const tDiff = new Date(x.paidAt).getTime() - new Date(y.paidAt).getTime();
    return tDiff !== 0 ? tDiff : x.paymentId.localeCompare(y.paymentId);
  });

  let runningPaid = 0;
  const historyWithBalance = historyAsc.map((entry, idx) => {
    runningPaid += entry.amount;
    return {
      ...entry,
      seq: idx + 1,
      runningBalance: Math.max(0, totalBilled - runningPaid),
    };
  });

  const status: "Unpaid" | "Partial" | "Paid" =
    totalPaid <= 0.01 ? "Unpaid" : remaining <= 0.01 ? "Paid" : "Partial";

  // First installment that still has an open balance (for flexible mode there is just 1)
  const targetInstallment =
    a.installments.find(
      (i) => Number(i.amountDue) + Number(i.lateFine) - Number(i.amountPaid) > 0.01
    ) ?? a.installments[0] ?? null;

  return {
    totalBilled,
    totalFine,
    totalPaid,
    remaining,
    paymentsCount: historyAsc.length,
    history: historyWithBalance,
    status,
    targetInstallment,
    isFlexible: a.installments.length === 1 && a.installments[0]?.label === "Flexible Fee Balance",
  };
}

function formatMethodLabel(method: string): string {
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

export function FeesClient({
  role,
  canManage,
  canPay,
  canExport,
}: {
  role: UserRole;
  canManage: boolean;
  canPay: boolean;
  canExport: boolean;
}) {
  const [tab, setTab] = React.useState<"assignments" | "heads">("assignments");
  const [items, setItems] = React.useState<AssignmentRow[]>([]);
  const [heads, setHeads] = React.useState<
    Array<{ id: string; code: string; name: string; isRecurring: boolean; college: { code: string } }>
  >([]);
  const [students, setStudents] = React.useState<
    Array<{ id: string; fullName: string; enrollmentNo: string }>
  >([]);
  const [summary, setSummary] = React.useState({
    totalBilled: 0,
    totalCollected: 0,
    totalPending: 0,
  });
  const [search, setSearch] = React.useState("");
  const [duesOnly, setDuesOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [assignModal, setAssignModal] = React.useState(false);
  const [headModal, setHeadModal] = React.useState(false);
  const [collectTarget, setCollectTarget] = React.useState<{
    assignment: AssignmentRow;
    inst: InstallmentItem;
  } | null>(null);
  const [ledgerTarget, setLedgerTarget] = React.useState<AssignmentRow | null>(null);

  const [payAmount, setPayAmount] = React.useState("");
  const [payDate, setPayDate] = React.useState(todayIsoDate());
  const [payMethod, setPayMethod] = React.useState<PaymentModeOption>("CASH");
  const [payRef, setPayRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");
  const [payError, setPayError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [assignForm, setAssignForm] = React.useState({
    studentId: "",
    title: "Annual Tuition Fee 2025-26",
    grossAmount: "",
    discountAmount: "0",
    discountReason: "",
    paymentType: "FLEXIBLE" as "FLEXIBLE" | "FIXED",
    installmentsCount: "2",
    firstDueDate: "",
  });
  const [headForm, setHeadForm] = React.useState({ name: "", code: "", isRecurring: true });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        ...(search ? { search } : {}),
        ...(duesOnly ? { duesOnly: "true" } : {}),
      });
      const [aRes, hRes] = await Promise.all([
        fetch(`/api/fees/assignments?${qs}`),
        fetch("/api/fees/heads"),
      ]);
      const aJson = await aRes.json();
      if (!aRes.ok) throw new Error(aJson.error || "Failed to load fees");
      const freshItems: AssignmentRow[] = aJson.data ?? [];
      setItems(freshItems);
      setSummary(aJson.summary ?? { totalBilled: 0, totalCollected: 0, totalPending: 0 });
      setTotal(aJson.pagination.total);
      setTotalPages(aJson.pagination.totalPages);

      // Keep open ledger modal synced after payment / fine updates
      setLedgerTarget((prev) =>
        prev ? freshItems.find((row) => row.id === prev.id) ?? prev : null
      );

      const hJson = await hRes.json();
      if (hRes.ok) setHeads(hJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [page, search, duesOnly]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (!canManage) return;
    fetch("/api/students?limit=100")
      .then((r) => r.json())
      .then((j) => setStudents(j.data ?? []))
      .catch(() => undefined);
  }, [canManage]);

  const grossNum = Number(assignForm.grossAmount) || 0;
  const discountNum = Number(assignForm.discountAmount) || 0;
  const netPayablePreview = Math.max(0, grossNum - discountNum);

  async function submitAssign(e: React.FormEvent) {
    e.preventDefault();
    if (discountNum > grossNum) {
      toast.error("Discount cannot exceed gross fee amount.");
      return;
    }
    if (assignForm.paymentType === "FIXED" && !assignForm.firstDueDate) {
      toast.error("First Due Date is required for Fixed Installments.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/fees/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: assignForm.studentId,
          title: assignForm.title,
          grossAmount: grossNum,
          discountAmount: discountNum,
          discountReason: assignForm.discountReason,
          paymentType: assignForm.paymentType,
          installmentsCount:
            assignForm.paymentType === "FIXED"
              ? Number(assignForm.installmentsCount) || 2
              : 1,
          firstDueDate: assignForm.firstDueDate || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Assignment failed");
        return;
      }
      toast.success(
        assignForm.paymentType === "FLEXIBLE"
          ? "Flexible fee assigned! You can now collect any partial payments."
          : "Student fee assigned & installments generated."
      );
      setAssignModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitHead(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/fees/heads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(headForm),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create fee head");
        return;
      }
      toast.success("Fee head created");
      setHeadModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function applyFine(inst: InstallmentItem) {
    const raw = prompt(
      `Enter late fine amount (INR) for ${inst.label}:`,
      inst.lateFine || "500"
    );
    if (raw === null) return;
    const fine = Number(raw);
    if (!Number.isFinite(fine) || fine < 0) {
      toast.error("Invalid amount");
      return;
    }
    const res = await fetch(`/api/fees/installments/${inst.id}/fine`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lateFine: fine, reason: "Updated via Fees desk" }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Failed to update fine");
      return;
    }
    toast.success("Late fine updated & audit logged");
    load();
  }

  function openCollectModal(assignment: AssignmentRow, inst?: InstallmentItem | null) {
    const m = getAssignmentMetrics(assignment);
    const chosen = inst ?? m.targetInstallment;
    if (!chosen) return;
    setCollectTarget({ assignment, inst: chosen });
    setPayAmount("");
    setPayDate(todayIsoDate());
    setPayMethod(canManage && role !== "STUDENT" ? "CASH" : "RAZORPAY");
    setPayRef("");
    setPayNotes("");
    setPayError(null);
  }

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!collectTarget) return;
    setPayError(null);

    const amt = Number(payAmount);
    const instTotal =
      Number(collectTarget.inst.amountDue) + Number(collectTarget.inst.lateFine);
    const instRemaining = Math.max(0, instTotal - Number(collectTarget.inst.amountPaid));

    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError("Please enter a positive amount greater than ₹0.");
      return;
    }
    if (amt > instRemaining + 0.01) {
      setPayError(
        `Amount cannot exceed remaining balance (${formatINR(instRemaining)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      if (payMethod === "RAZORPAY") {
        const orderRes = await fetch("/api/payments/razorpay/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            installmentId: collectTarget.inst.id,
            amount: amt,
          }),
        });
        const order = await orderRes.json();
        if (!orderRes.ok) {
          setPayError(order.error || "Could not create order");
          return;
        }
        if (order.testSimulation) {
          const verifyRes = await fetch("/api/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              paymentId: order.paymentId,
              razorpayOrderId: order.orderId,
              razorpayPaymentId: order.testSimulation.razorpayPaymentId,
              razorpaySignature: order.testSimulation.razorpaySignature,
            }),
          });
          const vJson = await verifyRes.json();
          if (!verifyRes.ok) {
            setPayError(vJson.error || "Verification failed");
            return;
          }
          toast.success(`Test payment captured! Receipt ${vJson.receiptNo} ready.`, {
            action: {
              label: "Open PDF",
              onClick: () => window.open(vJson.receiptPdfUrl, "_blank", "noopener"),
            },
          });
          setCollectTarget(null);
          load();
          return;
        }
        toast.info("Razorpay order created. Complete payment in Checkout modal.");
        return;
      }

      const res = await fetch("/api/payments/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          installmentId: collectTarget.inst.id,
          amount: amt,
          method: payMethod,
          paidAt: payDate,
          referenceNo: payRef,
          notes: payNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPayError(json.error || "Payment failed");
        return;
      }
      toast.success(
        `Payment saved! Receipt ${json.receiptNo} generated. Balance: ${formatINR(json.remainingBalance)}`,
        {
          action: {
            label: "Download PDF",
            onClick: () => window.open(json.receiptPdfUrl, "_blank", "noopener"),
          },
        }
      );
      setCollectTarget(null);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  const collectMetrics = collectTarget
    ? (() => {
        const instDue =
          Number(collectTarget.inst.amountDue) + Number(collectTarget.inst.lateFine);
        const instPaid = Number(collectTarget.inst.amountPaid);
        return {
          net: instDue,
          paid: instPaid,
          remaining: Math.max(0, instDue - instPaid),
        };
      })()
    : null;

  const ledgerMetrics = ledgerTarget ? getAssignmentMetrics(ledgerTarget) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fees, Payments &amp; Receipts
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "STUDENT"
              ? "View your fee balance, pay any partial or full amount online, and download PDF receipts."
              : "Assign flexible open-balance fees, collect unlimited partial payments, track ledgers, and issue receipts."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href="/api/exports/dues">
              <Button variant="outline">
                <Download className="h-4 w-4" /> Dues Excel
              </Button>
            </a>
          )}
          {canManage && (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setHeadForm({ name: "", code: "", isRecurring: true });
                  setHeadModal(true);
                }}
              >
                <Plus className="h-4 w-4" /> Fee Head
              </Button>
              <Button
                onClick={() => {
                  setAssignForm({
                    studentId: students[0]?.id ?? "",
                    title: "Annual Tuition Fee 2025-26",
                    grossAmount: "",
                    discountAmount: "0",
                    discountReason: "",
                    paymentType: "FLEXIBLE",
                    installmentsCount: "2",
                    firstDueDate: "",
                  });
                  setAssignModal(true);
                }}
              >
                <Plus className="h-4 w-4" /> Assign Fee
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Billed"
          value={formatINR(summary.totalBilled)}
          hint="Incl. late fines"
          icon={<IndianRupee className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Total Collected"
          value={formatINR(summary.totalCollected)}
          hint="Auto-posted to accounts"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Pending Dues"
          value={formatINR(summary.totalPending)}
          hint="Open student balances"
          icon={<Wallet className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <Button
          variant={tab === "assignments" ? "default" : "ghost"}
          size="sm"
          onClick={() => setTab("assignments")}
        >
          Student Fees &amp; Payments
        </Button>
        <Button
          variant={tab === "heads" ? "default" : "ghost"}
          size="sm"
          onClick={() => setTab("heads")}
        >
          Fee Heads ({heads.length})
        </Button>
      </div>

      <Card>
        {tab === "heads" ? (
          heads.length === 0 ? (
            <EmptyState
              title="No fee heads configured"
              description="Add fee heads like Tuition, Admission, Lab, or Exam Fee."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 font-medium">Name</th>
                    <th className="px-5 py-3 font-medium">Code</th>
                    <th className="px-5 py-3 font-medium">College</th>
                    <th className="px-5 py-3 font-medium">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {heads.map((h) => (
                    <tr key={h.id}>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{h.name}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{h.code}</td>
                      <td className="px-5 py-3.5">
                        <Badge variant="info">{h.college.code}</Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="muted">
                          {h.isRecurring ? "Recurring" : "One-Time"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 border-b border-slate-100 p-4">
              {role !== "STUDENT" && (
                <div className="relative flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Search student name, enrollment no..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="pl-9"
                  />
                </div>
              )}
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={duesOnly}
                  onChange={(e) => {
                    setDuesOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded"
                />
                Show pending dues only
              </label>
            </div>

            {loading ? (
              <TableSkeleton rows={4} cols={7} />
            ) : items.length === 0 ? (
              <EmptyState
                title="No fee assignments found"
                description="Click 'Assign Fee' to assign a flexible fee balance to an enrolled student."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3 font-medium">Student</th>
                      <th className="px-5 py-3 font-medium">Fee Title</th>
                      <th className="px-5 py-3 font-medium text-right">Net Fee</th>
                      <th className="px-5 py-3 font-medium text-right">Total Paid</th>
                      <th className="px-5 py-3 font-medium text-right">Pending Balance</th>
                      <th className="px-5 py-3 font-medium text-center">Payments</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((a) => {
                      const m = getAssignmentMetrics(a);
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-slate-900">
                              {a.student.fullName}
                            </p>
                            <p className="font-mono text-xs text-blue-700">
                              {a.student.enrollmentNo}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {a.college.code} · {a.student.course.code}
                            </p>
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900">{a.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {m.isFlexible
                                ? "Flexible Partial Payments"
                                : `${a.installments.length} Fixed Installments`}
                            </p>
                            {Number(a.discountAmount) > 0 && (
                              <p className="text-[11px] text-emerald-700">
                                Discount: {formatINR(a.discountAmount)}
                              </p>
                            )}
                            {m.totalFine > 0 && (
                              <p className="text-[11px] text-red-600">
                                Late Fine: {formatINR(m.totalFine)}
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-slate-900">
                            {formatINR(m.totalBilled)}
                          </td>
                          <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-emerald-700">
                            {formatINR(m.totalPaid)}
                          </td>
                          <td className="px-5 py-3.5 text-right tabular-nums font-bold text-amber-700">
                            {formatINR(m.remaining)}
                          </td>
                          <td className="px-5 py-3.5 text-center text-xs font-medium text-slate-600">
                            {m.paymentsCount} {m.paymentsCount === 1 ? "payment" : "payments"}
                          </td>
                          <td className="px-5 py-3.5">
                            <Badge
                              variant={
                                m.status === "Paid"
                                  ? "success"
                                  : m.status === "Partial"
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {m.status}
                            </Badge>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {(canPay || canManage) && (
                                <Button
                                  size="sm"
                                  disabled={m.remaining <= 0.01}
                                  onClick={() => openCollectModal(a)}
                                >
                                  <CreditCard className="h-3.5 w-3.5" />+ Collect Payment
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setLedgerTarget(a)}
                              >
                                <History className="h-3.5 w-3.5" />
                                View Ledger / Receipts
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationBar
              page={page}
              totalPages={totalPages}
              total={total}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {/* Assign Fee to Student Modal (Flexible Partial Payment DEFAULT) */}
      <Modal
        open={assignModal}
        onClose={() => setAssignModal(false)}
        title="Assign Fee to Student"
        description="Use Flexible Partial Payments to allow unlimited random part payments until fully paid."
        size="lg"
      >
        <form onSubmit={submitAssign} className="space-y-4">
          <div>
            <Label>Student *</Label>
            <Select
              value={assignForm.studentId}
              onChange={(e) => setAssignForm({ ...assignForm, studentId: e.target.value })}
              required
            >
              <option value="">Select enrolled student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.enrollmentNo})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Fee Title *</Label>
            <Input
              value={assignForm.title}
              onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })}
              placeholder="e.g. Annual Tuition Fee 2025-26"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Gross Amount (INR) *</Label>
              <Input
                type="number"
                min={1}
                step="0.01"
                placeholder="e.g. 85000"
                value={assignForm.grossAmount}
                onChange={(e) => setAssignForm({ ...assignForm, grossAmount: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Discount (INR)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={assignForm.discountAmount}
                onChange={(e) =>
                  setAssignForm({ ...assignForm, discountAmount: e.target.value })
                }
              />
            </div>
            <div>
              <Label>Net Payable (INR)</Label>
              <Input
                value={formatINR(netPayablePreview)}
                readOnly
                disabled
                className="bg-emerald-50 border-emerald-200 font-bold text-emerald-900 cursor-not-allowed"
              />
            </div>
          </div>

          {/* Payment Type Radio / Toggle */}
          <div className="space-y-2">
            <Label>Payment Type</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  assignForm.paymentType === "FLEXIBLE"
                    ? "border-blue-600 bg-blue-50/70"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="paymentType"
                  checked={assignForm.paymentType === "FLEXIBLE"}
                  onChange={() => setAssignForm({ ...assignForm, paymentType: "FLEXIBLE" })}
                  className="mt-1"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Flexible Partial Payments (Recommended)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Accept any random partial amount (3, 4, 5+ payments) until ₹0 balance.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  assignForm.paymentType === "FIXED"
                    ? "border-blue-600 bg-blue-50/70"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="paymentType"
                  checked={assignForm.paymentType === "FIXED"}
                  onChange={() => setAssignForm({ ...assignForm, paymentType: "FIXED" })}
                  className="mt-1"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Fixed Installments (Optional)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Split into equal scheduled installments spaced every 3 months.
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {assignForm.paymentType === "FIXED" && (
              <div>
                <Label>Installments Count *</Label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  value={assignForm.installmentsCount}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, installmentsCount: e.target.value })
                  }
                  required
                />
              </div>
            )}
            <div className={assignForm.paymentType === "FLEXIBLE" ? "sm:col-span-2" : ""}>
              <Label>
                {assignForm.paymentType === "FLEXIBLE"
                  ? "Overall Final Due Date (Optional)"
                  : "First Due Date *"}
              </Label>
              <Input
                type="date"
                value={assignForm.firstDueDate}
                onChange={(e) =>
                  setAssignForm({ ...assignForm, firstDueDate: e.target.value })
                }
                required={assignForm.paymentType === "FIXED"}
              />
            </div>
          </div>

          <div>
            <Label>Discount Reason (Optional)</Label>
            <Input
              value={assignForm.discountReason}
              onChange={(e) =>
                setAssignForm({ ...assignForm, discountReason: e.target.value })
              }
              placeholder="Merit scholarship / sibling discount"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAssignModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Assigning..."
                : assignForm.paymentType === "FLEXIBLE"
                  ? "Assign Fee"
                  : "Assign & Split"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Fee Head Modal */}
      <Modal open={headModal} onClose={() => setHeadModal(false)} title="Add Fee Head">
        <form onSubmit={submitHead} className="space-y-4">
          <div>
            <Label>Fee Head Name *</Label>
            <Input
              value={headForm.name}
              onChange={(e) => setHeadForm({ ...headForm, name: e.target.value })}
              placeholder="Hostel Fee"
              required
            />
          </div>
          <div>
            <Label>Code *</Label>
            <Input
              value={headForm.code}
              onChange={(e) =>
                setHeadForm({ ...headForm, code: e.target.value.toUpperCase() })
              }
              placeholder="HOSTEL"
              required
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={headForm.isRecurring}
              onChange={(e) =>
                setHeadForm({ ...headForm, isRecurring: e.target.checked })
              }
              className="h-4 w-4 rounded"
            />
            Recurring fee head
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setHeadModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Fee Head"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* + Collect Partial Payment Modal */}
      <Modal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={`Collect Payment — ${collectTarget?.assignment.student.fullName ?? ""}`}
        description={
          collectTarget
            ? `${collectTarget.assignment.title} (${collectTarget.assignment.student.enrollmentNo})`
            : ""
        }
        size="lg"
      >
        {collectTarget && collectMetrics && (
          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            {/* Live Summary Bar */}
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Net Fee
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                  {formatINR(collectMetrics.net)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                  Paid Till Now
                </p>
                <p className="mt-0.5 text-sm font-bold text-emerald-700 tabular-nums">
                  {formatINR(collectMetrics.paid)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                  Remaining Balance
                </p>
                <p className="mt-0.5 text-sm font-bold text-amber-700 tabular-nums">
                  {formatINR(collectMetrics.remaining)}
                </p>
              </div>
            </div>

            {payError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {payError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Amount Received Now (INR) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={collectMetrics.remaining}
                  placeholder={`Any amount up to ${collectMetrics.remaining.toFixed(2)}`}
                  value={payAmount}
                  onChange={(e) => {
                    setPayAmount(e.target.value);
                    setPayError(null);
                  }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setPayAmount(String(collectMetrics.remaining))}
                  className="mt-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Fill full remaining balance ({formatINR(collectMetrics.remaining)})
                </button>
              </div>

              <div>
                <Label>Payment Date *</Label>
                <Input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label>Payment Mode *</Label>
                <Select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentModeOption)}
                >
                  {canManage && (
                    <>
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="CARD">Card</option>
                    </>
                  )}
                  <option value="RAZORPAY">Razorpay Online (Test Mode / Live)</option>
                </Select>
              </div>

              <div>
                <Label>Transaction / Reference No. (Optional)</Label>
                <Input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="UTR / Cheque / Card ref"
                />
              </div>
            </div>

            <div>
              <Label>Remarks / Note (Optional)</Label>
              <Input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="e.g. 2nd part payment received at office counter"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCollectTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : "Save Payment & Generate Receipt"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* View Ledger / Receipts Modal */}
      <Modal
        open={Boolean(ledgerTarget)}
        onClose={() => setLedgerTarget(null)}
        title={`Payment Ledger & Receipts — ${ledgerTarget?.student.fullName ?? ""}`}
        description={
          ledgerTarget
            ? `${ledgerTarget.title} · ${ledgerTarget.student.enrollmentNo}`
            : ""
        }
        size="xl"
      >
        {ledgerTarget && ledgerMetrics && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-500">Net Fee</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">
                  {formatINR(ledgerMetrics.totalBilled)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-emerald-700">Total Paid</p>
                <p className="text-sm font-bold text-emerald-700 tabular-nums">
                  {formatINR(ledgerMetrics.totalPaid)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-amber-700">Balance</p>
                <p className="text-sm font-bold text-amber-700 tabular-nums">
                  {formatINR(ledgerMetrics.remaining)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-500">Status</p>
                <div className="mt-0.5">
                  <Badge
                    variant={
                      ledgerMetrics.status === "Paid"
                        ? "success"
                        : ledgerMetrics.status === "Partial"
                          ? "warning"
                          : "danger"
                    }
                  >
                    {ledgerMetrics.status} ({ledgerMetrics.paymentsCount})
                  </Badge>
                </div>
              </div>
            </div>

            {/* Chronological Partial Payment History */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Partial Payment History ({ledgerMetrics.history.length})
              </h3>
              {ledgerMetrics.history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  No payments recorded yet for this student fee.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">#</th>
                        <th className="px-3.5 py-2.5 font-semibold">Date</th>
                        <th className="px-3.5 py-2.5 font-semibold">Mode / Ref</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Amount Paid</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Balance After</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ledgerMetrics.history.map((p) => (
                        <tr key={p.paymentId} className="hover:bg-slate-50/60">
                          <td className="px-3.5 py-2.5 font-semibold text-slate-700">
                            Payment #{p.seq}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                            {formatDate(p.paidAt)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <p className="font-medium text-slate-800">
                              {formatMethodLabel(p.method)}
                              {p.referenceNo ? ` · ${p.referenceNo}` : ""}
                            </p>
                            {p.notes && (
                              <p className="text-[11px] text-slate-500">{p.notes}</p>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                            {formatINR(p.amount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            {formatINR(p.runningBalance)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            {p.receiptId ? (
                              <a
                                href={`/api/pdf/receipts/${p.receiptId}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Button variant="outline" size="sm">
                                  <ReceiptText className="h-3.5 w-3.5" />
                                  Download Receipt PDF
                                </Button>
                              </a>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Installment / Fine controls (preserved for backward compatibility) */}
            {ledgerTarget.installments.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  {ledgerMetrics.isFlexible ? "Open Balance Controls" : "Installment Schedule"}
                </h3>
                <div className="space-y-2">
                  {ledgerTarget.installments.map((inst) => {
                    const instDue = Number(inst.amountDue) + Number(inst.lateFine);
                    const instBal = Math.max(0, instDue - Number(inst.amountPaid));
                    return (
                      <div
                        key={inst.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-800">{inst.label}</span>
                          <span className="ml-2 text-slate-500">
                            Due: {formatDate(inst.dueDate)}
                          </span>
                          <span className="ml-2 tabular-nums">
                            Paid {formatINR(inst.amountPaid)} / {formatINR(instDue)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canManage && instBal > 0.01 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => applyFine(inst)}
                            >
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                              Fine
                            </Button>
                          )}
                          {(canPay || canManage) && instBal > 0.01 && (
                            <Button
                              size="sm"
                              onClick={() => openCollectModal(ledgerTarget, inst)}
                            >
                              <CreditCard className="h-3.5 w-3.5" />+ Pay
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              {(canPay || canManage) && ledgerMetrics.remaining > 0.01 && (
                <Button onClick={() => openCollectModal(ledgerTarget)}>
                  <CreditCard className="h-3.5 w-3.5" />+ Collect Payment
                </Button>
              )}
              <Button variant="outline" onClick={() => setLedgerTarget(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
