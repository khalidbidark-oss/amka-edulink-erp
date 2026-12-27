"use client";

import * as React from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Play,
  Plus,
  Trash2,
  Unlock,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { getIstDateKey } from "@/lib/ist-date";
import { formatDate, formatINR } from "@/lib/utils";

type PayTab = "runs" | "structures" | "leaves" | "policies" | "advances";

interface PayrollRunRow {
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

interface PayslipRow {
  id: string;
  workingDays: number;
  presentDays?: string;
  unpaidLeaveDays: number;
  grossSalary: string;
  leaveDeduction: string;
  pfDeduction: string;
  esiDeduction: string;
  ptDeduction?: string;
  tdsDeduction: string;
  advanceEmi?: string;
  netSalary: string;
  payrollRun: { id?: string; month: number; year: number; status: string };
  staff: { employeeCode: string; fullName: string; department: string };
}

interface StaffStructRow {
  staffId: string;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  facultyCategory: string;
  bankName: string | null;
  bankAccountNo: string | null;
  bankIfsc: string | null;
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

interface AdvanceRow {
  id: string;
  issueDate: string;
  amount: number;
  monthlyEmi: number;
  remainingBalance: number;
  startMonth: number;
  startYear: number;
  reason: string;
  status: string;
  staff: { fullName: string; employeeCode: string; department: string };
}

export function PayrollClient({
  isSuperAdmin,
  canManagePayroll,
  canApplyLeave,
  canApproveLeave,
  colleges,
  accountBooks,
}: {
  isSuperAdmin: boolean;
  canManagePayroll: boolean;
  canApplyLeave: boolean;
  canApproveLeave: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  accountBooks: Array<{ id: string; label: string }>;
}) {
  const [tab, setTab] = React.useState<PayTab>("runs");
  const [runs, setRuns] = React.useState<PayrollRunRow[]>([]);
  const [payslips, setPayslips] = React.useState<PayslipRow[]>([]);
  const [staffStructs, setStaffStructs] = React.useState<StaffStructRow[]>([]);
  const [leaveTypes, setLeaveTypes] = React.useState<Array<{ id: string; name: string; annualQuota?: number; isPaid: boolean }>>([]);
  const [leaves, setLeaves] = React.useState<LeaveRow[]>([]);
  const [advances, setAdvances] = React.useState<AdvanceRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Modals
  const [runModal, setRunModal] = React.useState(false);
  const [payModal, setPayModal] = React.useState<PayrollRunRow | null>(null);
  const [structModal, setStructModal] = React.useState(false);
  const [leaveModal, setLeaveModal] = React.useState(false);
  const [advModal, setAdvModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const now = new Date();
  const [runForm, setRunForm] = React.useState({
    collegeId: colleges[0]?.id ?? "",
    month: String(now.getMonth() + 1),
    year: String(now.getFullYear()),
    workingDays: "30",
  });
  const [payForm, setPayForm] = React.useState({
    payoutDate: getIstDateKey(),
    payoutBookId: accountBooks[0]?.id ?? "",
    batchUtr: "",
  });
  const [structForm, setStructForm] = React.useState({
    staffId: "",
    basicPay: "30000",
    hra: "10000",
    da: "0",
    conveyance: "2000",
    specialAllowance: "3000",
    pfEnabled: true,
    pfPercent: "12",
    esiEnabled: false,
    esiPercent: "0.75",
    ptEnabled: true,
    ptAmount: "200",
    tdsPercent: "0",
    taxRegime: "NEW" as "NEW" | "OLD",
    uanNumber: "",
    esiNumber: "",
  });
  const [leaveForm, setLeaveForm] = React.useState({ leaveTypeId: "", startDate: "", endDate: "", reason: "" });
  const [advForm, setAdvForm] = React.useState({
    staffId: "",
    amount: "",
    monthlyEmi: "",
    startMonth: String(now.getMonth() + 1),
    startYear: String(now.getFullYear()),
    sourceBookId: accountBooks[0]?.id ?? "",
    reason: "",
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, lRes, rRes, sRes, aRes] = await Promise.all([
        fetch("/api/payroll/payslips", { cache: "no-store" }),
        fetch("/api/leaves", { cache: "no-store" }),
        canManagePayroll ? fetch("/api/payroll/run", { cache: "no-store" }) : Promise.resolve(null),
        canManagePayroll ? fetch("/api/payroll/structures", { cache: "no-store" }) : Promise.resolve(null),
        canManagePayroll ? fetch("/api/payroll/advances", { cache: "no-store" }) : Promise.resolve(null),
      ]);
      const pJson = await pRes.json();
      if (!pRes.ok) throw new Error(pJson.error || "Failed to load payslips");
      setPayslips(pJson.data ?? []);
      const lJson = await lRes.json();
      if (lRes.ok) {
        setLeaveTypes(lJson.leaveTypes ?? []);
        setLeaves(lJson.requests ?? []);
      }
      if (rRes?.ok) { const j = await rRes.json(); setRuns(j.data ?? []); }
      if (sRes?.ok) { const j = await sRes.json(); setStaffStructs(j.data ?? []); }
      if (aRes?.ok) { const j = await aRes.json(); setAdvances(j.data ?? []); }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally { setLoading(false); }
  }, [canManagePayroll]);

  React.useEffect(() => { load(); }, [load]);

  const activeStaffCount = staffStructs.filter((s) => s.structure !== null).length;
  const currentMonthNet = runs[0]?.totalNet ?? 0;
  const pendingLeavesCount = leaves.filter((l) => l.status === "PENDING").length;
  const activeAdvancesTotal = advances
    .filter((a) => a.status === "ACTIVE")
    .reduce((s, a) => s + a.remainingBalance, 0);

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
          da: Number(structForm.da),
          conveyance: Number(structForm.conveyance),
          specialAllowance: Number(structForm.specialAllowance),
          pfPercent: Number(structForm.pfPercent),
          esiPercent: Number(structForm.esiPercent),
          ptAmount: Number(structForm.ptAmount),
          tdsPercent: Number(structForm.tdsPercent),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save salary structure"); return; }
      toast.success(json.message || "Salary structure saved!");
      setStructModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function generatePayroll(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/payroll/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: runForm.collegeId || undefined,
          month: Number(runForm.month),
          year: Number(runForm.year),
          workingDays: Number(runForm.workingDays),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Payroll generation failed"); return; }
      toast.success(json.message || "Draft payroll generated!");
      setRunModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function runAction(runId: string, action: "APPROVE_LOCK" | "UNLOCK" | "DELETE") {
    if (action === "DELETE") {
      if (!confirm("Permanently delete this payroll run?")) return;
      const res = await fetch(`/api/payroll/run/${runId}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { toast.success(j.message || "Deleted"); load(); }
      else toast.error(j.error || "Failed");
      return;
    }
    const res = await fetch(`/api/payroll/run/${runId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Updated"); load(); }
    else toast.error(j.error || "Failed");
  }

  async function markPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!payModal) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/payroll/run/${payModal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_PAID", ...payForm }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "Failed to mark Paid"); return; }
      toast.success(j.message || "Marked Paid & posted to Accounts!");
      setPayModal(null);
      load();
    } finally { setSubmitting(false); }
  }

  async function applyLeave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leaveForm),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to apply leave"); return; }
      toast.success("Leave request submitted!");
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
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(j.error || "Action failed"); return; }
    toast.success(j.message || `Leave ${status.toLowerCase()}`);
    load();
  }

