"use client";

import * as React from "react";
import { Download, FileSpreadsheet, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/inputs";
import { formatINR } from "@/lib/utils";
import {
  fetchMasterOptions,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";
import type { ConsolidatedReportResult } from "@/lib/agent-consolidated-data";

export function AgentConsolidatedClient() {
  const [loading, setLoading] = React.useState(true);
  const [masterOptions, setMasterOptions] = React.useState<MasterOptionsPayload | null>(null);
  const [agents, setAgents] = React.useState<Array<{ id: string; agentCode: string; agencyName: string }>>([]);

  const [sessionId, setSessionId] = React.useState("");
  const [agentId, setAgentId] = React.useState("");
  const [collegeId, setCollegeId] = React.useState("");
  const [masterCourseId, setMasterCourseId] = React.useState("");
  const [approvalStatus, setApprovalStatus] = React.useState("");
  const [search, setSearch] = React.useState("");

  const [data, setData] = React.useState<ConsolidatedReportResult>({
    kpis: {
      studentFeeQuoted: 0,
      collectedFromStudents: 0,
      studentPendingBalance: 0,
      totalAgreedAmkaRate: 0,
      agentPaidToAmka: 0,
      agentPayableBalanceToAmka: 0,
      totalAgreedCollegeRate: 0,
      amkaPaidToColleges: 0,
      collegePendingBalance: 0,
      amkaGrossMargin: 0,
    },
    rows: [],
  });

  const qsString = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (sessionId) qs.set("sessionId", sessionId);
    if (agentId) qs.set("agentId", agentId);
    if (collegeId) qs.set("collegeId", collegeId);
    if (masterCourseId) qs.set("masterCourseId", masterCourseId);
    if (approvalStatus) qs.set("approvalStatus", approvalStatus);
    if (search.trim()) qs.set("search", search.trim());
    return qs.toString();
  }, [sessionId, agentId, collegeId, masterCourseId, approvalStatus, search]);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [mo, cRes, aRes] = await Promise.all([
        fetchMasterOptions(false),
        fetch(`/api/agents/consolidated?${qsString}`, { cache: "no-store" }),
        fetch("/api/agents/fixed-rates", { cache: "no-store" }),
      ]);
      if (mo) setMasterOptions(mo);
      if (cRes.ok) {
        const j = await cRes.json();
        setData(j);
      }
      if (aRes.ok) {
        const aj = await aRes.json();
        setAgents(aj.agents ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [qsString]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Consolidated 3-Ledger Financial Control Center
          </h1>
          <p className="text-sm text-slate-500">
            Unified view of Ledger 1 (Student → Agent), Ledger 2 (Agent → AMKA), Ledger 3 (AMKA → College) &amp; AMKA Gross Margin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <a
            href={`/api/exports/agent-consolidated?${qsString}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export 4-Sheet Excel
          </a>
          <a
            href={`/api/pdf/agent-consolidated?${qsString}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Download className="h-4 w-4" /> Download A4 PDF
          </a>
        </div>
      </div>

      {/* 8 Executive KPIs + Margin Badge */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
          <p className="text-[11px] font-semibold text-blue-900">1. Student Fee Quoted by Agents</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(data.kpis.studentFeeQuoted)}</p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-blue-800">2. Collected From Students (L1)</p>
          <p className="mt-1 text-xl font-bold text-blue-700">{formatINR(data.kpis.collectedFromStudents)}</p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-amber-800">3. Student Pending Balance (L1)</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{formatINR(data.kpis.studentPendingBalance)}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
          <p className="text-[11px] font-semibold text-indigo-900">4. Total Agreed AMKA Rate</p>
          <p className="mt-1 text-xl font-bold text-indigo-900">{formatINR(data.kpis.totalAgreedAmkaRate)}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-emerald-800">5. Agent Paid to AMKA (L2)</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatINR(data.kpis.agentPaidToAmka)}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-amber-800">6. Agent Payable to AMKA (L2)</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{formatINR(data.kpis.agentPayableBalanceToAmka)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
          <p className="text-[11px] font-semibold text-emerald-900">7. AMKA Paid to Colleges (L3)</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatINR(data.kpis.amkaPaidToColleges)}</p>
        </div>
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-emerald-900">8. College Pending (L3)</p>
            <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
              Margin: {formatINR(data.kpis.amkaGrossMargin)}
            </span>
          </div>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(data.kpis.collegePendingBalance)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6 rounded-xl border border-slate-200 bg-white p-3.5">
        <Select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="h-9 text-xs">
          <option value="">All Sessions</option>
          {(masterOptions?.academic_sessions ?? []).map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </Select>
        <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="h-9 text-xs">
          <option value="">All Agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>{a.agencyName} ({a.agentCode})</option>
          ))}
        </Select>
        <Select value={collegeId} onChange={(e) => setCollegeId(e.target.value)} className="h-9 text-xs">
          <option value="">All Colleges</option>
          {(masterOptions?.colleges ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.full_name}</option>
          ))}
        </Select>
        <Select value={masterCourseId} onChange={(e) => setMasterCourseId(e.target.value)} className="h-9 text-xs">
          <option value="">All Courses</option>
          {(masterOptions?.master_courses ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.full_course_name}</option>
          ))}
        </Select>
        <Select value={approvalStatus} onChange={(e) => setApprovalStatus(e.target.value)} className="h-9 text-xs">
          <option value="">All Statuses</option>
          <option value="APPROVED">Approved &amp; Enrolled</option>
          <option value="PENDING">Pending College</option>
        </Select>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." className="pl-8 h-9 text-xs" />
        </div>
      </div>

      {/* Color-Coded Consolidated 3-Ledger Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] font-bold uppercase tracking-wider text-white">
                <th colSpan={4} className="bg-slate-800 px-3 py-2 text-left">Admission Details</th>
                <th colSpan={3} className="bg-blue-700 px-3 py-2 text-center">Ledger 1: Student → Agent</th>
                <th colSpan={3} className="bg-indigo-700 px-3 py-2 text-center">Ledger 2: Agent → AMKA</th>
                <th colSpan={4} className="bg-emerald-700 px-3 py-2 text-center">Ledger 3: AMKA → College &amp; Margin</th>
              </tr>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-600">
                <th className="px-3 py-2.5 text-left">Student</th>
                <th className="px-3 py-2.5 text-left">Agent</th>
                <th className="px-3 py-2.5 text-left">College</th>
                <th className="px-3 py-2.5 text-left">Course</th>
                <th className="px-3 py-2.5 text-right text-blue-800">Quoted</th>
                <th className="px-3 py-2.5 text-right text-blue-800">Collected</th>
                <th className="px-3 py-2.5 text-right text-blue-800">Pending</th>
                <th className="px-3 py-2.5 text-right text-indigo-800">AMKA Rate</th>
                <th className="px-3 py-2.5 text-right text-indigo-800">Received</th>
                <th className="px-3 py-2.5 text-right text-indigo-800">Due</th>
                <th className="px-3 py-2.5 text-right text-emerald-800">Col. Rate</th>
                <th className="px-3 py-2.5 text-right text-emerald-800">Paid</th>
                <th className="px-3 py-2.5 text-right text-emerald-800">Pending</th>
                <th className="px-3 py-2.5 text-right text-emerald-900">Gross Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-4 py-10 text-center text-slate-500">
                    No agent-referred records found.
                  </td>
                </tr>
              ) : (
                data.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{r.studentName}</p>
                      <p className="text-[10px] font-mono text-slate-500">{r.enrollmentOrRef}</p>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{r.agencyName} ({r.agentCode})</td>
                    <td className="px-3 py-2.5">{r.collegeName}</td>
                    <td className="px-3 py-2.5">{r.courseName}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(r.studentQuotedFee)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-blue-700 font-semibold">{formatINR(r.studentCollected)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{formatINR(r.studentPending)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{formatINR(r.agreedAmkaRate)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-indigo-700 font-semibold">{formatINR(r.amkaReceived)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{formatINR(r.amkaDue)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(r.agreedCollegeRate)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-semibold">{formatINR(r.collegePaid)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{formatINR(r.collegePending)}</td>
                    <td className={`px-3 py-2.5 text-right tabular-nums font-bold ${r.amkaGrossMargin >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                      {formatINR(r.amkaGrossMargin)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
