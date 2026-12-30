"use client";

import * as React from "react";
import { Download, Printer } from "lucide-react";
import { formatINR } from "@/lib/utils";
import type { StudentPaymentTimelineResult } from "@/lib/student-timeline-data";

export function StudentPaymentTimelinePanel({
  studentId,
  showInternalStrip = true,
}: {
  studentId: string;
  showInternalStrip?: boolean;
}) {
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<StudentPaymentTimelineResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    fetch(`/api/fees/student-timeline?studentId=${encodeURIComponent(studentId)}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!mounted) return;
        if (!r.ok) {
          setError(j.error || "Unable to load payment timeline.");
          return;
        }
        setData(j);
      })
      .catch(() => {
        if (mounted) setError("Network error loading payment timeline.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [studentId]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
        Loading payment timeline...
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error || "No timeline data available."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div>
          <p className="text-sm font-bold text-slate-900">
            {data.studentName} ({data.enrollmentNo})
          </p>
          <p className="text-xs text-slate-600">
            {data.collegeName} • {data.courseName} (Year {data.currentYear}) • {data.sessionLabel}
          </p>
          <p className="text-[11px] font-medium text-blue-700 mt-0.5">
            Source: {data.sourceLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right text-xs">
            <p className="text-slate-500">Total Fee: <strong className="text-slate-900">{formatINR(data.totalFee)}</strong></p>
            <p className="text-emerald-700">Paid: <strong>{formatINR(data.totalPaid)}</strong></p>
            <p className="text-amber-700">Balance: <strong>{formatINR(data.balanceDue)}</strong></p>
          </div>
          <a
            href={`/api/pdf/student-payment-report/${data.studentId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Download className="h-3.5 w-3.5" /> Payment Report PDF
          </a>
        </div>
      </div>

      {showInternalStrip && data.internalAgentSummary && (
        <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
          <div>
            <span className="text-amber-900/70">Agent Student Admission Fee:</span>{" "}
            <strong className="text-slate-900">
              {data.internalAgentSummary.agentQuotedStudentFee !== null
                ? formatINR(data.internalAgentSummary.agentQuotedStudentFee)
                : "—"}
            </strong>
          </div>
          <div>
            <span className="text-amber-900/70">AMKA Fixed Net Rate:</span>{" "}
            <strong className="text-slate-900">
              {data.internalAgentSummary.amkaFixedNetRate !== null
                ? formatINR(data.internalAgentSummary.amkaFixedNetRate)
                : "—"}
            </strong>
          </div>
          <div>
            <span className="text-amber-900/70">Agent Paid to AMKA:</span>{" "}
            <strong className="text-emerald-700">
              {formatINR(data.internalAgentSummary.agentPaidToAmka)}
            </strong>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5 text-left">#</th>
                <th className="px-3 py-2.5 text-left">Date & Time (IST)</th>
                <th className="px-3 py-2.5 text-left">Receipt No.</th>
                <th className="px-3 py-2.5 text-left">Fee Head / Year</th>
                <th className="px-3 py-2.5 text-left">Mode & Ref/UTR</th>
                <th className="px-3 py-2.5 text-right">Amount Paid</th>
                <th className="px-3 py-2.5 text-right">Running Balance</th>
                <th className="px-3 py-2.5 text-left">Collected By</th>
                <th className="px-3 py-2.5 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.payments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    No fee payments recorded yet for this student.
                  </td>
                </tr>
              ) : (
                data.payments.map((p) => (
                  <tr key={p.paymentId} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 text-slate-500">{p.slNo}</td>
                    <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">{p.paymentDateIst}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-blue-700">{p.receiptNo}</td>
                    <td className="px-3 py-2.5 text-slate-700">{p.feeHead}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {p.paymentMode}
                      {p.referenceNo ? ` (${p.referenceNo})` : ""}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-emerald-700">
                      {formatINR(p.amountPaid)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-amber-700">
                      {formatINR(p.runningBalance)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{p.collectedBy}</td>
                    <td className="px-3 py-2.5 text-right">
                      {p.receiptId ? (
                        <a
                          href={`/api/pdf/receipt/${p.receiptId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3 w-3" /> Reprint
                        </a>
                      ) : (
                        "—"
                      )}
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