  async function saveAdvance(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/payroll/advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...advForm,
          amount: Number(advForm.amount),
          monthlyEmi: Number(advForm.monthlyEmi),
          startMonth: Number(advForm.startMonth),
          startYear: Number(advForm.startYear),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "Failed to issue advance"); return; }
      toast.success(j.message || "Advance issued!");
      setAdvModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  function openEditStructure(row: StaffStructRow) {
    const s = row.structure;
    setStructForm({
      staffId: row.staffId,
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
      taxRegime: (s?.taxRegime === "OLD" ? "OLD" : "NEW"),
      uanNumber: s?.uanNumber ?? "",
      esiNumber: s?.esiNumber ?? "",
    });
    setStructModal(true);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Payroll &amp; Leave Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {canManagePayroll
              ? "Attendance-linked Indian payroll (EPF, ESI, Karnataka PT, TDS, Advance EMI), Leave auto-sync & NEFT bank payout."
              : "Self-service portal — apply for leave, check balance, and download your approved Payslip PDFs."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canApplyLeave && (
            <Button variant="outline" size="sm" onClick={() => { setLeaveForm({ leaveTypeId: leaveTypes[0]?.id ?? "", startDate: "", endDate: "", reason: "" }); setLeaveModal(true); }}>
              <Plus className="h-4 w-4" /> Apply Leave
            </Button>
          )}
          {canManagePayroll && (
            <Button size="sm" onClick={() => setRunModal(true)}>
              <Play className="h-4 w-4" /> Generate Draft Payroll
            </Button>
          )}
        </div>
      </div>

      {/* Top Live KPIs */}
      {canManagePayroll && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
          <StatCard label="Payroll Staff" value={activeStaffCount} hint={`${staffStructs.length} active faculty/staff`} icon={<Users className="h-4 w-4" />} accent="blue" />
          <StatCard label="Latest Run Net" value={formatINR(currentMonthNet)} hint={runs[0] ? `${runs[0].month}/${runs[0].year}` : "No runs yet"} icon={<Wallet className="h-4 w-4" />} accent="emerald" />
          <StatCard label="Pending Leaves" value={pendingLeavesCount} hint="Awaiting approval" icon={<CheckCircle2 className="h-4 w-4" />} accent="amber" />
          <StatCard label="Active Advances" value={formatINR(activeAdvancesTotal)} hint="Auto-deducted via EMI" icon={<FileSpreadsheet className="h-4 w-4" />} accent="indigo" />
          <StatCard label="Latest Status" value={runs[0]?.status ?? "Not Run"} hint="Approve/Lock: Super Admin" icon={<Lock className="h-4 w-4" />} accent="slate" />
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* 5 Modern Tabs (Self-service sees Payslips + Leaves only) */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
        <Button size="sm" variant={tab === "runs" ? "default" : "ghost"} onClick={() => setTab("runs")}>
          1. Monthly Payroll &amp; Payslips ({payslips.length})
        </Button>
        {canManagePayroll && (
          <Button size="sm" variant={tab === "structures" ? "default" : "ghost"} onClick={() => setTab("structures")}>
            2. Salary Structures ({staffStructs.length})
          </Button>
        )}
        <Button size="sm" variant={tab === "leaves" ? "default" : "ghost"} onClick={() => setTab("leaves")}>
          3. Leave Requests ({leaves.length})
        </Button>
        {canManagePayroll && (
          <>
            <Button size="sm" variant={tab === "policies" ? "default" : "ghost"} onClick={() => setTab("policies")}>
              4. Leave Policies
            </Button>
            <Button size="sm" variant={tab === "advances" ? "default" : "ghost"} onClick={() => setTab("advances")}>
              5. Staff Advances ({advances.length})
            </Button>
          </>
        )}
      </div>

      {/* TAB 1: Monthly Payroll Runs & Payslips */}
      {tab === "runs" && (
        <div className="space-y-4">
          {canManagePayroll && runs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Payroll Runs &amp; Bank Payouts</CardTitle>
                <CardDescription>Approve &amp; Lock is strictly Super Admin-only. Marking Paid auto-posts to Accounts.</CardDescription>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                    <tr>
                      <th className="px-4 py-3">Period / College</th>
                      <th className="px-4 py-3 text-right">Staff</th>
                      <th className="px-4 py-3 text-right">Total Net</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {runs.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{r.month}/{r.year}</p>
                          <p className="text-slate-500">{r.collegeName} ({r.collegeCode})</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.payslipsCount}</td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">{formatINR(r.totalNet)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={r.status === "PAID" ? "success" : r.status === "APPROVED_LOCKED" ? "info" : "warning"}>
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <a href={`/api/payroll/bank-payout?runId=${r.id}`}>
                              <Button size="sm" variant="outline"><Download className="h-3.5 w-3.5" /> NEFT Excel</Button>
                            </a>
                            {isSuperAdmin && r.status === "DRAFT" && (
                              <Button size="sm" onClick={() => runAction(r.id, "APPROVE_LOCK")}>
                                <Lock className="h-3.5 w-3.5" /> Approve &amp; Lock
                              </Button>
                            )}
                            {isSuperAdmin && r.status === "APPROVED_LOCKED" && (
                              <Button size="sm" variant="outline" onClick={() => runAction(r.id, "UNLOCK")}>
                                <Unlock className="h-3.5 w-3.5" /> Unlock
                              </Button>
                            )}
                            {r.status !== "PAID" && (
                              <Button size="sm" variant="outline" onClick={() => { setPayModal(r); setPayForm({ payoutDate: getIstDateKey(), payoutBookId: accountBooks[0]?.id ?? "", batchUtr: "" }); }}>
                                Mark Paid
                              </Button>
                            )}
                            {isSuperAdmin && r.status !== "PAID" && (
                              <Button size="icon" variant="ghost" className="text-red-600" onClick={() => runAction(r.id, "DELETE")}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card>
            {loading ? (
              <TableSkeleton rows={4} cols={6} />
            ) : payslips.length === 0 ? (
              <EmptyState title="No payslips generated yet" description="Generate a Draft Payroll run to calculate attendance-linked salaries and PDFs." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                    <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3 text-right">Gross</th>
                      <th className="px-4 py-3 text-right">LOP / PF / ESI / PT / TDS / EMI</th>
                      <th className="px-4 py-3 text-right">Net Payable</th>
                      <th className="px-4 py-3 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payslips.map((p) => {
                      const deds =
                        Number(p.leaveDeduction) +
                        Number(p.pfDeduction) +
                        Number(p.esiDeduction) +
                        Number(p.ptDeduction ?? 0) +
                        Number(p.tdsDeduction) +
                        Number(p.advanceEmi ?? 0);
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{p.staff.fullName}</p>
                            <p className="text-slate-500">{p.staff.employeeCode} · {p.unpaidLeaveDays} LOP</p>
                          </td>
                          <td className="px-4 py-3">{p.payrollRun.month}/{p.payrollRun.year}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{formatINR(p.grossSalary)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-red-700">−{formatINR(deds)}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">{formatINR(p.netSalary)}</td>
                          <td className="px-4 py-3 text-right">
                            <a href={`/api/pdf/payslips/${p.id}`} target="_blank" rel="noreferrer">
                              <Button variant="outline" size="sm"><FileText className="h-3.5 w-3.5" /> PDF</Button>
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: Salary Structures */}
      {tab === "structures" && canManagePayroll && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                <tr>
                  <th className="px-4 py-3">Faculty / Staff (Synced)</th>
                  <th className="px-4 py-3 text-right">Gross (₹)</th>
                  <th className="px-4 py-3">Statutory Deductions</th>
                  <th className="px-4 py-3">Bank / IFSC</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffStructs.map((row) => {
                  const s = row.structure;
                  const gross = s ? s.basicPay + s.hra + s.da + s.conveyance + s.specialAllowance + s.allowances : 0;
                  return (
                    <tr key={row.staffId}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{row.fullName}</p>
                        <p className="text-slate-500">{row.employeeCode} · {row.designation} · {row.collegeName}</p>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold">{s ? formatINR(gross) : "Not Set"}</td>
                      <td className="px-4 py-3">
                        {s ? (
                          <div className="flex flex-wrap gap-1">
                            {s.pfEnabled && <Badge variant="info">EPF {s.pfPercent}%</Badge>}
                            {s.esiEnabled && <Badge variant="muted">ESI {s.esiPercent}%</Badge>}
                            {s.ptEnabled && <Badge variant="warning">PT ₹{s.ptAmount}</Badge>}
                            {s.tdsPercent > 0 && <Badge variant="default">TDS {s.tdsPercent}%</Badge>}
                          </div>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.bankName ? `${row.bankName} · ${row.bankIfsc ?? ""}` : "Pending in /faculty"}</td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => openEditStructure(row)}>
                          {s ? "Edit" : "Configure"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: Leave Requests & Approvals */}
      {tab === "leaves" && (
        <Card>
          {leaves.length === 0 ? (
            <EmptyState title="No leave requests" description="Approved leaves automatically mark LEAVE inside /attendance." />
          ) : (
            <div className="divide-y divide-slate-100">
              {leaves.map((l) => (
                <div key={l.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {l.staff.fullName} · {l.leaveType.name} ({l.totalDays} day{l.totalDays > 1 ? "s" : ""})
                    </p>
                    <p className="text-slate-500">{formatDate(l.startDate)} → {formatDate(l.endDate)} · {l.reason}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={l.status === "APPROVED" ? "success" : l.status === "REJECTED" ? "danger" : "warning"}>{l.status}</Badge>
                    {canApproveLeave && l.status === "PENDING" && (
                      <>
                        <Button variant="ghost" size="icon" title="Approve & Sync to Attendance" onClick={() => decideLeave(l.id, "APPROVED")}><CheckCircle2 className="h-4 w-4 text-emerald-600" /></Button>
                        <Button variant="ghost" size="icon" title="Reject" onClick={() => decideLeave(l.id, "REJECTED")}><XCircle className="h-4 w-4 text-red-600" /></Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: Leave Policies */}
      {tab === "policies" && canManagePayroll && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Standard Annual Leave Policies</CardTitle>
            <CardDescription>Approving any paid leave automatically protects staff from Absent / LOP inside Attendance.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {leaveTypes.map((lt) => (
              <div key={lt.id} className="rounded-xl border border-slate-200 p-4">
                <p className="font-semibold text-slate-900 text-sm">{lt.name}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Quota: <strong>{lt.annualQuota ?? 12} days/year</strong> · {lt.isPaid ? "Paid Leave" : "Unpaid (LOP)"}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: Staff Advances & Loans */}
      {tab === "advances" && canManagePayroll && (
        <Card>
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Staff Advances &amp; Loans</h2>
              <p className="text-xs text-slate-500">Monthly EMI is auto-deducted during Payroll Run &amp; reduces remaining balance on Mark Paid.</p>
            </div>
            <Button size="sm" onClick={() => { setAdvForm({ ...advForm, staffId: staffStructs[0]?.staffId ?? "" }); setAdvModal(true); }}>
              <Plus className="h-3.5 w-3.5" /> Issue Advance
            </Button>
          </div>
          {advances.length === 0 ? (
            <EmptyState title="No staff advances issued" description="Issue an advance here to auto-deduct EMI from monthly payroll." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                  <tr>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Issued Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Monthly EMI</th>
                    <th className="px-4 py-3 text-right">Remaining</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {advances.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-semibold">{a.staff.fullName} ({a.staff.employeeCode})</td>
                      <td className="px-4 py-3">{a.issueDate}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(a.amount)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(a.monthlyEmi)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-amber-700">{formatINR(a.remainingBalance)}</td>
                      <td className="px-4 py-3"><Badge variant={a.status === "ACTIVE" ? "warning" : "success"}>{a.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Modals */}
      <Modal open={runModal} onClose={() => setRunModal(false)} title="Generate Draft Monthly Payroll">
        <form onSubmit={generatePayroll} className="space-y-4">
          {isSuperAdmin && colleges.length > 0 && (
            <div>
              <Label>College *</Label>
              <Select value={runForm.collegeId} onChange={(e) => setRunForm({ ...runForm, collegeId: e.target.value })}>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </Select>
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Month (1–12)</Label><Input type="number" min={1} max={12} value={runForm.month} onChange={(e) => setRunForm({ ...runForm, month: e.target.value })} required /></div>
            <div><Label>Year</Label><Input type="number" min={2020} max={2050} value={runForm.year} onChange={(e) => setRunForm({ ...runForm, year: e.target.value })} required /></div>
            <div><Label>Working Days</Label><Input type="number" min={1} max={31} value={runForm.workingDays} onChange={(e) => setRunForm({ ...runForm, workingDays: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRunModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Generating Payroll..." : "Generate Draft Payroll"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title="Mark Payroll Paid & Post to Accounts">
        {payModal && (
          <form onSubmit={markPaid} className="space-y-4">
            <p className="text-xs text-slate-600">
              Payout for <strong>{payModal.month}/{payModal.year}</strong> — Total Net: <strong>{formatINR(payModal.totalNet)}</strong>
            </p>
            <div>
              <Label>From Bank / Cash Account *</Label>
              <Select value={payForm.payoutBookId} onChange={(e) => setPayForm({ ...payForm, payoutBookId: e.target.value })} required>
                {accountBooks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Payout Date *</Label><Input type="date" value={payForm.payoutDate} onChange={(e) => setPayForm({ ...payForm, payoutDate: e.target.value })} required /></div>
              <div><Label>Batch UTR / Ref No.</Label><Input value={payForm.batchUtr} onChange={(e) => setPayForm({ ...payForm, batchUtr: e.target.value })} placeholder="Optional" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPayModal(null)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Posting..." : "Confirm Paid & Post Voucher"}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={structModal} onClose={() => setStructModal(false)} title="Configure 2026 Indian Salary Structure" size="lg">
        <form onSubmit={saveStructure} className="space-y-4">
          <div>
            <Label>Staff Member *</Label>
            <Select value={structForm.staffId} onChange={(e) => setStructForm({ ...structForm, staffId: e.target.value })} required>
              {staffStructs.map((s) => <option key={s.staffId} value={s.staffId}>{s.fullName} ({s.employeeCode})</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div><Label>Basic Pay</Label><Input type="number" value={structForm.basicPay} onChange={(e) => setStructForm({ ...structForm, basicPay: e.target.value })} required /></div>
            <div><Label>HRA</Label><Input type="number" value={structForm.hra} onChange={(e) => setStructForm({ ...structForm, hra: e.target.value })} /></div>
            <div><Label>DA</Label><Input type="number" value={structForm.da} onChange={(e) => setStructForm({ ...structForm, da: e.target.value })} /></div>
            <div><Label>Conveyance</Label><Input type="number" value={structForm.conveyance} onChange={(e) => setStructForm({ ...structForm, conveyance: e.target.value })} /></div>
            <div><Label>Special Allow.</Label><Input type="number" value={structForm.specialAllowance} onChange={(e) => setStructForm({ ...structForm, specialAllowance: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><Label>EPF %</Label><Input type="number" step="0.01" value={structForm.pfPercent} onChange={(e) => setStructForm({ ...structForm, pfPercent: e.target.value })} /></div>
            <div><Label>ESI %</Label><Input type="number" step="0.01" value={structForm.esiPercent} onChange={(e) => setStructForm({ ...structForm, esiPercent: e.target.value })} /></div>
            <div><Label>Karnataka PT (₹)</Label><Input type="number" value={structForm.ptAmount} onChange={(e) => setStructForm({ ...structForm, ptAmount: e.target.value })} /></div>
            <div><Label>TDS %</Label><Input type="number" step="0.01" value={structForm.tdsPercent} onChange={(e) => setStructForm({ ...structForm, tdsPercent: e.target.value })} /></div>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={structForm.pfEnabled} onChange={(e) => setStructForm({ ...structForm, pfEnabled: e.target.checked })} /> Enable EPF (12%+12%)</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={structForm.esiEnabled} onChange={(e) => setStructForm({ ...structForm, esiEnabled: e.target.checked })} /> Enable ESI (Gross ≤ ₹21k)</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={structForm.ptEnabled} onChange={(e) => setStructForm({ ...structForm, ptEnabled: e.target.checked })} /> Enable Karnataka PT (Gross ≥ ₹25k)</label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Tax Regime</Label><Select value={structForm.taxRegime} onChange={(e) => setStructForm({ ...structForm, taxRegime: e.target.value as "NEW" | "OLD" })}><option value="NEW">New Regime</option><option value="OLD">Old Regime</option></Select></div>
            <div><Label>UAN Number</Label><Input value={structForm.uanNumber} onChange={(e) => setStructForm({ ...structForm, uanNumber: e.target.value })} /></div>
            <div><Label>ESI Number</Label><Input value={structForm.esiNumber} onChange={(e) => setStructForm({ ...structForm, esiNumber: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStructModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Salary Structure"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={leaveModal} onClose={() => setLeaveModal(false)} title="Apply for Leave">
        <form onSubmit={applyLeave} className="space-y-4">
          <div>
            <Label>Leave Type *</Label>
            <Select value={leaveForm.leaveTypeId} onChange={(e) => setLeaveForm({ ...leaveForm, leaveTypeId: e.target.value })} required>
              {leaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name} ({lt.isPaid ? "Paid" : "Unpaid"})</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>From *</Label><Input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} required /></div>
            <div><Label>To *</Label><Input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} required /></div>
          </div>
          <div><Label>Reason *</Label><Textarea rows={2} value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} required /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLeaveModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Submitting..." : "Submit Request"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={advModal} onClose={() => setAdvModal(false)} title="Issue Staff Advance / Loan">
        <form onSubmit={saveAdvance} className="space-y-3.5">
          <div>
            <Label>Staff Member *</Label>
            <Select value={advForm.staffId} onChange={(e) => setAdvForm({ ...advForm, staffId: e.target.value })} required>
              {staffStructs.map((s) => <option key={s.staffId} value={s.staffId}>{s.fullName} ({s.employeeCode})</option>)}
            </Select>
          </div>
          <div>
            <Label>From Account Book *</Label>
            <Select value={advForm.sourceBookId} onChange={(e) => setAdvForm({ ...advForm, sourceBookId: e.target.value })} required>
              {accountBooks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Advance Amount (₹) *</Label><Input type="number" min={1} value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })} required /></div>
            <div><Label>Monthly EMI (₹) *</Label><Input type="number" min={1} value={advForm.monthlyEmi} onChange={(e) => setAdvForm({ ...advForm, monthlyEmi: e.target.value })} required /></div>
            <div><Label>Start Month</Label><Input type="number" min={1} max={12} value={advForm.startMonth} onChange={(e) => setAdvForm({ ...advForm, startMonth: e.target.value })} required /></div>
            <div><Label>Start Year</Label><Input type="number" min={2020} max={2050} value={advForm.startYear} onChange={(e) => setAdvForm({ ...advForm, startYear: e.target.value })} required /></div>
          </div>
          <div><Label>Reason *</Label><Input value={advForm.reason} onChange={(e) => setAdvForm({ ...advForm, reason: e.target.value })} placeholder="Medical / Personal advance" required /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdvModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Issuing..." : "Issue Advance"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
