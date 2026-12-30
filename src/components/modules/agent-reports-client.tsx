"use client";

import * as React from "react";
import { Download, FileSpreadsheet, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/inputs";
import { formatINR } from "@/lib/utils";
import {
  fetchMasterOptions,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";

interface CourseWiseRow {
  masterCourseId: string;
  courseName: string;
  courseCode: string;
  department: string;
  studentCount: number;
  pendingCollegeCount: number;
  approvedCollegeCount: number;
  totalStudentFee: number;
  totalFixedPayable: number;
  totalAgentPaid: number;
  balanceDue: number;
}

interface CollegeWiseRow {
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  studentCount: number;
  totalStudentFee: number;
  totalFixedPayable: number;
  totalAgentPaid: number;
  balanceDue: number;
}

export function AgentReportsClient({ agentPortalMode = false }: { agentPortalMode?: boolean }) {
  const [tab, setTab] = React.useState<"COURSE_WISE" | "COLLEGE_WISE">("COURSE_WISE");
  const [loading, setLoading] = React.useState(true);
  const [masterOptions, setMasterOptions] = React.useState<MasterOptionsPayload | null>(null);
  const [agents, setAgents] = React.useState<Array<{ id: string; agentCode: string; agencyName: string }>>([]);
  const [agentId, setAgentId] = React.useState("");
  const [sessionId, setSessionId] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [courseWise, setCourseWise] = React.useState<CourseWiseRow[]>([]);
  const [collegeWise, setCollegeWise] = React.useState<CollegeWiseRow[]>([]);

  const loadReports = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (!agentPortalMode && agentId) qs.set("agentId", agentId);
      if (sessionId) qs.set("sessionId", sessionId);
      if (department) qs.set("department", department);

      const endpoint = agentPortalMode
        ? `/api/agent-portal/reports?${qs.toString()}`
        : `/api/agents/reports?${qs.toString()}`;

      const [mo, rRes, aRes] = await Promise.all([
        fetchMasterOptions(false),
        fetch(endpoint, { cache: "no-store" }),
        agentPortalMode
          ? Promise.resolve(null)
          : fetch("/api/agents/fixed-rates", { cache: "no-store" }),
      ]);
      if (mo) setMasterOptions(mo);
      if (rRes.ok) {
        const j = await rRes.json();
        setCourseWise(j.courseWise ?? []);
        setCollegeWise(j.collegeWise ?? []);
      }
      if (aRes && aRes.ok) {
        const aJson = await aRes.json();
        setAgents(aJson.agents ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [agentPortalMode, agentId, sessionId, department]);

  React.useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const exportQs = React.useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("type", tab);
    if (!agentPortalMode && agentId) qs.set("agentId", agentId);
    if (sessionId) qs.set("sessionId", sessionId);
    if (department) qs.set("department", department);
    return qs.toString();
  }, [tab, agentPortalMode, agentId, sessionId, department]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {agentPortalMode ? "My Reports (Course & College)" : "Agent Admissions & Settlement Reports"}
          </h1>
          <p className="text-sm text-slate-500">
            Course-wise pipeline and strictly Super Admin approval-gated College-wise settlement summary.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadReports()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <a
            href={`/api/exports/agent-reports?${exportQs}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Excel
          </a>
          <a
            href={`/api/pdf/agent-reports?${exportQs}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Download className="h-4 w-4" /> Download A4 PDF
          </a>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("COURSE_WISE")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              tab === "COURSE_WISE"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Course-Wise Report ({courseWise.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("COLLEGE_WISE")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              tab === "COLLEGE_WISE"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            College-Wise Report — Approved Only ({collegeWise.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!agentPortalMode && (
            <Select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="h-9 text-xs min-w-[180px]"
            >
              <option value="">All Agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.agencyName} ({a.agentCode})
                </option>
              ))}
            </Select>
          )}
          <Select
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            className="h-9 text-xs min-w-[140px]"
          >
            <option value="">All Sessions</option>
            {(masterOptions?.academic_sessions ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
          <Select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="h-9 text-xs min-w-[150px]"
          >
            <option value="">All Departments</option>
            {(masterOptions?.master_departments ?? []).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {tab === "COLLEGE_WISE" && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>
            <strong>Approval Gate Active:</strong> College-Wise Report strictly displays ONLY students whose college allocation has been approved by Super Admin. Pending students appear in the Course-Wise Report.
          </span>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          {tab === "COURSE_WISE" ? (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Department</th>
                  <th className="px-4 py-3 text-left">Course</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  <th className="px-4 py-3 text-right">Approved / Pending</th>
                  <th className="px-4 py-3 text-right">Student Fee</th>
                  <th className="px-4 py-3 text-right">Fixed Payable</th>
                  <th className="px-4 py-3 text-right">Paid to AMKA</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courseWise.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No course-wise records found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  courseWise.map((r) => (
                    <tr key={r.masterCourseId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-600">{r.department}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {r.courseName} <span className="text-xs text-slate-500">({r.courseCode})</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{r.studentCount}</td>
                      <td className="px-4 py-3 text-right text-xs">
                        <span className="text-emerald-700 font-semibold">{r.approvedCollegeCount}</span> /{" "}
                        <span className="text-amber-700">{r.pendingCollegeCount}</span>
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(r.totalStudentFee)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatINR(r.totalFixedPayable)}</td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-semibold">{formatINR(r.totalAgentPaid)}</td>
                      <td className="px-4 py-3 text-right text-amber-700 font-bold">{formatINR(r.balanceDue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Affiliated College</th>
                  <th className="px-4 py-3 text-right">Approved Students</th>
                  <th className="px-4 py-3 text-right">Student Fee</th>
                  <th className="px-4 py-3 text-right">Fixed Payable</th>
                  <th className="px-4 py-3 text-right">Paid to AMKA</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {collegeWise.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No approved college-assigned admissions found yet.
                    </td>
                  </tr>
                ) : (
                  collegeWise.map((r) => (
                    <tr key={r.collegeId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {r.collegeName} <span className="text-xs text-slate-500">({r.collegeCode})</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{r.studentCount}</td>
                      <td className="px-4 py-3 text-right">{formatINR(r.totalStudentFee)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatINR(r.totalFixedPayable)}</td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-semibold">{formatINR(r.totalAgentPaid)}</td>
                      <td className="px-4 py-3 text-right text-amber-700 font-bold">{formatINR(r.balanceDue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
