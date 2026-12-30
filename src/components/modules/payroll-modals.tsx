"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { CollegeAccountSelector } from "@/components/shared/CollegeAccountSelector";
import { computeLiveCtcPreview, MONTH_NAMES } from "@/lib/payroll-2026";
import { getIstDateKey } from "@/lib/ist-date";
import { formatINR } from "@/lib/utils";

export interface PayrollRunRow {
  id: string;
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  month: number;
  year: number;
  status: string;
  payoutDate: string | null;
  batchUtr: string | null;
  payslipsCount: number;
  totalGross: number;
  totalNet: number;
}

export interface PayslipRow {
  id: string;
  workingDays: number;
  presentDays?: string;
  paidLeaveDays?: string;
  payableDays?: string;
  unpaidLeaveDays: number;
  basicPay?: string;
  bonus?: string;
  grossSalary: string;
  leaveDeduction: string;
  pfDeduction: string;
  esiDeduction: string;
  ptDeduction?: string;
  tdsDeduction: string;
  advanceEmi?: string;
  employerPf?: string;
  employerEsi?: string;
  netSalary: string;
  remarks?: string | null;
  college?: { name: string; code: string };
  payrollRun: { id?: string; month: number; year: number; status: string };
  staff: { employeeCode: string; fullName: string; department: string; designation?: string; phone?: string | null };
}

export interface StaffStructRow {
  staffId: string;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  facultyCategory: string;
  bankName: string | null;
  bankAccountNo: string | null;
  bankIfsc: string | null;
  panNumber?: string | null;
  collegeName: string;
  collegeCode: string;
  structure: {
    basicPay: number;
    hra: number;
    da: number;
    conveyance: number;
    specialAllowance: number;
    allowances: number;
    pfEnabled: boolean;
    pfPercent: number;
    esiEnabled: boolean;
    esiPercent: number;
    ptEnabled: boolean;
    ptAmount: number;
    tdsPercent: number;
    taxRegime: string;
    uanNumber: string | null;
    esiNumber: string | null;
  } | null;
}

interface PreviewRow {
  staffId: string;
  fullName: string;
  employeeCode: string;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  absentDays: number;
  lopDays: number;
  advanceEmi: number;
  estGross: number;
  estNet: number;
}

