"use client";

import * as React from "react";
import { Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";

interface AgentPaymentRow {
  id: string;
  voucherNo: string;
  paymentDate: string;
  studentName: string | null;
  enrollmentNo: string | null;
  courseName: string | null;
  amountInr: number;
  paymentMode: string;
  referenceUtr: string | null;
  depositAccountName: string;
  status: string;
}

export function AgentPortalPaymentsClient() {
  const [loading, setLoading] = React.useState(true);
  const [summary, setSummary] = React.useState({
    totalObligation: 0,
    totalPaid: 0,
    pendingBalance: 0,
  });
  const [payments, setPayments] = React.useState<AgentPaymentRow[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent-portal/payments", { cache: "no-store" });
      if (res.ok) {
        const j = await res.json();
        setSummary(j.summary);
        setPayments(j.payments ?? []);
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Paid to AMKA EduLink
          </h1>
          <p className="text-sm text-slate-500">
            Read-only ledger of your fixed-rate obligation, payments made to AMKA EduLink HQ, and official receipts.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Fixed-Rate Obligation</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatINR(summary.totalObligation)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-medium text-emerald-800">Total Paid to AMKA EduLink</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatINR(summary.totalPaid)}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-xs font-medium text-amber-800">Pending Balance to AMKA</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{formatINR(summary.pendingBalance)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Voucher No.</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Student Allocation</th>
                <th className="px-4 py-3 text-left">Mode / UTR</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No payments recorded to AMKA EduLink yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-blue-700">{p.voucherNo}</td>
                    <td className="px-4 py-3 text-slate-600">{p.paymentDate}</td>
                    <td className="px-4 py-3">
                      {p.studentName ? `${p.studentName} (${p.enrollmentNo})` : "On-Account"}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {p.paymentMode} {p.referenceUtr ? `· ${p.referenceUtr}` : ""}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">
                      {formatINR(p.amountInr)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs font-semibold">{p.status}</td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={`/api/pdf/agent-amka-payments/${p.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Receipt PDF
                      </a>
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
