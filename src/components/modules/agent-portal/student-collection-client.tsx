"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Download,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatINR } from "@/lib/utils";

interface StudentOpt {
  targetKey: string;
  kind: "ENROLLED" | "PENDING_COLLEGE";
  fullName: string;
  refNo: string;
  phone: string;
  courseName: string;
  collegeName: string;
  quotedFee: number;
  collected: number;
  pending: number;
}

interface CollectionRow {
  id: string;
  receiptNo: string;
  paymentDate: string;
  studentName: string;
  enrollmentOrRef: string;
  courseName: string;
  amountInr: number;
  runningBalance: number;
  paymentMode: string;
  referenceUtr: string | null;
  remarks: string | null;
  status: string;
}

export function AgentPortalStudentCollectionClient({
  mode,
}: {
  mode: "collect" | "history" | "pending";
}) {
  const [loading, setLoading] = React.useState(true);
  const [studentOptions, setStudentOptions] = React.useState<StudentOpt[]>([]);
  const [collections, setCollections] = React.useState<CollectionRow[]>([]);
  const [search, setSearch] = React.useState("");

  const [modalOpen, setModalOpen] = React.useState(false);
  const [targetKey, setTargetKey] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [amountInr, setAmountInr] = React.useState("");
  const [paymentMode, setPaymentMode] = React.useState("UPI");
  const [referenceUtr, setReferenceUtr] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const res = await fetch(`/api/agent-portal/student-collections${qs}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const j = await res.json();
        setStudentOptions(j.studentOptions ?? []);
        setCollections(j.collections ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [search]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedStudent = React.useMemo(
    () => studentOptions.find((s) => s.targetKey === targetKey) ?? null,
    [studentOptions, targetKey]
  );

  const pendingStudents = React.useMemo(
    () => studentOptions.filter((s) => s.pending > 0),
    [studentOptions]
  );

  async function handleCollect(e: React.FormEvent) {
    e.preventDefault();
    if (!targetKey || !amountInr) return;
    setSaving(true);
    try {
      const res = await fetch("/api/agent-portal/student-collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetKey,
          paymentDate,
          amountInr: Number(amountInr),
          paymentMode,
          referenceUtr: referenceUtr || null,
          remarks: remarks || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to record collection.");
        return;
      }
      toast.success(`Receipt ${json.collection?.receiptNo} generated!`);
      setModalOpen(false);
      setAmountInr("");
      setReferenceUtr("");
      setRemarks("");
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleReverse(id: string) {
    const res = await fetch(`/api/agent-portal/student-collections/${id}/reverse`, {
      method: "POST",
    });
    if (res.ok) {
      toast.success("Receipt reversed.");
      await loadData();
    }
  }

  const heading =
    mode === "collect"
      ? "Student Fee Collection (Ledger 1)"
      : mode === "history"
        ? "Student Payment History (Ledger 1)"
        : "Student Pending Fees";

  const subtitle =
    mode === "collect"
      ? "Record fees collected directly from your referred students and issue official receipts."
      : mode === "history"
        ? "Chronological date-wise history of all fees collected from your students."
        : "Students with pending fee balances — collect fees or send WhatsApp reminders.";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{heading}</h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setTargetKey("");
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Collect Student Fee
          </Button>
        </div>
      </div>

      {mode === "pending" ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Student</th>
                  <th className="px-4 py-3 text-left">Course &amp; College</th>
                  <th className="px-4 py-3 text-right">Quoted Fee</th>
                  <th className="px-4 py-3 text-right">Collected</th>
                  <th className="px-4 py-3 text-right">Pending Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      All students with quoted fees are fully collected!
                    </td>
                  </tr>
                ) : (
                  pendingStudents.map((s) => (
                    <tr key={s.targetKey} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{s.fullName}</p>
                        <p className="text-xs text-slate-500">{s.refNo} · {s.phone}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-800">{s.courseName}</p>
                        <p className="text-slate-500">{s.collegeName}</p>
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(s.quotedFee)}</td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-semibold">{formatINR(s.collected)}</td>
                      <td className="px-4 py-3 text-right text-amber-700 font-bold">{formatINR(s.pending)}</td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            setTargetKey(s.targetKey);
                            setAmountInr(String(s.pending));
                            setModalOpen(true);
                          }}
                        >
                          + Collect Fee
                        </Button>
                        <a
                          href={`https://wa.me/${s.phone.replace(/\D/g, "")}?text=${encodeURIComponent(
                            `Dear ${s.fullName}, your pending admission fee balance for ${s.courseName} is ₹${s.pending.toLocaleString("en-IN")}. Please complete payment at the earliest.`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> Remind
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search receipt no., student, course..."
                className="pl-9 h-9 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Receipt No.</th>
                    <th className="px-4 py-3 text-left">Student</th>
                    <th className="px-4 py-3 text-left">Course</th>
                    <th className="px-4 py-3 text-left">Mode / UTR</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Running Balance</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {collections.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        No student fee collections recorded yet. Click &quot;Collect Student Fee&quot;.
                      </td>
                    </tr>
                  ) : (
                    collections.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-slate-600">{c.paymentDate}</td>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-blue-700">{c.receiptNo}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{c.studentName}</p>
                          <p className="text-xs text-slate-500">{c.enrollmentOrRef}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{c.courseName}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {c.paymentMode}{c.referenceUtr ? ` · ${c.referenceUtr}` : ""}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">{formatINR(c.amountInr)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-amber-700">{formatINR(c.runningBalance)}</td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <a
                            href={`/api/pdf/agent-student-receipts/${c.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" /> Receipt PDF
                          </a>
                          {c.status === "POSTED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600 border-red-200 hover:bg-red-50"
                              onClick={() => void handleReverse(c.id)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Collect Fee From Student (Ledger 1)"
        description="Records fee collected directly from your student and issues an official receipt."
      >
        <form onSubmit={handleCollect} className="space-y-3.5">
          <div>
            <Label>Select Student *</Label>
            <Select required value={targetKey} onChange={(e) => setTargetKey(e.target.value)}>
              <option value="">Choose your student...</option>
              {studentOptions.map((s) => (
                <option key={s.targetKey} value={s.targetKey}>
                  {s.fullName} ({s.refNo}) — Pending: {formatINR(s.pending)}
                </option>
              ))}
            </Select>
          </div>
          {selectedStudent && (
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-xs">
              <div>Quoted: <strong>{formatINR(selectedStudent.quotedFee)}</strong></div>
              <div>Collected: <strong className="text-emerald-700">{formatINR(selectedStudent.collected)}</strong></div>
              <div>Pending: <strong className="text-amber-700">{formatINR(selectedStudent.pending)}</strong></div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Date *</Label>
              <Input type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
            <div>
              <Label>Amount (₹) *</Label>
              <Input type="number" required min={1} value={amountInr} onChange={(e) => setAmountInr(e.target.value)} />
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CHEQUE">Cheque</option>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Ref / UTR No.</Label>
              <Input value={referenceUtr} onChange={(e) => setReferenceUtr(e.target.value)} placeholder="Optional" />
            </div>
            <div>
              <Label>Remarks</Label>
              <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save & Generate Receipt"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
