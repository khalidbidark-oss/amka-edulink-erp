"use client";

import * as React from "react";
import { Plus, FileText, CheckCircle2, XCircle, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";

interface PayslipRow {
  id: string;
  workingDays: number;
  unpaidLeaveDays: number;
  grossSalary: string;
  leaveDeduction: string;
  pfDeduction: string;
  esiDeduction: string;
  tdsDeduction: string;
  netSalary: string;
  payrollRun: { month: number; year: number; status: string };
  staff: { employeeCode: string; fullName: string; department: string };
}

interface LeaveRow {
  id: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: string;
  staff: { fullName: string; employeeCode: string };
  leaveType: { name: string; isPaid: boolean };
}

export function PayrollClient({
  canManagePayroll,
  canApplyLeave,
  canApproveLeave,
}: {
  canManagePayroll: boolean;
  canApplyLeave: boolean;
  canApproveLeave: boolean;
}) {
  const [tab, setTab] = React.useState<"payslips" | "leaves">("payslips");
  const [payslips, setPayslips] = React.useState<PayslipRow[]>([]);
  const [leaveTypes, setLeaveTypes] = React.useState<Array<{ id: string; name: string; isPaid: boolean }>>([]);
  const [leaves, setLeaves] = React.useState<LeaveRow[]>([]);
  const [staff, setStaff] = React.useState<Array<{ id: string; fullName: string; employeeCode: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [runModal, setRunModal] = React.useState(false);
  const [structModal, setStructModal] = React.useState(false);
  const [leaveModal, setLeaveModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [runForm, setRunForm] = React.useState({ month: "12", year: "2026", workingDays: "30" });
  const [structForm, setStructForm] = React.useState({ staffId: "", basicPay: "35000", hra: "12000", allowances: "5000", pfEnabled: true, pfPercent: "12", esiEnabled: false, esiPercent: "0.75", tdsPercent: "5" });
  const [leaveForm, setLeaveForm] = React.useState({ leaveTypeId: "", startDate: "", endDate: "", reason: "" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, lRes] = await Promise.all([
        fetch("/api/payroll/payslips"),
        fetch("/api/leaves"),
      ]);
      const pJson = await pRes.json();
      if (!pRes.ok) throw new Error(pJson.error || "Failed to load payslips");
      setPayslips(pJson.data ?? []);
      const lJson = await lRes.json();
      if (lRes.ok) {
        setLeaveTypes(lJson.leaveTypes ?? []);
        setLeaves(lJson.requests ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    load();
    if (canManagePayroll) {
      fetch("/api/academics/staff").then((r) => r.json()).then((j) => setStaff(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canManagePayroll]);

  async function saveStructure(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/payroll/structures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...structForm,
          basicPay: Number(structForm.basicPay),
          hra: Number(structForm.hra),
          allowances: Number(structForm.allowances),
          pfPercent: Number(structForm.pfPercent),
          esiPercent: Number(structForm.esiPercent),
          tdsPercent: Number(structForm.tdsPercent),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save salary structure"); return; }
      toast.success("Salary structure saved");
      setStructModal(false);
    } finally { setSubmitting(false); }
  }

  async function runPayroll(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/payroll/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: Number(runForm.month),
          year: Number(runForm.year),
          workingDays: Number(runForm.workingDays),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Payroll run failed"); return; }
      toast.success(`Generated ${json.count} payslip(s) with attendance/PF/ESI/TDS deductions!`);
      setRunModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function applyLeave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/leaves", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(leaveForm) });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to apply leave"); return; }
      toast.success("Leave request submitted");
      setLeaveModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function decideLeave(id: string, status: "APPROVED" | "REJECTED") {
    const res = await fetch(`/api/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) { toast.error("Action failed"); return; }
    toast.success(`Leave ${status.toLowerCase()}`);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payroll &amp; Leave Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Attendance-linked salary calculation, configurable PF/ESI/TDS, leave approvals, and payslip PDFs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canApplyLeave && (
            <Button variant="outline" onClick={() => { setLeaveForm({ leaveTypeId: leaveTypes[0]?.id ?? "", startDate: "", endDate: "", reason: "" }); setLeaveModal(true); }}>
              <Plus className="h-4 w-4" /> Apply Leave
            </Button>
          )}
          {canManagePayroll && (
            <>
              <Button variant="outline" onClick={() => { setStructForm({ ...structForm, staffId: staff[0]?.id ?? "" }); setStructModal(true); }}>
                Salary Structure
              </Button>
              <Button onClick={() => setRunModal(true)}>
                <Play className="h-4 w-4" /> Run Payroll
              </Button>
            </>
          )}
        </div>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "payslips" ? "default" : "ghost"} size="sm" onClick={() => setTab("payslips")}>Payslips ({payslips.length})</Button>
        <Button variant={tab === "leaves" ? "default" : "ghost"} size="sm" onClick={() => setTab("leaves")}>Leave Requests ({leaves.length})</Button>
      </div>

      <Card>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : tab === "payslips" ? (
          payslips.length === 0 ? (
            <EmptyState title="No payslips generated" description="Run monthly payroll to calculate attendance-linked salaries and generate PDFs." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 font-medium">Employee</th>
                    <th className="px-5 py-3 font-medium">Period</th>
                    <th className="px-5 py-3 font-medium text-right">Gross</th>
                    <th className="px-5 py-3 font-medium text-right">PF / ESI / TDS</th>
                    <th className="px-5 py-3 font-medium text-right">Net Payable</th>
                    <th className="px-5 py-3 font-medium text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payslips.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{p.staff.fullName}</p>
                        <p className="text-xs text-slate-500">{p.staff.employeeCode} · {p.unpaidLeaveDays} LOP</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-slate-700">{p.payrollRun.month}/{p.payrollRun.year}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">{formatINR(p.grossSalary)}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-xs text-slate-500">
                        {formatINR(Number(p.pfDeduction) + Number(p.esiDeduction) + Number(p.tdsDeduction))}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-bold text-emerald-700">{formatINR(p.netSalary)}</td>
                      <td className="px-5 py-3.5 text-right">
                        <a href={`/api/pdf/payslips/${p.id}`} target="_blank" rel="noreferrer">
                          <Button variant="outline" size="sm"><FileText className="h-3.5 w-3.5" /> PDF</Button>
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : leaves.length === 0 ? (
          <EmptyState title="No leave requests" description="Staff leave applications appear here for approval." />
        ) : (
          <div className="divide-y divide-slate-100">
            {leaves.map((l) => (
              <div key={l.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{l.staff.fullName} · {l.leaveType.name} ({l.totalDays} day{l.totalDays > 1 ? "s" : ""})</p>
                  <p className="text-slate-500">{formatDate(l.startDate)} → {formatDate(l.endDate)} · {l.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={l.status === "APPROVED" ? "success" : l.status === "REJECTED" ? "danger" : "warning"}>{l.status}</Badge>
                  {canApproveLeave && l.status === "PENDING" && (
                    <>
                      <Button variant="ghost" size="icon" onClick={() => decideLeave(l.id, "APPROVED")}><CheckCircle2 className="h-4 w-4 text-emerald-600" /></Button>
                      <Button variant="ghost" size="icon" onClick={() => decideLeave(l.id, "REJECTED")}><XCircle className="h-4 w-4 text-red-600" /></Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={runModal} onClose={() => setRunModal(false)} title="Run Monthly Payroll">
        <form onSubmit={runPayroll} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Month (1–12)</Label><Input type="number" min={1} max={12} value={runForm.month} onChange={(e) => setRunForm({ ...runForm, month: e.target.value })} required /></div>
            <div><Label>Year</Label><Input type="number" min={2020} max={2050} value={runForm.year} onChange={(e) => setRunForm({ ...runForm, year: e.target.value })} required /></div>
            <div><Label>Working Days</Label><Input type="number" min={1} max={31} value={runForm.workingDays} onChange={(e) => setRunForm({ ...runForm, workingDays: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setRunModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Run &amp; Generate Payslips</Button></div>
        </form>
      </Modal>

      <Modal open={structModal} onClose={() => setStructModal(false)} title="Configure Salary Structure">
        <form onSubmit={saveStructure} className="space-y-4">
          <div><Label>Staff Member *</Label><Select value={structForm.staffId} onChange={(e) => setStructForm({ ...structForm, staffId: e.target.value })} required>{staff.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.employeeCode})</option>)}</Select></div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Basic Pay</Label><Input type="number" value={structForm.basicPay} onChange={(e) => setStructForm({ ...structForm, basicPay: e.target.value })} required /></div>
            <div><Label>HRA</Label><Input type="number" value={structForm.hra} onChange={(e) => setStructForm({ ...structForm, hra: e.target.value })} /></div>
            <div><Label>Allowances</Label><Input type="number" value={structForm.allowances} onChange={(e) => setStructForm({ ...structForm, allowances: e.target.value })} /></div>
            <div><Label>PF (%)</Label><Input type="number" step="0.01" value={structForm.pfPercent} onChange={(e) => setStructForm({ ...structForm, pfPercent: e.target.value })} /></div>
            <div><Label>ESI (%)</Label><Input type="number" step="0.01" value={structForm.esiPercent} onChange={(e) => setStructForm({ ...structForm, esiPercent: e.target.value })} /></div>
            <div><Label>TDS (%)</Label><Input type="number" step="0.01" value={structForm.tdsPercent} onChange={(e) => setStructForm({ ...structForm, tdsPercent: e.target.value })} /></div>
          </div>
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={structForm.pfEnabled} onChange={(e) => setStructForm({ ...structForm, pfEnabled: e.target.checked })} /> Enable PF</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={structForm.esiEnabled} onChange={(e) => setStructForm({ ...structForm, esiEnabled: e.target.checked })} /> Enable ESI</label>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setStructModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Save Structure</Button></div>
        </form>
      </Modal>

      <Modal open={leaveModal} onClose={() => setLeaveModal(false)} title="Apply for Leave">
        <form onSubmit={applyLeave} className="space-y-4">
          <div><Label>Leave Type *</Label><Select value={leaveForm.leaveTypeId} onChange={(e) => setLeaveForm({ ...leaveForm, leaveTypeId: e.target.value })} required>{leaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name} ({lt.isPaid ? "Paid" : "Unpaid"})</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>From *</Label><Input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} required /></div>
            <div><Label>To *</Label><Input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} required /></div>
          </div>
          <div><Label>Reason *</Label><Textarea rows={2} value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} required /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setLeaveModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Submit Request</Button></div>
        </form>
      </Modal>
    </div>
  );
}
