"use client";

import * as React from "react";
import {
  CalendarDays,
  CheckCircle2,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import {
  ApplyLeaveModal,
  EditPayslipModal,
  GeneratePayrollModal,
  IssueAdvanceModal,
  MarkPaidModal,
  type PayrollRunRow,
  type PayslipRow,
  SalaryStructureModal,
  type StaffStructRow,
} from "@/components/modules/payroll-modals";
import {
  buildPayslipWhatsAppText,
  computeLiveCtcPreview,
  formatMonthYear,
} from "@/lib/payroll-2026";
import { cn, formatDate, formatINR } from "@/lib/utils";

type PayTab = "runs" | "structures" | "leaves" | "policies" | "advances" | "reports";

interface LeaveTypeRow {
  id: string;
  collegeId: string;
  code?: string | null;
  name: string;
  annualQuota: number;
  isPaid: boolean;
}

interface LeaveRow {
  id: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  isHalfDay?: boolean;
  reason: string;
  status: string;
  decisionRemarks?: string | null;
  staff: { fullName: string; employeeCode: string; designation?: string };
  leaveType: { name: string; code?: string | null; isPaid: boolean };
}

interface LeaveBalanceStaff {
  staffId: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  collegeCode: string;
  balances: Array<{ leaveTypeId: string; code: string; name: string; isPaid: boolean; annualQuota: number; usedDays: number; remainingDays: number }>;
}

interface HolidayRow {
  id: string;
  collegeId: string | null;
  collegeLabel: string;
  holidayDate: string;
  title: string;
  holidayType: string;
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

function waLink(phone: string, text: string) {
  const d = (phone || "").replace(/\D/g, "");
  return `https://wa.me/${d.length === 10 ? `91${d}` : d}?text=${encodeURIComponent(text)}`;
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
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [runs, setRuns] = React.useState<PayrollRunRow[]>([]);
  const [payslips, setPayslips] = React.useState<PayslipRow[]>([]);
  const [staffStructs, setStaffStructs] = React.useState<StaffStructRow[]>([]);
  const [leaveTypes, setLeaveTypes] = React.useState<LeaveTypeRow[]>([]);
  const [leaves, setLeaves] = React.useState<LeaveRow[]>([]);
  const [balances, setBalances] = React.useState<LeaveBalanceStaff[]>([]);
  const [holidays, setHolidays] = React.useState<HolidayRow[]>([]);
  const [advances, setAdvances] = React.useState<AdvanceRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Modals
  const [runModal, setRunModal] = React.useState(false);
  const [payModal, setPayModal] = React.useState<PayrollRunRow | null>(null);
  const [structModal, setStructModal] = React.useState<{ open: boolean; row: StaffStructRow | null }>({ open: false, row: null });
  const [editSlip, setEditSlip] = React.useState<PayslipRow | null>(null);
  const [leaveModal, setLeaveModal] = React.useState(false);
  const [advModal, setAdvModal] = React.useState(false);

  // Inline Policy & Holiday forms
  const [ltForm, setLtForm] = React.useState({ code: "", name: "", annualQuota: "12", isPaid: true });
  const [holForm, setHolForm] = React.useState({ holidayDate: "2026-01-26", title: "", holidayType: "FESTIVAL", collegeId: "" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const colQs = collegeFilter ? `?collegeId=${encodeURIComponent(collegeFilter)}` : "";
      const [pRes, lRes, bRes, hRes, rRes, sRes, aRes] = await Promise.all([
        fetch(`/api/payroll/payslips${colQs}`, { cache: "no-store" }),
        fetch(`/api/leaves${colQs}`, { cache: "no-store" }),
        fetch(`/api/leaves/balances${colQs}`, { cache: "no-store" }),
        fetch(`/api/leaves/holidays${colQs}`, { cache: "no-store" }),
        canManagePayroll ? fetch(`/api/payroll/run${colQs}`, { cache: "no-store" }) : Promise.resolve(null),
        canManagePayroll ? fetch(`/api/payroll/structures${colQs}`, { cache: "no-store" }) : Promise.resolve(null),
        canManagePayroll ? fetch(`/api/payroll/advances`, { cache: "no-store" }) : Promise.resolve(null),
      ]);
      const pJson = await pRes.json();
      if (!pRes.ok) throw new Error(pJson.error || "Failed to load payslips.");
      setPayslips(pJson.data ?? []);
      if (lRes.ok) {
        const j = await lRes.json();
        setLeaveTypes(j.leaveTypes ?? []);
        setLeaves(j.requests ?? []);
      }
      if (bRes.ok) { const j = await bRes.json(); setBalances(j.data ?? []); }
      if (hRes.ok) { const j = await hRes.json(); setHolidays(j.data ?? []); }
      if (rRes?.ok) { const j = await rRes.json(); setRuns(j.data ?? []); }
      if (sRes?.ok) { const j = await sRes.json(); setStaffStructs(j.data ?? []); }
      if (aRes?.ok) { const j = await aRes.json(); setAdvances(j.data ?? []); }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally { setLoading(false); }
  }, [canManagePayroll, collegeFilter]);

  React.useEffect(() => { void load(); }, [load]);

  const activePayrollStaff = staffStructs.filter((s) => s.structure !== null).length;
  const totalMonthlyCtc = staffStructs.reduce((sum, r) => {
    if (!r.structure) return sum;
    return sum + computeLiveCtcPreview({
      basicPay: r.structure.basicPay,
      hra: r.structure.hra,
      da: r.structure.da,
      conveyance: r.structure.conveyance,
      specialAllowance: r.structure.specialAllowance + r.structure.allowances,
      pfEnabled: r.structure.pfEnabled,
      pfPercent: r.structure.pfPercent,
      esiEnabled: r.structure.esiEnabled,
      esiPercent: r.structure.esiPercent,
      ptEnabled: r.structure.ptEnabled,
      ptAmount: r.structure.ptAmount,
      tdsPercent: r.structure.tdsPercent,
    }).monthlyCtc;
  }, 0);
  const latestNet = runs[0]?.totalNet ?? 0;
  const totalStatutory = payslips
    .filter((p) => !runs[0] || p.payrollRun.id === runs[0].id)
    .reduce((s, p) => s + Number(p.pfDeduction) + Number(p.esiDeduction) + Number(p.ptDeduction ?? 0) + Number(p.tdsDeduction), 0);
  const pendingLeaves = leaves.filter((l) => l.status === "PENDING").length;
  const activeAdvBal = advances.filter((a) => a.status === "ACTIVE").reduce((s, a) => s + a.remainingBalance, 0);

  async function runAction(runId: string, action: "APPROVE_LOCK" | "UNLOCK" | "DELETE") {
    if (action === "DELETE") {
      if (!confirm("Permanently delete this payroll run?")) return;
      const res = await fetch(`/api/payroll/run/${runId}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { toast.success(j.message || "Deleted"); await load(); } else toast.error(j.error || "Failed");
      return;
    }
    const res = await fetch(`/api/payroll/run/${runId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Updated"); await load(); } else toast.error(j.error || "Failed");
  }

  async function decideLeave(id: string, status: "APPROVED" | "REJECTED") {
    const remarks = status === "REJECTED" ? window.prompt("Optional rejection remark:") || "" : "";
    const res = await fetch(`/api/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, remarks }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(j.error || "Action failed.");
    toast.success(j.message || `Leave ${status.toLowerCase()}`);
    await load();
  }

  async function deleteLeave(id: string) {
    if (!confirm("Delete this leave request?")) return;
    const res = await fetch(`/api/leaves/${id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success("Deleted."); await load(); } else toast.error(j.error || "Failed");
  }

  async function saveLeaveType(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/leaves/types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        collegeId: collegeFilter || colleges[0]?.id,
        code: ltForm.code.trim().toUpperCase(),
        name: ltForm.name.trim(),
        annualQuota: Number(ltForm.annualQuota || 12),
        isPaid: ltForm.isPaid,
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(j.error || "Failed.");
    toast.success(j.message || "Saved!");
    setLtForm({ code: "", name: "", annualQuota: "12", isPaid: true });
    await load();
  }

  async function deleteLeaveType(id: string) {
    if (!confirm("Delete this leave policy?")) return;
    const res = await fetch(`/api/leaves/types?id=${id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success("Deleted."); await load(); } else toast.error(j.error || "Failed");
  }

  async function saveHoliday(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/leaves/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...holForm, collegeId: holForm.collegeId || null }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(j.error || "Failed.");
    toast.success(j.message || "Holiday added!");
    setHolForm({ holidayDate: "2026-01-26", title: "", holidayType: "FESTIVAL", collegeId: "" });
    await load();
  }

  async function deleteHoliday(id: string) {
    if (!confirm("Delete this holiday?")) return;
    const res = await fetch(`/api/leaves/holidays?id=${id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success("Deleted."); await load(); } else toast.error(j.error || "Failed");
  }

  async function advanceAction(id: string, action: "CLOSE" | "DELETE") {
    if (action === "DELETE" && !confirm("Delete & reverse this staff advance?")) return;
    const res =
      action === "DELETE"
        ? await fetch(`/api/payroll/advances/${id}`, { method: "DELETE" })
        : await fetch(`/api/payroll/advances/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "CLOSED" }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Updated."); await load(); } else toast.error(j.error || "Failed");
  }

  const colQs = collegeFilter ? `&collegeId=${encodeURIComponent(collegeFilter)}` : "";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payroll &amp; Leave Management</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {canManagePayroll
              ? "2026 Indian Payroll (CTC, EPF, ESI, Karnataka PT, TDS, Advance EMI), Biometric Attendance Sync, Leave Balances & Statutory ECR."
              : "Employee Self-Service — View Leave Balances, Apply Leave, & Download Official Payslip PDFs."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && colleges.length > 0 && (
            <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="h-9 text-xs w-52">
              <option value="">All Affiliated Colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
          {canApplyLeave && (
            <Button variant="outline" size="sm" onClick={() => setLeaveModal(true)}>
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

      {/* Top 6 KPIs */}
      {canManagePayroll && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { l: "Payroll Staff", v: `${activePayrollStaff}/${staffStructs.length}`, c: "text-blue-900", bg: "bg-blue-50", I: Users },
            { l: "Monthly CTC", v: formatINR(totalMonthlyCtc), c: "text-indigo-900", bg: "bg-indigo-50", I: ShieldCheck },
            { l: "Latest Run Net", v: formatINR(latestNet), c: "text-emerald-800", bg: "bg-emerald-50", I: Wallet },
            { l: "Statutory (PF/ESI/PT)", v: formatINR(totalStatutory), c: "text-purple-800", bg: "bg-purple-50", I: FileBarChart2 },
            { l: "Pending Leaves", v: String(pendingLeaves), c: "text-amber-800", bg: "bg-amber-50", I: CalendarDays },
            { l: "Active Advances", v: formatINR(activeAdvBal), c: "text-rose-800", bg: "bg-rose-50", I: FileSpreadsheet },
          ].map((k) => { const Icon = k.I; return (
            <Card key={k.l} className="p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0"><p className="text-[10px] font-medium text-slate-500 truncate">{k.l}</p><p className={cn("text-lg font-bold mt-0.5 tabular-nums truncate", k.c)}>{k.v}</p></div>
              <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center shrink-0", k.bg, k.c)}><Icon className="h-4 w-4" /></div>
            </Card>
          ); })}
        </div>
      )}

      {/* Self-service leave balance cards for employees */}
      {!canManagePayroll && balances[0] && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {balances[0].balances.map((b) => (
            <Card key={b.leaveTypeId} className="p-3.5 text-center">
              <p className="text-[10px] font-bold uppercase text-slate-500">{b.code}</p>
              <p className="text-xl font-bold text-blue-900 mt-0.5">{b.remainingDays} <span className="text-xs font-normal text-slate-400">/ {b.annualQuota}</span></p>
              <p className="text-[10px] text-slate-500 truncate">{b.usedDays} used · {b.isPaid ? "Paid" : "LOP"}</p>
            </Card>
          ))}
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* 6 Clean Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        <button type="button" onClick={() => setTab("runs")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === "runs" ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>1. Payroll Runs &amp; Payslips ({payslips.length})</button>
        {canManagePayroll && (
          <button type="button" onClick={() => setTab("structures")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === "structures" ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>2. Salary Structures &amp; CTC ({staffStructs.length})</button>
        )}
        <button type="button" onClick={() => setTab("leaves")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === "leaves" ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>3. Leave Requests &amp; Balances ({leaves.length})</button>
        {canManagePayroll && (
          <>
            <button type="button" onClick={() => setTab("policies")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === "policies" ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>4. Policies &amp; Holidays</button>
            <button type="button" onClick={() => setTab("advances")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === "advances" ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>5. Staff Advances ({advances.length})</button>
            <button type="button" onClick={() => setTab("reports")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === "reports" ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>6. Statutory &amp; Bank Reports</button>
          </>
        )}
      </div>

      {/* TAB 1: Payroll Runs & Payslips */}
      {tab === "runs" && (
        <div className="space-y-4">
          {canManagePayroll && runs.length > 0 && (
            <Card className="overflow-x-auto">
              <CardHeader>
                <CardTitle className="text-base">Monthly Payroll Runs</CardTitle>
                <CardDescription>Approve &amp; Lock is Super Admin-only. Marking Paid auto-debits Accounts &amp; deducts active Advance EMIs.</CardDescription>
              </CardHeader>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-y">
                  <tr>
                    <th className="px-4 py-3">Period / College</th>
                    <th className="px-4 py-3 text-right">Staff</th>
                    <th className="px-4 py-3 text-right">Gross</th>
                    <th className="px-4 py-3 text-right">Net Payable</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3"><p className="font-bold text-slate-900">{formatMonthYear(r.month, r.year)}</p><p className="text-slate-500">{r.collegeName} ({r.collegeCode})</p></td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.payslipsCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(r.totalGross)}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">{formatINR(r.totalNet)}</td>
                      <td className="px-4 py-3"><Badge variant={r.status === "PAID" ? "success" : r.status === "APPROVED_LOCKED" ? "info" : "warning"}>{r.status}</Badge></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        <a href={`/api/payroll/bank-payout?runId=${r.id}`} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-slate-50"><Download className="h-3 w-3" /> NEFT</a>
                        {isSuperAdmin && r.status === "DRAFT" && <Button size="sm" onClick={() => void runAction(r.id, "APPROVE_LOCK")}><Lock className="h-3 w-3" /> Approve</Button>}
                        {isSuperAdmin && r.status === "APPROVED_LOCKED" && <Button size="sm" variant="outline" onClick={() => void runAction(r.id, "UNLOCK")}><Unlock className="h-3 w-3" /> Unlock</Button>}
                        {r.status !== "PAID" && <Button size="sm" variant="outline" onClick={() => setPayModal(r)}>Mark Paid</Button>}
                        {isSuperAdmin && r.status !== "PAID" && <button type="button" onClick={() => void runAction(r.id, "DELETE")} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <Card>
            {loading ? <TableSkeleton rows={4} cols={6} /> : payslips.length === 0 ? (
              <EmptyState title="No payslips generated yet" description="Click 'Generate Draft Payroll' to calculate attendance-synced salaries & PDFs." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                    <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3 text-right">Gross (+Bonus)</th>
                      <th className="px-4 py-3 text-right">Deductions</th>
                      <th className="px-4 py-3 text-right">Net Payable</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payslips.map((p) => {
                      const deds = Number(p.leaveDeduction) + Number(p.pfDeduction) + Number(p.esiDeduction) + Number(p.ptDeduction ?? 0) + Number(p.tdsDeduction) + Number(p.advanceEmi ?? 0);
                      const period = formatMonthYear(p.payrollRun.month, p.payrollRun.year);
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3"><p className="font-semibold text-slate-900">{p.staff.fullName}</p><p className="text-[10px] text-slate-500">{p.staff.employeeCode} · {p.payableDays ?? p.workingDays - p.unpaidLeaveDays}/{p.workingDays} days · {p.unpaidLeaveDays} LOP</p></td>
                          <td className="px-4 py-3 whitespace-nowrap">{period}<span className="block text-[10px] text-slate-400">{p.payrollRun.status}</span></td>
                          <td className="px-4 py-3 text-right tabular-nums">{formatINR(p.grossSalary)}{Number(p.bonus ?? 0) > 0 && <span className="block text-[10px] text-emerald-700">+{formatINR(Number(p.bonus))} bonus</span>}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-red-700">−{formatINR(deds)}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">{formatINR(p.netSalary)}</td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            {canManagePayroll && (p.payrollRun.status === "DRAFT" || isSuperAdmin) && (
                              <button type="button" title="Adjust Bonus / TDS / LOP" onClick={() => setEditSlip(p)} className="p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
                            )}
                            <a href={`/api/pdf/payslips/${p.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold hover:bg-slate-50"><FileText className="h-3 w-3" /> PDF</a>
                            {p.staff.phone && (
                              <a href={waLink(p.staff.phone, buildPayslipWhatsAppText({ collegeName: p.college?.name || "AMKA EduLink", employeeName: p.staff.fullName, employeeCode: p.staff.employeeCode, monthYear: period, grossSalary: Number(p.grossSalary), deductions: deds, netSalary: Number(p.netSalary), status: p.payrollRun.status }))} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white"><MessageCircle className="h-3 w-3" /> WA</a>
                            )}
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

      {/* TAB 2: Salary Structures & CTC */}
      {tab === "structures" && canManagePayroll && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500 border-b">
              <tr>
                <th className="px-4 py-3">Faculty / Staff (Synced w/ /faculty)</th>
                <th className="px-4 py-3 text-right">Monthly Gross</th>
                <th className="px-4 py-3 text-right">Monthly CTC</th>
                <th className="px-4 py-3">Statutory Flags</th>
                <th className="px-4 py-3">Bank / PAN / UAN</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffStructs.map((row) => {
                const s = row.structure;
                const calc = s ? computeLiveCtcPreview({ basicPay: s.basicPay, hra: s.hra, da: s.da, conveyance: s.conveyance, specialAllowance: s.specialAllowance + s.allowances, pfEnabled: s.pfEnabled, pfPercent: s.pfPercent, esiEnabled: s.esiEnabled, esiPercent: s.esiPercent, ptEnabled: s.ptEnabled, ptAmount: s.ptAmount, tdsPercent: s.tdsPercent }) : null;
                return (
                  <tr key={row.staffId}>
                    <td className="px-4 py-3"><p className="font-semibold text-slate-900">{row.fullName}</p><p className="text-[10px] text-slate-500">{row.employeeCode} · {row.designation} · {row.collegeCode}</p></td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">{calc ? formatINR(calc.gross) : <Badge variant="muted">Not Set</Badge>}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-indigo-800">{calc ? formatINR(calc.monthlyCtc) : "—"}</td>
                    <td className="px-4 py-3">{s ? <div className="flex flex-wrap gap-1">{s.pfEnabled && <Badge variant="info">EPF {s.pfPercent}%</Badge>}{s.esiEnabled && <Badge variant="muted">ESI</Badge>}{s.ptEnabled && <Badge variant="warning">PT ₹{s.ptAmount}</Badge>}{s.tdsPercent > 0 && <Badge variant="default">TDS {s.tdsPercent}%</Badge>}</div> : "—"}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">{row.bankName ? `${row.bankName} · ${row.bankIfsc || ""}` : <span className="text-amber-700">Bank pending</span>}{row.panNumber && <span className="block font-mono text-[10px]">PAN: {row.panNumber}</span>}</td>
                    <td className="px-4 py-3 text-right"><Button size="sm" variant="outline" onClick={() => setStructModal({ open: true, row })}>{s ? "Edit CTC" : "Configure"}</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 3: Leave Requests & Balances */}
      {tab === "leaves" && (
        <div className="space-y-4">
          {canManagePayroll && balances.length > 0 && (
            <Card className="overflow-x-auto">
              <CardHeader>
                <CardTitle className="text-sm">Employee Leave Balance Matrix ({new Date().getFullYear()})</CardTitle>
                <CardDescription>Live Quota minus Approved Leaves (Paid &amp; Half-Day included).</CardDescription>
              </CardHeader>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-y text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">College</th>
                    {Array.from(new Set(balances.flatMap((b) => b.balances.map((x) => x.code)))).map((code) => (
                      <th key={code} className="px-3 py-2.5 text-center">{code} Left</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {balances.map((row) => (
                    <tr key={row.staffId}>
                      <td className="px-4 py-2.5 font-semibold">{row.fullName}<span className="block text-[10px] font-normal text-slate-500">{row.employeeCode}</span></td>
                      <td className="px-3 py-2.5">{row.collegeCode}</td>
                      {Array.from(new Set(balances.flatMap((b) => b.balances.map((x) => x.code)))).map((code) => {
                        const match = row.balances.find((x) => x.code === code);
                        return (
                          <td key={code} className="px-3 py-2.5 text-center tabular-nums">
                            {match ? <span className={cn("font-bold", match.remainingDays <= 2 && match.isPaid ? "text-red-700" : "text-emerald-800")}>{match.remainingDays}</span> : "—"}
                            {match && <span className="text-[10px] text-slate-400">/{match.annualQuota}</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <Card>
            {leaves.length === 0 ? <EmptyState title="No leave requests" description="Approved leaves automatically sync to /attendance as LEAVE (locked)." /> : (
              <div className="divide-y divide-slate-100">
                {leaves.map((l) => (
                  <div key={l.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {l.staff.fullName} · {l.leaveType.name} ({l.isHalfDay ? "0.5 day Half-Day" : `${l.totalDays} day${l.totalDays > 1 ? "s" : ""}`})
                      </p>
                      <p className="text-slate-500">{formatDate(l.startDate)} → {formatDate(l.endDate)} · {l.reason}{l.decisionRemarks ? ` · Remark: ${l.decisionRemarks}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={l.status === "APPROVED" ? "success" : l.status === "REJECTED" ? "danger" : "warning"}>{l.status}</Badge>
                      {canApproveLeave && l.status === "PENDING" && (
                        <>
                          <button type="button" title="Approve & Sync to Attendance" onClick={() => void decideLeave(l.id, "APPROVED")} className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"><CheckCircle2 className="h-4 w-4" /></button>
                          <button type="button" title="Reject" onClick={() => void decideLeave(l.id, "REJECTED")} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><XCircle className="h-4 w-4" /></button>
                        </>
                      )}
                      {(isSuperAdmin || l.status === "PENDING") && (
                        <button type="button" title="Delete" onClick={() => void deleteLeave(l.id)} className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: Leave Policies & 2026 Holiday Calendar */}
      {tab === "policies" && canManagePayroll && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Leave Types &amp; Annual Quotas</h2>
              <p className="text-xs text-slate-500">Add custom policies (ML, PL, Comp-Off, Study Leave, etc.).</p>
            </div>
            <form onSubmit={saveLeaveType} className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs items-end">
              <div><Label>Code *</Label><Input required placeholder="ML" value={ltForm.code} onChange={(e) => setLtForm((f) => ({ ...f, code: e.target.value }))} className="mt-1 h-8" /></div>
              <div className="col-span-2 sm:col-span-2"><Label>Name *</Label><Input required placeholder="Maternity Leave" value={ltForm.name} onChange={(e) => setLtForm((f) => ({ ...f, name: e.target.value }))} className="mt-1 h-8" /></div>
              <div><Label>Quota/yr</Label><Input type="number" min={1} max={366} value={ltForm.annualQuota} onChange={(e) => setLtForm((f) => ({ ...f, annualQuota: e.target.value }))} className="mt-1 h-8" /></div>
              <label className="col-span-2 flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={ltForm.isPaid} onChange={(e) => setLtForm((f) => ({ ...f, isPaid: e.target.checked }))} /> Paid Leave</label>
              <Button type="submit" size="sm" className="col-span-2">Add / Update Policy</Button>
            </form>
            <div className="divide-y divide-slate-100 text-xs border rounded-lg">
              {leaveTypes.map((lt) => (
                <div key={lt.id} className="flex items-center justify-between px-3 py-2.5">
                  <div><span className="font-mono text-blue-800 font-bold mr-1.5">{lt.code || "—"}</span><strong>{lt.name}</strong><span className="block text-[10px] text-slate-500">{lt.annualQuota} days/year · {lt.isPaid ? "Paid" : "Unpaid (LOP)"}</span></div>
                  {isSuperAdmin && <button type="button" onClick={() => void deleteLeaveType(lt.id)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">2026 College Holiday Calendar</h2>
              <p className="text-xs text-slate-500">Global or college-specific public holidays.</p>
            </div>
            <form onSubmit={saveHoliday} className="grid grid-cols-2 gap-2 text-xs items-end">
              <div><Label>Date *</Label><Input type="date" required value={holForm.holidayDate} onChange={(e) => setHolForm((f) => ({ ...f, holidayDate: e.target.value }))} className="mt-1 h-8" /></div>
              <div><Label>Type</Label><Select value={holForm.holidayType} onChange={(e) => setHolForm((f) => ({ ...f, holidayType: e.target.value }))} className="mt-1 h-8"><option value="NATIONAL">National</option><option value="FESTIVAL">Festival</option><option value="COLLEGE_EVENT">College Event</option></Select></div>
              <div className="col-span-2"><Label>Title *</Label><Input required placeholder="e.g. Diwali / Ugadi / Kannada Rajyotsava" value={holForm.title} onChange={(e) => setHolForm((f) => ({ ...f, title: e.target.value }))} className="mt-1 h-8" /></div>
              <Select value={holForm.collegeId} onChange={(e) => setHolForm((f) => ({ ...f, collegeId: e.target.value }))} className="h-8 text-xs">
                <option value="">All Colleges (Global)</option>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </Select>
              <Button type="submit" size="sm">+ Add Holiday</Button>
            </form>
            <div className="divide-y divide-slate-100 text-xs border rounded-lg max-h-72 overflow-y-auto">
              {holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between px-3 py-2">
                  <div><strong>{h.title}</strong><span className="block text-[10px] text-slate-500">{h.holidayDate} · {h.holidayType} · {h.collegeLabel}</span></div>
                  {isSuperAdmin && <button type="button" onClick={() => void deleteHoliday(h.id)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 5: Staff Advances & Loans */}
      {tab === "advances" && canManagePayroll && (
        <Card>
          <div className="p-4 border-b flex items-center justify-between">
            <div><h2 className="text-sm font-bold text-slate-900">Staff Advances &amp; Loans (Auto-EMI)</h2><p className="text-xs text-slate-500">Debits /accounts on disbursement &amp; auto-deducts monthly EMI on Mark Paid.</p></div>
            <Button size="sm" onClick={() => setAdvModal(true)}><Plus className="h-3.5 w-3.5" /> Issue Advance</Button>
          </div>
          {advances.length === 0 ? <EmptyState title="No staff advances" description="Issue an advance here to auto-deduct EMI from monthly payroll." /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3 text-right">Amount / EMI</th>
                    <th className="px-4 py-3">Repayment Progress</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    {isSuperAdmin && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {advances.map((a) => {
                    const paid = Math.max(0, a.amount - a.remainingBalance);
                    const pct = a.amount > 0 ? Math.min(100, Math.round((paid / a.amount) * 100)) : 100;
                    return (
                      <tr key={a.id}>
                        <td className="px-4 py-3 font-semibold">{a.staff.fullName}<span className="block text-[10px] font-normal text-slate-500">{a.staff.employeeCode} · {a.issueDate} · {a.reason}</span></td>
                        <td className="px-4 py-3 text-right tabular-nums"><strong>{formatINR(a.amount)}</strong><span className="block text-[10px] text-slate-500">EMI {formatINR(a.monthlyEmi)}/mo</span></td>
                        <td className="px-4 py-3 w-48"><div className="h-2 rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} /></div><span className="text-[10px] text-slate-500">Bal: {formatINR(a.remainingBalance)} ({pct}% repaid)</span></td>
                        <td className="px-4 py-3 text-center"><Badge variant={a.status === "ACTIVE" ? "warning" : "success"}>{a.status}</Badge></td>
                        {isSuperAdmin && (
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            {a.status === "ACTIVE" && <button type="button" onClick={() => void advanceAction(a.id, "CLOSE")} className="rounded border px-2 py-1 text-[10px] font-semibold cursor-pointer">Close</button>}
                            <button type="button" onClick={() => void advanceAction(a.id, "DELETE")} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 6: Statutory & Bank Compliance Reports */}
      {tab === "reports" && canManagePayroll && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { t: "1. Full Salary Register (.xlsx)", d: "Complete earnings (Basic, HRA, DA, Conv, Spec, Bonus), all deductions (LOP, EPF, ESI, PT, TDS, EMI), Net Payable & Employer CTC.", href: `/api/exports/payroll?type=register${colQs}` },
            { t: "2. EPF ECR Compliance Sheet (.xlsx)", d: "UAN, Gross, EPF Wages, EE 12%, ER EPS 8.33% & ER EPF 3.67% split ready for EPFO portal.", href: `/api/exports/payroll?type=epf${colQs}` },
            { t: "3. ESI Monthly Return (.xlsx)", d: "ESI IP Number, Paid Days, Gross Wages, Employee 0.75% & Employer 3.25% contribution.", href: `/api/exports/payroll?type=esi${colQs}` },
            { t: "4. Karnataka PT & TDS Summary (.xlsx)", d: "PAN, Gross Salary, Karnataka Professional Tax & TDS deducted per employee.", href: `/api/exports/payroll?type=pt-tds${colQs}` },
            { t: "5. Annual Leave Balance Ledger (.xlsx)", d: "Remaining CL / SL / EL / OD balance snapshot for every active employee.", href: `/api/exports/payroll?type=leave-balances${colQs}` },
            ...(runs[0] ? [{ t: `6. NEFT Bank Payout (${formatMonthYear(runs[0].month, runs[0].year)})`, d: "Latest payroll run bank account numbers, IFSC codes & net transfer amounts.", href: `/api/payroll/bank-payout?runId=${runs[0].id}` }] : []),
          ].map((r) => (
            <Card key={r.t} className="p-5 flex flex-col justify-between gap-3">
              <div><h3 className="text-sm font-bold text-slate-900">{r.t}</h3><p className="text-xs text-slate-600 mt-1">{r.d}</p></div>
              <a href={r.href} className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"><FileSpreadsheet className="h-3.5 w-3.5" /> Download Excel</a>
            </Card>
          ))}
        </div>
      )}

      {/* Modals */}
      <GeneratePayrollModal open={runModal} onClose={() => setRunModal(false)} isSuperAdmin={isSuperAdmin} colleges={colleges} defaultCollegeId={collegeFilter || colleges[0]?.id || ""} onGenerated={load} />
      <SalaryStructureModal open={structModal.open} onClose={() => setStructModal({ open: false, row: null })} staffStructs={staffStructs} initialRow={structModal.row} onSaved={load} />
      <EditPayslipModal slip={editSlip} onClose={() => setEditSlip(null)} onSaved={load} />
      <MarkPaidModal run={payModal} accountBooks={accountBooks} onClose={() => setPayModal(null)} onSaved={load} />
      <ApplyLeaveModal open={leaveModal} onClose={() => setLeaveModal(false)} canManagePayroll={canManagePayroll} staffStructs={staffStructs} leaveTypes={leaveTypes} onSaved={load} />
      <IssueAdvanceModal open={advModal} onClose={() => setAdvModal(false)} staffStructs={staffStructs} accountBooks={accountBooks} onSaved={load} />
    </div>
  );
}
