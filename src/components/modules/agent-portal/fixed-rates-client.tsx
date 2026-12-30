"use client";

import * as React from "react";
import { CheckCircle2, Download, FileText, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";

interface RateRow {
  id: string;
  isAgentSpecific: boolean;
  sessionLabel: string;
  department: string;
  courseName: string;
  courseCode: string;
  durationYears: number;
  year1FixedRateInr: number;
  subsequentYearRateInr: number | null;
  totalPackageRateInr: number | null;
  remarks: string | null;
}

interface MouRow {
  id: string;
  mouNumber: string;
  sessionLabel: string;
  effectiveFrom: string | null;
  validUntil: string | null;
  finalSettlementDeadline?: string | null;
  feeInclusions: Array<{
    key: string;
    label: string;
    status: "INCLUDED" | "EXCLUDED";
    note?: string;
  }>;
  paymentSchedule?: Array<{
    key: string;
    stage: string;
    dueDate: string;
    amountNote: string;
  }>;
  termsAndConditions: string;
  status: string;
}

export function AgentPortalFixedRatesClient() {
  const [loading, setLoading] = React.useState(true);
  const [rates, setRates] = React.useState<RateRow[]>([]);
  const [mous, setMous] = React.useState<MouRow[]>([]);
  const [agentInfo, setAgentInfo] = React.useState<{
    agencyName: string;
    agentCode: string;
  } | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent-portal/fixed-rates", { cache: "no-store" });
      if (res.ok) {
        const j = await res.json();
        setAgentInfo(j.agent ?? null);
        setRates(j.rates ?? []);
        setMous(j.mous ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const activeMou = mous[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Fixed Rates & Official MoU
          </h1>
          <p className="text-sm text-slate-500">
            {agentInfo ? `${agentInfo.agencyName} (${agentInfo.agentCode}) • ` : ""}
            Read-only agreed course-wise fixed net rates payable to AMKA EduLink HQ & fee inclusions matrix.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {activeMou && (
            <a
              href={`/api/pdf/agent-mou/${activeMou.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" /> Download My MoU PDF ({activeMou.mouNumber})
            </a>
          )}
        </div>
      </div>

      {/* Course-Wise Fixed Rates */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">
            Schedule A — Course-Wise Fixed Net Rates (Payable to AMKA EduLink)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Payable To</th>
                <th className="px-4 py-3 text-left">Department</th>
                <th className="px-4 py-3 text-left">Course</th>
                <th className="px-4 py-3 text-left">Session</th>
                <th className="px-4 py-3 text-right">1st Year Rate</th>
                <th className="px-4 py-3 text-right">2nd–4th Yr/Yr</th>
                <th className="px-4 py-3 text-right">Total Package</th>
                <th className="px-4 py-3 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No fixed rates configured yet. Contact AMKA EduLink HQ.
                  </td>
                </tr>
              ) : (
                rates.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                        AMKA EduLink
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.department}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {r.courseName} <span className="text-xs text-slate-500">({r.courseCode})</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.sessionLabel}</td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">
                      {formatINR(r.year1FixedRateInr)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.subsequentYearRateInr !== null ? formatINR(r.subsequentYearRateInr) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.totalPackageRateInr !== null ? formatINR(r.totalPackageRateInr) : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{r.remarks || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MoU Details */}
      {activeMou && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  MoU {activeMou.mouNumber} — Fee Inclusions & Exclusions
                </h2>
                <p className="text-xs text-slate-500">
                  Session: {activeMou.sessionLabel} · Status: {activeMou.status}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Annexure B — Admission Fee Inclusions &amp; Exclusions
            </p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {activeMou.feeInclusions.map((item) => {
                const isInc = item.status === "INCLUDED";
                return (
                  <div key={item.key} className="grid gap-2 sm:grid-cols-12 items-center px-3.5 py-2.5 text-xs">
                    <div className="sm:col-span-5 flex items-center gap-2 font-semibold text-slate-900">
                      <span className="font-mono text-sm">{isInc ? "☑" : "☐"}</span>
                      <span>{item.label}</span>
                    </div>
                    <div className="sm:col-span-3">
                      {isInc ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-700">
                          ✓ Included
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-medium text-slate-600">
                          Excluded / Extra
                        </span>
                      )}
                    </div>
                    <div className="sm:col-span-4 text-slate-500">{item.note || "—"}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {activeMou.paymentSchedule && activeMou.paymentSchedule.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Annexure C — Yearly Payment Schedule
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {activeMou.paymentSchedule.map((st) => (
                  <div key={st.key} className="grid gap-2 sm:grid-cols-12 items-center px-3.5 py-2 text-xs">
                    <div className="sm:col-span-4 font-semibold text-slate-900">{st.stage}</div>
                    <div className="sm:col-span-4 text-slate-600">{st.dueDate || "—"}</div>
                    <div className="sm:col-span-4 text-slate-600">{st.amountNote || "—"}</div>
                  </div>
                ))}
              </div>
              {activeMou.finalSettlementDeadline && (
                <p className="text-xs font-semibold text-amber-800">
                  Final Yearly Settlement Deadline: {activeMou.finalSettlementDeadline}
                </p>
              )}
            </div>
          )}

          <div className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-700 whitespace-pre-line">
            <p className="font-bold text-slate-900 mb-1">Terms & Conditions (Clauses 1 to 8)</p>
            {activeMou.termsAndConditions}
          </div>
        </div>
      )}
    </div>
  );
}