export function GeneratePayrollModal({
  open,
  onClose,
  isSuperAdmin,
  colleges,
  defaultCollegeId,
  onGenerated,
}: {
  open: boolean;
  onClose: () => void;
  isSuperAdmin: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  defaultCollegeId: string;
  onGenerated: () => Promise<void>;
}) {
  const now = new Date();
  const [collegeId, setCollegeId] = React.useState("");
  const [month, setMonth] = React.useState(String(now.getMonth() + 1));
  const [year, setYear] = React.useState(String(now.getFullYear()));
  const [workingDays, setWorkingDays] = React.useState("30");
  const [preview, setPreview] = React.useState<PreviewRow[]>([]);
  const [bonuses, setBonuses] = React.useState<Record<string, string>>({});
  const [loadingPrev, setLoadingPrev] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setCollegeId(defaultCollegeId || colleges[0]?.id || "");
    setPreview([]);
    setBonuses({});
  }, [open, defaultCollegeId, colleges]);

  async function loadPreview() {
    setLoadingPrev(true);
    try {
      const qs = new URLSearchParams({ collegeId, month, year, workingDays });
      const res = await fetch(`/api/payroll/preview?${qs.toString()}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) return void toast.error(j.error || "Preview failed.");
      setPreview(j.data || []);
      if ((j.data || []).length === 0) toast.error("No staff salary structures configured for this college yet.");
    } finally { setLoadingPrev(false); }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const numericBonuses: Record<string, number> = {};
      Object.entries(bonuses).forEach(([k, v]) => { if (Number(v) > 0) numericBonuses[k] = Number(v); });
      const res = await fetch("/api/payroll/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: collegeId || undefined,
          month: Number(month),
          year: Number(year),
          workingDays: Number(workingDays),
          bonuses: numericBonuses,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Payroll generation failed.");
      toast.success(json.message || "Draft payroll generated!");
      onClose();
      await onGenerated();
    } finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Generate Draft Monthly Payroll (Attendance-Synced)" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          {isSuperAdmin && colleges.length > 0 && (
            <div className="col-span-2 sm:col-span-1">
              <Label>College *</Label>
              <Select value={collegeId} onChange={(e) => setCollegeId(e.target.value)} className="mt-1">
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </Select>
            </div>
          )}
          <div>
            <Label>Month *</Label>
            <Select value={month} onChange={(e) => setMonth(e.target.value)} className="mt-1">
              {MONTH_NAMES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
            </Select>
          </div>
          <div><Label>Year *</Label><Input type="number" min={2020} max={2050} value={year} onChange={(e) => setYear(e.target.value)} required className="mt-1" /></div>
          <div><Label>Working Days</Label><Input type="number" min={1} max={31} value={workingDays} onChange={(e) => setWorkingDays(e.target.value)} required className="mt-1" /></div>
        </div>
        <div className="flex justify-between items-center rounded-lg bg-blue-50 border border-blue-200 px-3 py-2">
          <span className="text-blue-950 font-medium">Preview biometric/manual Attendance, Approved Leaves, LOP &amp; EMI before generating:</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadPreview()} disabled={loadingPrev}>
            <RefreshCw className={`h-3.5 w-3.5 ${loadingPrev ? "animate-spin" : ""}`} /> Preview Sync
          </Button>
        </div>
        {preview.length > 0 && (
          <div className="max-h-60 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-2 py-2 text-center">P / HD / PL / A</th>
                  <th className="px-2 py-2 text-center">LOP</th>
                  <th className="px-2 py-2 text-right">Adv EMI</th>
                  <th className="px-2 py-2 w-24 text-right">Bonus (₹)</th>
                  <th className="px-3 py-2 text-right">Est. Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.map((r) => (
                  <tr key={r.staffId}>
                    <td className="px-3 py-2 font-semibold">{r.fullName}<span className="block text-[10px] font-normal text-slate-500">{r.employeeCode}</span></td>
                    <td className="px-2 py-2 text-center font-mono text-[11px]">{r.presentDays} / {r.halfDays} / {r.paidLeaveDays} / {r.absentDays}</td>
                    <td className="px-2 py-2 text-center font-bold text-red-700">{r.lopDays}</td>
                    <td className="px-2 py-2 text-right">{r.advanceEmi > 0 ? formatINR(r.advanceEmi) : "—"}</td>
                    <td className="px-2 py-2"><Input type="number" min={0} placeholder="0" value={bonuses[r.staffId] || ""} onChange={(e) => setBonuses((b) => ({ ...b, [r.staffId]: e.target.value }))} className="h-7 text-right text-xs" /></td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatINR(r.estNet + Number(bonuses[r.staffId] || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Generating…" : "Generate Draft Payroll"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function SalaryStructureModal({
  open,
  onClose,
  staffStructs,
  initialRow,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  staffStructs: StaffStructRow[];
  initialRow: StaffStructRow | null;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    staffId: "", basicPay: "30000", hra: "10000", da: "0", conveyance: "2000", specialAllowance: "3000",
    pfEnabled: true, pfPercent: "12", esiEnabled: false, esiPercent: "0.75", ptEnabled: true, ptAmount: "200",
    tdsPercent: "0", taxRegime: "NEW" as "NEW" | "OLD", uanNumber: "", esiNumber: "",
  });

  React.useEffect(() => {
    if (!open) return;
    const s = initialRow?.structure;
    setForm({
      staffId: initialRow?.staffId || staffStructs[0]?.staffId || "",
      basicPay: String(s?.basicPay ?? 30000),
      hra: String(s?.hra ?? 10000),
      da: String(s?.da ?? 0),
      conveyance: String(s?.conveyance ?? 2000),
      specialAllowance: String(s ? s.specialAllowance + s.allowances : 3000),
      pfEnabled: s?.pfEnabled ?? true,
      pfPercent: String(s?.pfPercent ?? 12),
      esiEnabled: s?.esiEnabled ?? false,
      esiPercent: String(s?.esiPercent ?? 0.75),
      ptEnabled: s?.ptEnabled ?? true,
      ptAmount: String(s?.ptAmount ?? 200),
      tdsPercent: String(s?.tdsPercent ?? 0),
      taxRegime: s?.taxRegime === "OLD" ? "OLD" : "NEW",
      uanNumber: s?.uanNumber ?? "",
      esiNumber: s?.esiNumber ?? "",
    });
  }, [open, initialRow, staffStructs]);

  const ctc = computeLiveCtcPreview({
    basicPay: Number(form.basicPay || 0),
    hra: Number(form.hra || 0),
    da: Number(form.da || 0),
    conveyance: Number(form.conveyance || 0),
    specialAllowance: Number(form.specialAllowance || 0),
    pfEnabled: form.pfEnabled,
    pfPercent: Number(form.pfPercent || 0),
    esiEnabled: form.esiEnabled,
    esiPercent: Number(form.esiPercent || 0),
    ptEnabled: form.ptEnabled,
    ptAmount: Number(form.ptAmount || 0),
    tdsPercent: Number(form.tdsPercent || 0),
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/payroll/structures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          basicPay: Number(form.basicPay),
          hra: Number(form.hra),
          da: Number(form.da),
          conveyance: Number(form.conveyance),
          specialAllowance: Number(form.specialAllowance),
          pfPercent: Number(form.pfPercent),
          esiPercent: Number(form.esiPercent),
          ptAmount: Number(form.ptAmount),
          tdsPercent: Number(form.tdsPercent),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(j.error || "Save failed.");
      toast.success(j.message || "Salary structure saved!");
      onClose();
      await onSaved();
    } finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Configure 2026 Indian Salary Structure & CTC" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <Label>Employee *</Label>
          <Select required value={form.staffId} onChange={(e) => setForm((f) => ({ ...f, staffId: e.target.value }))} className="mt-1">
            {staffStructs.map((s) => <option key={s.staffId} value={s.staffId}>{s.fullName} ({s.employeeCode}) — {s.designation}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div><Label>Basic Pay</Label><Input type="number" min={0} required value={form.basicPay} onChange={(e) => setForm((f) => ({ ...f, basicPay: e.target.value }))} className="mt-1" /></div>
          <div><Label>HRA</Label><Input type="number" min={0} value={form.hra} onChange={(e) => setForm((f) => ({ ...f, hra: e.target.value }))} className="mt-1" /></div>
          <div><Label>DA</Label><Input type="number" min={0} value={form.da} onChange={(e) => setForm((f) => ({ ...f, da: e.target.value }))} className="mt-1" /></div>
          <div><Label>Conveyance</Label><Input type="number" min={0} value={form.conveyance} onChange={(e) => setForm((f) => ({ ...f, conveyance: e.target.value }))} className="mt-1" /></div>
          <div><Label>Special Allow.</Label><Input type="number" min={0} value={form.specialAllowance} onChange={(e) => setForm((f) => ({ ...f, specialAllowance: e.target.value }))} className="mt-1" /></div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div><Label>EPF %</Label><Input type="number" step="0.01" value={form.pfPercent} onChange={(e) => setForm((f) => ({ ...f, pfPercent: e.target.value }))} className="mt-1" /></div>
          <div><Label>ESI %</Label><Input type="number" step="0.01" value={form.esiPercent} onChange={(e) => setForm((f) => ({ ...f, esiPercent: e.target.value }))} className="mt-1" /></div>
          <div><Label>Karnataka PT (₹)</Label><Input type="number" value={form.ptAmount} onChange={(e) => setForm((f) => ({ ...f, ptAmount: e.target.value }))} className="mt-1" /></div>
          <div><Label>TDS %</Label><Input type="number" step="0.01" value={form.tdsPercent} onChange={(e) => setForm((f) => ({ ...f, tdsPercent: e.target.value }))} className="mt-1" /></div>
        </div>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={form.pfEnabled} onChange={(e) => setForm((f) => ({ ...f, pfEnabled: e.target.checked }))} /> Enable EPF (12% EE + 12% ER)</label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={form.esiEnabled} onChange={(e) => setForm((f) => ({ ...f, esiEnabled: e.target.checked }))} /> Enable ESI (Gross ≤ ₹21k)</label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={form.ptEnabled} onChange={(e) => setForm((f) => ({ ...f, ptEnabled: e.target.checked }))} /> Enable Karnataka PT (≥ ₹25k)</label>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <div><Label>Tax Regime</Label><Select value={form.taxRegime} onChange={(e) => setForm((f) => ({ ...f, taxRegime: e.target.value as "NEW" | "OLD" }))} className="mt-1"><option value="NEW">New Regime (2026)</option><option value="OLD">Old Regime</option></Select></div>
          <div><Label>UAN Number (EPF)</Label><Input value={form.uanNumber} onChange={(e) => setForm((f) => ({ ...f, uanNumber: e.target.value }))} className="mt-1" /></div>
          <div><Label>ESI IP Number</Label><Input value={form.esiNumber} onChange={(e) => setForm((f) => ({ ...f, esiNumber: e.target.value }))} className="mt-1" /></div>
        </div>

        {/* Live 2026 CTC Breakdown Card */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
          <div><span className="block text-[10px] text-slate-500">Monthly Gross</span><strong className="text-sm text-slate-900">{formatINR(ctc.gross)}</strong></div>
          <div><span className="block text-[10px] text-slate-500">EE Deductions</span><strong className="text-sm text-red-700">−{formatINR(ctc.totalDed)}</strong></div>
          <div><span className="block text-[10px] text-slate-500">Est. Take-Home</span><strong className="text-sm text-emerald-800">{formatINR(ctc.net)}</strong></div>
          <div><span className="block text-[10px] text-slate-500">ER PF + ESI</span><strong className="text-sm text-blue-800">{formatINR(ctc.erPf + ctc.erEsi)}</strong></div>
          <div><span className="block text-[10px] text-slate-500">Annual CTC</span><strong className="text-sm text-indigo-900">{formatINR(ctc.annualCtc)}</strong></div>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Salary Structure"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function EditPayslipModal({
  slip,
  onClose,
  onSaved,
}: {
  slip: PayslipRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [bonus, setBonus] = React.useState("0");
  const [tds, setTds] = React.useState("0");
  const [lop, setLop] = React.useState("0");
  const [remarks, setRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!slip) return;
    setBonus(String(slip.bonus ?? 0));
    setTds(String(slip.tdsDeduction ?? 0));
    setLop(String(slip.leaveDeduction ?? 0));
    setRemarks(slip.remarks || "");
  }, [slip]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!slip) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/payroll/payslips/${slip.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bonus: Number(bonus), tdsDeduction: Number(tds), leaveDeduction: Number(lop), remarks }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(j.error || "Update failed.");
      toast.success(j.message || "Payslip updated!");
      onClose();
      await onSaved();
    } finally { setSaving(false); }
  }

  return (
    <Modal open={Boolean(slip)} onClose={onClose} title={`Adjust Payslip — ${slip?.staff.fullName || ""}`} size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-3 gap-2.5">
          <div><Label>Bonus / Incentive (₹)</Label><Input type="number" min={0} value={bonus} onChange={(e) => setBonus(e.target.value)} className="mt-1" /></div>
          <div><Label>LOP Deduction (₹)</Label><Input type="number" min={0} value={lop} onChange={(e) => setLop(e.target.value)} className="mt-1" /></div>
          <div><Label>TDS Deduction (₹)</Label><Input type="number" min={0} value={tds} onChange={(e) => setTds(e.target.value)} className="mt-1" /></div>
        </div>
        <div><Label>Remarks (shown on PDF)</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Festival bonus / adjustment" className="mt-1" /></div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Updating…" : "Recalculate & Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function MarkPaidModal({
  run,
  accountBooks,
  onClose,
  onSaved,
}: {
  run: PayrollRunRow | null;
  accountBooks: Array<{ id: string; label: string }>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [payoutDate, setPayoutDate] = React.useState(getIstDateKey());
  const [payoutBookId, setPayoutBookId] = React.useState(accountBooks[0]?.id ?? "");
  const [batchUtr, setBatchUtr] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!run) return;
    setPayoutDate(getIstDateKey());
    setPayoutBookId(accountBooks[0]?.id ?? "");
    setBatchUtr("");
  }, [run, accountBooks]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!run) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/payroll/run/${run.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_PAID", payoutDate, payoutBookId, batchUtr }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(j.error || "Could not mark Paid.");
      toast.success(j.message || "Marked Paid & posted to Accounts!");
      onClose();
      await onSaved();
    } finally { setSaving(false); }
  }

  return (
    <Modal open={Boolean(run)} onClose={onClose} title="Mark Payroll Paid & Post to Accounts" size="md">
      {run && (
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <p className="text-slate-600">Period: <strong>{MONTH_NAMES[run.month - 1]} {run.year}</strong> · Total Net: <strong className="text-emerald-800">{formatINR(run.totalNet)}</strong></p>
          <div>
            <CollegeAccountSelector
              collegeId={run.collegeId}
              paymentMode="BANK_TRANSFER"
              value={payoutBookId}
              onChange={(id) => setPayoutBookId(id)}
              label="From Cash / Bank Account"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Payout Date *</Label><Input type="date" required value={payoutDate} onChange={(e) => setPayoutDate(e.target.value)} className="mt-1" /></div>
            <div><Label>Batch UTR / Ref No.</Label><Input value={batchUtr} onChange={(e) => setBatchUtr(e.target.value)} className="mt-1" placeholder="Optional" /></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Posting…" : "Confirm Paid & Post Voucher"}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function ApplyLeaveModal({
  open,
  onClose,
  canManagePayroll,
  staffStructs,
  leaveTypes,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  canManagePayroll: boolean;
  staffStructs: StaffStructRow[];
  leaveTypes: Array<{ id: string; name: string; isPaid: boolean }>;
  onSaved: () => Promise<void>;
}) {
  const [staffId, setStaffId] = React.useState("");
  const [leaveTypeId, setLeaveTypeId] = React.useState("");
  const [isHalfDay, setIsHalfDay] = React.useState(false);
  const [startDate, setStartDate] = React.useState(getIstDateKey());
  const [endDate, setEndDate] = React.useState(getIstDateKey());
  const [reason, setReason] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setStaffId("");
    setLeaveTypeId(leaveTypes[0]?.id ?? "");
    setIsHalfDay(false);
    setStartDate(getIstDateKey());
    setEndDate(getIstDateKey());
    setReason("");
    setFile(null);
  }, [open, leaveTypes]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      if (staffId) fd.append("staffId", staffId);
      fd.append("leaveTypeId", leaveTypeId);
      fd.append("isHalfDay", String(isHalfDay));
      fd.append("startDate", startDate);
      fd.append("endDate", isHalfDay ? startDate : endDate);
      fd.append("reason", reason);
      if (file) fd.append("attachment", file);

      const res = await fetch("/api/leaves", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(j.error || "Failed to apply leave.");
      toast.success(j.message || "Leave submitted!");
      onClose();
      await onSaved();
    } finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Apply for Leave" size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {canManagePayroll && staffStructs.length > 0 && (
          <div>
            <Label>Employee (Leave blank for Self)</Label>
            <Select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="mt-1">
              <option value="">Myself</option>
              {staffStructs.map((s) => <option key={s.staffId} value={s.staffId}>{s.fullName} ({s.employeeCode})</option>)}
            </Select>
          </div>
        )}
        <div>
          <Label>Leave Type *</Label>
          <Select required value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} className="mt-1">
            {leaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name} ({lt.isPaid ? "Paid" : "Unpaid / LOP"})</option>)}
          </Select>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={isHalfDay} onChange={(e) => setIsHalfDay(e.target.checked)} />
          <span className="font-medium text-slate-700">Half-Day Leave (0.5 day)</span>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>{isHalfDay ? "Leave Date *" : "Start Date *"}</Label><Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1" /></div>
          {!isHalfDay && <div><Label>End Date *</Label><Input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1" /></div>}
        </div>
        <div><Label>Reason *</Label><Textarea required value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="mt-1" /></div>
        <div>
          <Label>Medical Certificate / OD Letter (Optional)</Label>
          <input type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Submitting…" : "Submit Leave Request"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function IssueAdvanceModal({
  open,
  onClose,
  staffStructs,
  accountBooks,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  staffStructs: StaffStructRow[];
  accountBooks: Array<{ id: string; label: string }>;
  onSaved: () => Promise<void>;
}) {
  const now = new Date();
  const [form, setForm] = React.useState({
    staffId: "", amount: "", monthlyEmi: "", startMonth: String(now.getMonth() + 1), startYear: String(now.getFullYear()), sourceBookId: accountBooks[0]?.id ?? "", reason: "",
  });
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setForm({
      staffId: staffStructs[0]?.staffId ?? "",
      amount: "",
      monthlyEmi: "",
      startMonth: String(now.getMonth() + 1),
      startYear: String(now.getFullYear()),
      sourceBookId: accountBooks[0]?.id ?? "",
      reason: "",
    });
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/payroll/advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          amount: Number(form.amount),
          monthlyEmi: Number(form.monthlyEmi),
          startMonth: Number(form.startMonth),
          startYear: Number(form.startYear),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(j.error || "Could not issue advance.");
      toast.success(j.message || "Advance issued!");
      onClose();
      await onSaved();
    } finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Issue Staff Advance / Loan (Auto-EMI)" size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <Label>Employee *</Label>
          <Select required value={form.staffId} onChange={(e) => setForm((f) => ({ ...f, staffId: e.target.value }))} className="mt-1">
            {staffStructs.map((s) => <option key={s.staffId} value={s.staffId}>{s.fullName} ({s.employeeCode})</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Advance Amount (₹) *</Label><Input type="number" min={1} required value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className="mt-1" /></div>
          <div><Label>Monthly EMI (₹) *</Label><Input type="number" min={1} required value={form.monthlyEmi} onChange={(e) => setForm((f) => ({ ...f, monthlyEmi: e.target.value }))} className="mt-1" /></div>
          <div><Label>Deduction Start Month</Label><Select value={form.startMonth} onChange={(e) => setForm((f) => ({ ...f, startMonth: e.target.value }))} className="mt-1">{MONTH_NAMES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}</Select></div>
          <div><Label>Start Year</Label><Input type="number" value={form.startYear} onChange={(e) => setForm((f) => ({ ...f, startYear: e.target.value }))} className="mt-1" /></div>
        </div>
        <div>
          <CollegeAccountSelector
            value={form.sourceBookId}
            onChange={(id) => setForm((f) => ({ ...f, sourceBookId: id }))}
            label="Disburse From Cash / Bank Book"
            required
          />
        </div>
        <div><Label>Reason *</Label><Input required value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} placeholder="e.g. Medical emergency / personal advance" className="mt-1" /></div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Issuing…" : "Disburse Advance"}</Button>
        </div>
      </form>
    </Modal>
  );
}
