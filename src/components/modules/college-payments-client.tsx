"use client";

import * as React from "react";
import { toast } from "sonner";
import { Download, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatINR } from "@/lib/utils";
import { CollegeAccountSelector } from "@/components/shared/CollegeAccountSelector";
import {
  fetchMasterOptions,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";

interface CollegePaymentRow {
  id: string;
  voucherNo: string;
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  studentName: string | null;
  enrollmentNo: string | null;
  courseName: string | null;
  agentLabel: string | null;
  paymentDate: string;
  amountInr: number;
  paymentMode: string;
  referenceUtr: string | null;
  sourceAccountName: string;
  status: string;
}

interface CollegeRateRow {
  id: string;
  collegeId: string;
  collegeLabel: string;
  masterCourseId: string;
  department: string;
  courseName: string;
  courseCode: string;
  sessionLabel: string;
  agreedCollegeRateInr: number;
  subsequentYearCollegeRateInr: number | null;
  remarks: string | null;
}

export function CollegePaymentsClient({
  isSuperAdmin,
  canCreate,
}: {
  isSuperAdmin: boolean;
  canCreate: boolean;
}) {
  const [tab, setTab] = React.useState<"PAYMENTS" | "RATES">("PAYMENTS");
  const [loading, setLoading] = React.useState(true);
  const [masterOptions, setMasterOptions] = React.useState<MasterOptionsPayload | null>(null);
  const [kpis, setKpis] = React.useState({
    totalCollegePayable: 0,
    totalPaidToColleges: 0,
    pendingCollegeBalance: 0,
  });
  const [payments, setPayments] = React.useState<CollegePaymentRow[]>([]);
  const [collegeRates, setCollegeRates] = React.useState<CollegeRateRow[]>([]);
  const [colleges, setColleges] = React.useState<Array<{ id: string; name: string; code: string }>>([]);
  const [students, setStudents] = React.useState<
    Array<{
      id: string;
      collegeId: string;
      fullName: string;
      enrollmentNo: string;
      courseName: string;
      lockedCollegeRateInr: number;
    }>
  >([]);
  const [filterCollegeId, setFilterCollegeId] = React.useState("");

  // Payment Modal
  const [modalOpen, setModalOpen] = React.useState(false);
  const [collegeId, setCollegeId] = React.useState("");
  const [studentId, setStudentId] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [amountInr, setAmountInr] = React.useState("");
  const [paymentMode, setPaymentMode] = React.useState("BANK_TRANSFER");
  const [sourceAccountId, setSourceAccountId] = React.useState("");
  const [referenceUtr, setReferenceUtr] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  // College Payout Rate Modal
  const [colRateModalOpen, setColRateModalOpen] = React.useState(false);
  const [colRateCollegeId, setColRateCollegeId] = React.useState("");
  const [colRateCourseId, setColRateCourseId] = React.useState("");
  const [colRateSessionId, setColRateSessionId] = React.useState("");
  const [colRateAmount, setColRateAmount] = React.useState("");
  const [colRateSub, setColRateSub] = React.useState("");
  const [colRateRemarks, setColRateRemarks] = React.useState("");
  const [savingColRate, setSavingColRate] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = filterCollegeId ? `?collegeId=${encodeURIComponent(filterCollegeId)}` : "";
      const [mo, pRes, rRes] = await Promise.all([
        fetchMasterOptions(false),
        fetch(`/api/agents/college-payments${qs}`, { cache: "no-store" }),
        fetch(`/api/agents/college-rates${qs}`, { cache: "no-store" }),
      ]);
      if (mo) setMasterOptions(mo);
      if (pRes.ok) {
        const j = await pRes.json();
        setKpis(j.kpis);
        setPayments(j.payments ?? []);
        setColleges(j.colleges ?? []);
        setStudents(j.students ?? []);
      }
      if (rRes.ok) {
        const rj = await rRes.json();
        setCollegeRates(rj.rates ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filterCollegeId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const collegeStudents = React.useMemo(
    () => (collegeId ? students.filter((s) => s.collegeId === collegeId) : []),
    [students, collegeId]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!collegeId || !sourceAccountId || !amountInr) return;
    setSaving(true);
    try {
      const res = await fetch("/api/agents/college-payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          studentId: studentId || null,
          paymentDate,
          amountInr: Number(amountInr),
          paymentMode,
          sourceAccountId,
          referenceUtr: referenceUtr || null,
          remarks: remarks || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to record college payment.");
        return;
      }
      toast.success(`Voucher ${json.payment?.voucherNo} posted to /accounts!`);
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
    const res = await fetch(`/api/agents/college-payments/${id}/reverse`, { method: "POST" });
    if (res.ok) {
      toast.success("College payment reversed & /accounts balance restored.");
      await loadData();
    }
  }

  async function handleSaveCollegeRate(e: React.FormEvent) {
    e.preventDefault();
    if (!colRateCollegeId || !colRateCourseId || !colRateAmount) return;
    setSavingColRate(true);
    try {
      const res = await fetch("/api/agents/college-rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: colRateCollegeId,
          masterCourseId: colRateCourseId,
          academicSessionId: colRateSessionId || null,
          agreedCollegeRateInr: Number(colRateAmount),
          subsequentYearCollegeRateInr: colRateSub ? Number(colRateSub) : null,
          remarks: colRateRemarks || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save college payout rate.");
        return;
      }
      toast.success("College payout rate saved.");
      setColRateModalOpen(false);
      setColRateAmount("");
      setColRateSub("");
      setColRateRemarks("");
      await loadData();
    } finally {
      setSavingColRate(false);
    }
  }

  async function handleDeleteCollegeRate(id: string) {
    const res = await fetch(`/api/agents/college-rates/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("College payout rate deleted.");
      await loadData();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            College Payments (AMKA → College · Ledger 3)
          </h1>
          <p className="text-sm text-slate-500">
            Disburse agreed institutional payments from AMKA EduLink HQ to Affiliated Colleges &amp; manage College Payout Rates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {canCreate && (
            <>
              <Button variant="outline" size="sm" onClick={() => setColRateModalOpen(true)}>
                <Plus className="h-4 w-4 mr-1.5" /> Add College Rate
              </Button>
              <Button size="sm" onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4 mr-1.5" /> Record Payment to College
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total College Payable (Locked Rates)</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatINR(kpis.totalCollegePayable)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-medium text-emerald-800">Total AMKA Paid to Colleges</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatINR(kpis.totalPaidToColleges)}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-xs font-medium text-amber-800">Total College Pending Balance</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{formatINR(kpis.pendingCollegeBalance)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("PAYMENTS")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === "PAYMENTS" ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            College Payment Vouchers ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("RATES")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === "RATES" ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            College Payout Rates (AMKA → College) ({collegeRates.length})
          </button>
        </div>

        <Select value={filterCollegeId} onChange={(e) => setFilterCollegeId(e.target.value)} className="h-9 text-xs max-w-xs">
          <option value="">All Affiliated Colleges</option>
          {colleges.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.code})
            </option>
          ))}
        </Select>
      </div>

      {tab === "PAYMENTS" ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Voucher No.</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Affiliated College</th>
                  <th className="px-4 py-3 text-left">Student Allocation</th>
                  <th className="px-4 py-3 text-left">Mode / Source Account</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No AMKA-to-College payments recorded yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-indigo-700">{p.voucherNo}</td>
                      <td className="px-4 py-3 text-slate-600">{p.paymentDate}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {p.collegeName} ({p.collegeCode})
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.studentName ? (
                          <div>
                            <p className="font-semibold text-slate-900">{p.studentName}</p>
                            <p className="text-slate-500">{p.enrollmentNo} · {p.courseName}</p>
                          </div>
                        ) : (
                          <span className="text-slate-500">General College Settlement</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold text-slate-800">{p.paymentMode}</p>
                        <p className="text-slate-500">
                          {p.sourceAccountName}
                          {p.referenceUtr ? ` · UTR: ${p.referenceUtr}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">{formatINR(p.amountInr)}</td>
                      <td className="px-4 py-3 text-center text-xs font-semibold">{p.status}</td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <a
                          href={`/api/pdf/college-payments/${p.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" /> Voucher PDF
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
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Affiliated College</th>
                  <th className="px-4 py-3 text-left">Course</th>
                  <th className="px-4 py-3 text-left">Session</th>
                  <th className="px-4 py-3 text-right">Agreed College Rate (Yr 1)</th>
                  <th className="px-4 py-3 text-right">2nd–4th Yr/Yr</th>
                  <th className="px-4 py-3 text-left">Remarks</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {collegeRates.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No College payout rates configured yet. Click &quot;Add College Rate&quot;.
                    </td>
                  </tr>
                ) : (
                  collegeRates.map((cr) => (
                    <tr key={cr.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{cr.collegeLabel}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{cr.courseName}</p>
                        <p className="text-xs text-slate-500">{cr.courseCode} · {cr.department}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{cr.sessionLabel}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-700">
                        {formatINR(cr.agreedCollegeRateInr)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {cr.subsequentYearCollegeRateInr !== null ? formatINR(cr.subsequentYearCollegeRateInr) : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{cr.remarks || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => void handleDeleteCollegeRate(cr.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
      )}

      {/* Record Payment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Payment to College (AMKA → College)"
        description="Atomically posts a Debit Payment Voucher to /accounts and updates Cash/Bank balance."
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <Label>Affiliated College *</Label>
            <Select
              required
              value={collegeId}
              onChange={(e) => {
                setCollegeId(e.target.value);
                setStudentId("");
              }}
            >
              <option value="">Select College...</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Student Allocation (Optional)</Label>
            <Select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">General College Settlement</option>
              {collegeStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.enrollmentNo}) — {s.courseName} (Locked: {formatINR(s.lockedCollegeRateInr)})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Payment Date *</Label>
              <Input type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
            <div>
              <Label>Amount Paid (₹) *</Label>
              <Input type="number" required min={1} value={amountInr} onChange={(e) => setAmountInr(e.target.value)} placeholder="e.g. 45000" />
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </Select>
            </div>
          </div>
          <CollegeAccountSelector
            collegeId={collegeId || undefined}
            paymentMode={paymentMode}
            value={sourceAccountId}
            onChange={(id) => setSourceAccountId(id)}
            label="Source Cash / Bank Account *"
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>UTR / Cheque No.</Label>
              <Input value={referenceUtr} onChange={(e) => setReferenceUtr(e.target.value)} placeholder="Reference" />
            </div>
            <div>
              <Label>Remarks</Label>
              <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional note" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Posting..." : "Post College Payment"}</Button>
          </div>
        </form>
      </Modal>

      {/* Add College Payout Rate Modal */}
      <Modal
        open={colRateModalOpen}
        onClose={() => setColRateModalOpen(false)}
        title="Add College Payout Rate (AMKA → College)"
        description="Set the agreed institutional rate payable by AMKA EduLink to the Affiliated College."
      >
        <form onSubmit={handleSaveCollegeRate} className="space-y-3.5">
          <div>
            <Label>Affiliated College *</Label>
            <Select required value={colRateCollegeId} onChange={(e) => setColRateCollegeId(e.target.value)}>
              <option value="">Select Affiliated College...</option>
              {(masterOptions?.colleges ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Master Course *</Label>
              <Select required value={colRateCourseId} onChange={(e) => setColRateCourseId(e.target.value)}>
                <option value="">Select Course...</option>
                {(masterOptions?.master_courses ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_course_name} ({c.course_code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Academic Session</Label>
              <Select value={colRateSessionId} onChange={(e) => setColRateSessionId(e.target.value)}>
                <option value="">All Sessions</option>
                {(masterOptions?.academic_sessions ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Agreed College Rate Yr 1 (₹) *</Label>
              <Input type="number" required min={0} value={colRateAmount} onChange={(e) => setColRateAmount(e.target.value)} placeholder="e.g. 45000" />
            </div>
            <div>
              <Label>2nd–4th Yr/Yr (₹)</Label>
              <Input type="number" min={0} value={colRateSub} onChange={(e) => setColRateSub(e.target.value)} placeholder="Optional" />
            </div>
          </div>
          <div>
            <Label>Remarks</Label>
            <Input value={colRateRemarks} onChange={(e) => setColRateRemarks(e.target.value)} placeholder="Optional" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setColRateModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingColRate}>{savingColRate ? "Saving..." : "Save College Rate"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
