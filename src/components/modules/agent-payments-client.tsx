"use client";

import * as React from "react";
import { toast } from "sonner";
import { Download, Plus, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatINR } from "@/lib/utils";
import { CollegeAccountSelector } from "@/components/shared/CollegeAccountSelector";

interface PaymentRow {
  id: string;
  voucherNo: string;
  agentId: string;
  agentLabel: string;
  studentName: string | null;
  enrollmentNo: string | null;
  courseName: string | null;
  collegeName: string | null;
  paymentDate: string;
  amountInr: number;
  paymentMode: string;
  referenceUtr: string | null;
  depositAccountName: string;
  remarks: string | null;
  status: string;
  recordedBy: string;
}

interface AgentOpt {
  id: string;
  agentCode: string;
  agencyName: string;
}

interface StudentOpt {
  id: string;
  agentId: string | null;
  fullName: string;
  enrollmentNo: string;
  courseName: string;
  amkaFixedNetRate: number;
}

export function AgentPaymentsClient({
  isSuperAdmin,
  canCreate,
}: {
  isSuperAdmin: boolean;
  canCreate: boolean;
}) {
  const [loading, setLoading] = React.useState(true);
  const [kpis, setKpis] = React.useState({
    totalFixedRatePayable: 0,
    totalPaidToAmka: 0,
    netBalanceDueFromAgents: 0,
    paidThisMonth: 0,
  });
  const [payments, setPayments] = React.useState<PaymentRow[]>([]);
  const [agents, setAgents] = React.useState<AgentOpt[]>([]);
  const [students, setStudents] = React.useState<StudentOpt[]>([]);
  const [filterAgentId, setFilterAgentId] = React.useState("");

  // Modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [agentId, setAgentId] = React.useState("");
  const [studentId, setStudentId] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(
    new Date().toISOString().slice(0, 10)
  );
  const [amountInr, setAmountInr] = React.useState("");
  const [paymentMode, setPaymentMode] = React.useState("UPI");
  const [depositAccountId, setDepositAccountId] = React.useState("");
  const [referenceUtr, setReferenceUtr] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = filterAgentId ? `?agentId=${encodeURIComponent(filterAgentId)}` : "";
      const res = await fetch(`/api/agents/payments${qs}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setKpis(json.kpis);
        setPayments(json.payments ?? []);
        setAgents(json.agents ?? []);
        setStudents(json.students ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filterAgentId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const agentStudents = React.useMemo(
    () => (agentId ? students.filter((s) => s.agentId === agentId) : []),
    [students, agentId]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!agentId || !depositAccountId || !amountInr) return;
    setSaving(true);
    try {
      const res = await fetch("/api/agents/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          studentId: studentId || null,
          paymentDate,
          amountInr: Number(amountInr),
          paymentMode,
          depositAccountId,
          referenceUtr: referenceUtr || null,
          remarks: remarks || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to record payment.");
        return;
      }
      toast.success(`Payment ${json.payment?.voucherNo} recorded & synced with /accounts!`);
      setModalOpen(false);
      setAmountInr("");
      setReferenceUtr("");
      setRemarks("");
      setStudentId("");
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleReverse(id: string) {
    const res = await fetch(`/api/agents/payments/${id}/reverse`, { method: "POST" });
    if (res.ok) {
      toast.success("Payment reversed & /accounts balance updated.");
      await loadData();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Reversal failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Agent Paid to AMKA EduLink
          </h1>
          <p className="text-sm text-slate-500">
            Track fixed-rate payments received from partner agents — atomically synced with /accounts Cash & Bank Books.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {canCreate && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4 mr-1.5" /> Record Agent Payment to AMKA
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Fixed-Rate Payable to AMKA</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatINR(kpis.totalFixedRatePayable)}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-medium text-emerald-800">Total Agent Paid to AMKA</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {formatINR(kpis.totalPaidToAmka)}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-xs font-medium text-amber-800">Net Balance Due From Agents</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {formatINR(kpis.netBalanceDueFromAgents)}
          </p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
          <p className="text-xs font-medium text-blue-800">Payments This Month</p>
          <p className="mt-1 text-2xl font-bold text-blue-700">
            {formatINR(kpis.paidThisMonth)}
          </p>
        </div>
      </div>

      {/* Filter */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5">
        <Select
          value={filterAgentId}
          onChange={(e) => setFilterAgentId(e.target.value)}
          className="h-9 text-xs max-w-xs"
        >
          <option value="">All Partner Agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.agencyName} ({a.agentCode})
            </option>
          ))}
        </Select>
      </div>

      {/* Ledger Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Voucher No.</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Partner Agent</th>
                <th className="px-4 py-3 text-left">Student Allocation</th>
                <th className="px-4 py-3 text-left">Mode / Account</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No agent payments recorded yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-blue-700">
                      {p.voucherNo}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.paymentDate}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{p.agentLabel}</td>
                    <td className="px-4 py-3">
                      {p.studentName ? (
                        <div>
                          <p className="font-medium text-slate-900">{p.studentName}</p>
                          <p className="text-xs text-slate-500">
                            {p.enrollmentNo} · {p.courseName}
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">On-Account Settlement</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-slate-800">{p.paymentMode}</p>
                      <p className="text-slate-500">
                        {p.depositAccountName}
                        {p.referenceUtr ? ` · UTR: ${p.referenceUtr}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">
                      {formatINR(p.amountInr)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          p.status === "POSTED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <a
                        href={`/api/pdf/agent-amka-payments/${p.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Receipt
                      </a>
                      {isSuperAdmin && p.status === "POSTED" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() => void handleReverse(p.id)}
                        >
                          <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reverse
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

      {/* Record Payment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Agent Payment to AMKA EduLink"
        description="Atomically posts receipt voucher to /accounts and updates Cash/Bank balance."
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <Label>Partner Agent *</Label>
            <Select
              required
              value={agentId}
              onChange={(e) => {
                setAgentId(e.target.value);
                setStudentId("");
              }}
            >
              <option value="">Select Partner Agent...</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.agencyName} ({a.agentCode})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Student Allocation (Optional — leave blank for On-Account)</Label>
            <Select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">General On-Account Settlement</option>
              {agentStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.enrollmentNo}) — {s.courseName} (Fixed: {formatINR(s.amkaFixedNetRate)})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Payment Date *</Label>
              <Input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>
            <div>
              <Label>Amount Received (₹) *</Label>
              <Input
                type="number"
                required
                min={1}
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                placeholder="e.g. 50000"
              />
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </Select>
            </div>
          </div>

          <CollegeAccountSelector
            paymentMode={paymentMode}
            value={depositAccountId}
            onChange={(id) => setDepositAccountId(id)}
            label="Deposit Into Account *"
            required
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>UTR / Reference No.</Label>
              <Input
                value={referenceUtr}
                onChange={(e) => setReferenceUtr(e.target.value)}
                placeholder="UPI / NEFT Ref"
              />
            </div>
            <div>
              <Label>Remarks</Label>
              <Input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional note"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Recording..." : "Record & Post to /accounts"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
