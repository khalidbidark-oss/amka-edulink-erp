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

interface InstallmentItem {
  id: string;
  installmentNo: number;
  label: string;
  dueDate: string;
  amountDue: string;
  lateFine: string;
  amountPaid: string;
  status: string;
  allocations: Array<{
    payment: {
      id: string;
      method: string;
      isTestMode: boolean;
      receipt: { id: string; receiptNo: string } | null;
    };
  }>;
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
  const [heads, setHeads] = React.useState<Array<{ id: string; code: string; name: string; isRecurring: boolean; college: { code: string } }>>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string }>>([]);
  const [summary, setSummary] = React.useState({ totalBilled: 0, totalCollected: 0, totalPending: 0 });
  const [search, setSearch] = React.useState("");
  const [duesOnly, setDuesOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [assignModal, setAssignModal] = React.useState(false);
  const [headModal, setHeadModal] = React.useState(false);
  const [payInst, setPayInst] = React.useState<{ inst: InstallmentItem; studentName: string } | null>(null);
  const [payAmount, setPayAmount] = React.useState("");
  const [payMethod, setPayMethod] = React.useState<"RAZORPAY" | "CASH" | "BANK_TRANSFER" | "UPI" | "CHEQUE">("RAZORPAY");
  const [payRef, setPayRef] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const [assignForm, setAssignForm] = React.useState({
    studentId: "", title: "Annual Tuition Fee (2026-27)", grossAmount: "75000", discountAmount: "0", discountReason: "", installmentsCount: "2", firstDueDate: "2026-08-15",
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
      setItems(aJson.data ?? []);
      setSummary(aJson.summary ?? { totalBilled: 0, totalCollected: 0, totalPending: 0 });
      setTotal(aJson.pagination.total);
      setTotalPages(aJson.pagination.totalPages);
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

  async function submitAssign(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/fees/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...assignForm,
          grossAmount: Number(assignForm.grossAmount),
          discountAmount: Number(assignForm.discountAmount),
          installmentsCount: Number(assignForm.installmentsCount),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Assignment failed"); return; }
      toast.success("Student fee assigned & installments generated");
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
      if (!res.ok) { toast.error(json.error || "Could not create fee head"); return; }
      toast.success("Fee head created");
      setHeadModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function applyFine(inst: InstallmentItem) {
    const raw = prompt(`Enter late fine amount (INR) for ${inst.label}:`, inst.lateFine || "500");
    if (raw === null) return;
    const fine = Number(raw);
    if (!Number.isFinite(fine) || fine < 0) { toast.error("Invalid amount"); return; }
    const res = await fetch(`/api/fees/installments/${inst.id}/fine`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lateFine: fine, reason: "Updated via Fees desk" }),
    });
    const json = await res.json();
    if (!res.ok) { toast.error(json.error || "Failed to update fine"); return; }
    toast.success("Late fine updated & audit logged");
    load();
  }

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payInst) return;
    setSubmitting(true);
    try {
      if (payMethod === "RAZORPAY") {
        // 1. Create server order
        const orderRes = await fetch("/api/payments/razorpay/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ installmentId: payInst.inst.id, amount: Number(payAmount) }),
        });
        const order = await orderRes.json();
        if (!orderRes.ok) { toast.error(order.error || "Could not create order"); return; }

        if (order.testSimulation) {
          // Safe test-mode HMAC-verified round trip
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
          if (!verifyRes.ok) { toast.error(vJson.error || "Verification failed"); return; }
          toast.success(`Test payment captured! Receipt ${vJson.receiptNo} ready.`);
          setPayInst(null);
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
          installmentId: payInst.inst.id,
          amount: Number(payAmount),
          method: payMethod,
          referenceNo: payRef,
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Payment failed"); return; }
      toast.success(`Payment recorded! Receipt ${json.receiptNo} generated.`);
      setPayInst(null);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fees, Payments &amp; Receipts
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "STUDENT"
              ? "View installments, pay online via Razorpay (Test Mode), and download PDF receipts."
              : "Manage fee heads, student installments, discounts, late fines, Razorpay payments, and dues."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href="/api/exports/dues">
              <Button variant="outline"><Download className="h-4 w-4" /> Dues Excel</Button>
            </a>
          )}
          {canManage && (
            <>
              <Button variant="outline" onClick={() => { setHeadForm({ name: "", code: "", isRecurring: true }); setHeadModal(true); }}>
                <Plus className="h-4 w-4" /> Fee Head
              </Button>
              <Button onClick={() => { setAssignForm({ ...assignForm, studentId: students[0]?.id ?? "" }); setAssignModal(true); }}>
                <Plus className="h-4 w-4" /> Assign Fee
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total Billed" value={formatINR(summary.totalBilled)} hint="Incl. late fines" icon={<IndianRupee className="h-5 w-5" />} accent="blue" />
        <StatCard label="Collected" value={formatINR(summary.totalCollected)} hint="Auto-posted to accounts" icon={<CheckCircle2 className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Pending Dues" value={formatINR(summary.totalPending)} hint="Open installment balances" icon={<Wallet className="h-5 w-5" />} accent="amber" />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "assignments" ? "default" : "ghost"} size="sm" onClick={() => setTab("assignments")}>
          Student Fees &amp; Installments
        </Button>
        <Button variant={tab === "heads" ? "default" : "ghost"} size="sm" onClick={() => setTab("heads")}>
          Fee Heads ({heads.length})
        </Button>
      </div>

      <Card>
        {tab === "heads" ? (
          heads.length === 0 ? (
            <EmptyState title="No fee heads configured" description="Add fee heads like Tuition, Admission, Lab, or Exam Fee." />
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
                      <td className="px-5 py-3.5"><Badge variant="info">{h.college.code}</Badge></td>
                      <td className="px-5 py-3.5"><Badge variant="muted">{h.isRecurring ? "Recurring" : "One-Time"}</Badge></td>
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
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    className="pl-9"
                  />
                </div>
              )}
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                <input type="checkbox" checked={duesOnly} onChange={(e) => { setDuesOnly(e.target.checked); setPage(1); }} className="h-4 w-4 rounded" />
                Show pending dues only
              </label>
            </div>

            {loading ? (
              <TableSkeleton rows={4} cols={5} />
            ) : items.length === 0 ? (
              <EmptyState title="No fee assignments found" description="Assign a fee plan to an enrolled student to generate installments." />
            ) : (
              <div className="divide-y divide-slate-200">
                {items.map((a) => (
                  <div key={a.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {a.student.fullName}{" "}
                          <span className="font-mono text-xs text-blue-700">({a.student.enrollmentNo})</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {a.title} · {a.college.code} · {a.student.course.code} ({a.student.session.label})
                        </p>
                      </div>
                      <div className="text-right text-xs tabular-nums">
                        <p className="font-bold text-slate-900">Net: {formatINR(a.netAmount)}</p>
                        {Number(a.discountAmount) > 0 && (
                          <p className="text-emerald-700">Discount: {formatINR(a.discountAmount)} ({a.discountReason ?? "Applied"})</p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {a.installments.map((inst) => {
                        const totalDue = Number(inst.amountDue) + Number(inst.lateFine);
                        const balance = Math.max(0, totalDue - Number(inst.amountPaid));
                        const receipt = inst.allocations.find((al) => al.payment.receipt)?.payment.receipt;
                        return (
                          <div key={inst.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-slate-800">{inst.label}</p>
                                <p className="text-slate-500">Due: {formatDate(inst.dueDate)}</p>
                              </div>
                              <Badge variant={inst.status === "PAID" ? "success" : inst.status === "OVERDUE" ? "danger" : "warning"}>
                                {inst.status}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                              <span>
                                Paid: <strong>{formatINR(inst.amountPaid)}</strong> / {formatINR(totalDue)}
                                {Number(inst.lateFine) > 0 && <span className="text-red-600 ml-1">(Fine: {formatINR(inst.lateFine)})</span>}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {receipt && (
                                  <a href={`/api/pdf/receipts/${receipt.id}`} target="_blank" rel="noreferrer">
                                    <Button variant="outline" size="sm">
                                      <ReceiptText className="h-3.5 w-3.5" /> PDF
                                    </Button>
                                  </a>
                                )}
                                {canManage && balance > 0 && (
                                  <Button variant="ghost" size="sm" onClick={() => applyFine(inst)}>
                                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Fine
                                  </Button>
                                )}
                                {(canPay || canManage) && balance > 0 && (
                                  <Button
                                    size="sm"
                                    onClick={() => {
                                      setPayInst({ inst, studentName: a.student.fullName });
                                      setPayAmount(String(balance));
                                      setPayMethod(canManage && role !== "STUDENT" ? "CASH" : "RAZORPAY");
                                      setPayRef("");
                                    }}
                                  >
                                    <CreditCard className="h-3.5 w-3.5" /> Pay {formatINR(balance)}
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
          </>
        )}
      </Card>

      {/* Assign Fee Modal */}
      <Modal open={assignModal} onClose={() => setAssignModal(false)} title="Assign Fee Plan to Student">
        <form onSubmit={submitAssign} className="space-y-4">
          <div>
            <Label>Student *</Label>
            <Select value={assignForm.studentId} onChange={(e) => setAssignForm({ ...assignForm, studentId: e.target.value })} required>
              <option value="">Select enrolled student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo})</option>
              ))}
            </Select>
          </div>
          <div><Label>Fee Title *</Label><Input value={assignForm.title} onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Gross Amount (INR) *</Label><Input type="number" min={1} value={assignForm.grossAmount} onChange={(e) => setAssignForm({ ...assignForm, grossAmount: e.target.value })} required /></div>
            <div><Label>Discount (INR)</Label><Input type="number" min={0} value={assignForm.discountAmount} onChange={(e) => setAssignForm({ ...assignForm, discountAmount: e.target.value })} /></div>
            <div><Label>Installments</Label><Input type="number" min={1} max={24} value={assignForm.installmentsCount} onChange={(e) => setAssignForm({ ...assignForm, installmentsCount: e.target.value })} required /></div>
            <div><Label>First Due Date *</Label><Input type="date" value={assignForm.firstDueDate} onChange={(e) => setAssignForm({ ...assignForm, firstDueDate: e.target.value })} required /></div>
          </div>
          <div><Label>Discount Reason</Label><Input value={assignForm.discountReason} onChange={(e) => setAssignForm({ ...assignForm, discountReason: e.target.value })} placeholder="Merit scholarship / sibling discount" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Assigning..." : "Assign & Split"}</Button>
          </div>
        </form>
      </Modal>

      {/* Fee Head Modal */}
      <Modal open={headModal} onClose={() => setHeadModal(false)} title="Add Fee Head">
        <form onSubmit={submitHead} className="space-y-4">
          <div><Label>Fee Head Name *</Label><Input value={headForm.name} onChange={(e) => setHeadForm({ ...headForm, name: e.target.value })} placeholder="Hostel Fee" required /></div>
          <div><Label>Code *</Label><Input value={headForm.code} onChange={(e) => setHeadForm({ ...headForm, code: e.target.value.toUpperCase() })} placeholder="HOSTEL" required /></div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={headForm.isRecurring} onChange={(e) => setHeadForm({ ...headForm, isRecurring: e.target.checked })} className="h-4 w-4 rounded" />
            Recurring fee head
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setHeadModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Fee Head"}</Button>
          </div>
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal open={Boolean(payInst)} onClose={() => setPayInst(null)} title={`Collect Payment — ${payInst?.studentName ?? ""}`} description="Razorpay runs in safe test mode until RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET are added to .env.">
        <form onSubmit={handlePaymentSubmit} className="space-y-4">
          <div><Label>Amount (INR) *</Label><Input type="number" step="0.01" min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required /></div>
          <div>
            <Label>Payment Method *</Label>
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
              <option value="RAZORPAY">Razorpay Online (Test Mode / Live)</option>
              {canManage && (
                <>
                  <option value="CASH">Cash (Counter)</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
                  <option value="CHEQUE">Cheque</option>
                </>
              )}
            </Select>
          </div>
          {payMethod !== "RAZORPAY" && (
            <div><Label>Reference / Cheque No</Label><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional" /></div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayInst(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Processing..." : payMethod === "RAZORPAY" ? "Pay & Verify Signature" : "Record & Issue Receipt"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
