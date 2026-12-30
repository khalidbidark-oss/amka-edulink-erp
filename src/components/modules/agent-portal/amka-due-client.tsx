"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";

interface DueRow {
  studentId: string;
  studentName: string;
  enrollmentNo: string;
  collegeName: string;
  courseName: string;
  quotedStudentFee: number;
  lockedAmkaRate: number;
  paidToAmka: number;
  balancePayable: number;
}

export function AgentPortalAmkaDueClient() {
  const [loading, setLoading] = React.useState(true);
  const [summary, setSummary] = React.useState({
    totalLockedAmkaRate: 0,
    totalPaidToAmka: 0,
    onAccountPaid: 0,
    balancePayableToAmka: 0,
  });
  const [rows, setRows] = React.useState<DueRow[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent-portal/amka-due", { cache: "no-store" });
      if (res.ok) {
        const j = await res.json();
        setSummary(j.summary);
        setRows(j.rows ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">AMKA Payment Due</h1>
          <p className="text-sm text-slate-500">
            Student-wise &amp; total locked AMKA EduLink rate payable vs amounts already remitted.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Locked AMKA Rate</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatINR(summary.totalLockedAmkaRate)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-medium text-emerald-800">Total Paid to AMKA</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatINR(summary.totalPaidToAmka)}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-xs font-medium text-amber-800">Balance Payable to AMKA</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{formatINR(summary.balancePayableToAmka)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Student</th>
                <th className="px-4 py-3 text-left">College &amp; Course</th>
                <th className="px-4 py-3 text-right">Locked AMKA Rate</th>
                <th className="px-4 py-3 text-right">Paid to AMKA</th>
                <th className="px-4 py-3 text-right">Balance Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No approved admissions with AMKA rates yet.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.studentId}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{r.studentName}</p>
                      <p className="text-xs text-slate-500">{r.enrollmentNo}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-slate-800">{r.collegeName}</p>
                      <p className="text-slate-500">{r.courseName}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{formatINR(r.lockedAmkaRate)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-semibold">{formatINR(r.paidToAmka)}</td>
                    <td className="px-4 py-3 text-right text-amber-700 font-bold">{formatINR(r.balancePayable)}</td>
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
