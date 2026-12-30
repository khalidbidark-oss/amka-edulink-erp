"use client";

import * as React from "react";
import { Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";

interface StudentRec {
  id: string;
  receiptNo: string;
  paymentDate: string;
  studentName: string;
  refNo: string;
  amountInr: number;
  paymentMode: string;
  status: string;
  pdfUrl: string;
}

interface AmkaRec {
  id: string;
  voucherNo: string;
  paymentDate: string;
  studentName: string;
  refNo: string;
  amountInr: number;
  paymentMode: string;
  status: string;
  pdfUrl: string;
}

export function AgentPortalReceiptsClient() {
  const [tab, setTab] = React.useState<"STUDENT" | "AMKA">("STUDENT");
  const [loading, setLoading] = React.useState(true);
  const [studentReceipts, setStudentReceipts] = React.useState<StudentRec[]>([]);
  const [amkaReceipts, setAmkaReceipts] = React.useState<AmkaRec[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent-portal/receipts", { cache: "no-store" });
      if (res.ok) {
        const j = await res.json();
        setStudentReceipts(j.studentReceipts ?? []);
        setAmkaReceipts(j.amkaReceipts ?? []);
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payment Receipts Vault</h1>
          <p className="text-sm text-slate-500">
            1-click PDF downloads for Student Fee Receipts (Ledger 1) and AMKA Payment Receipts (Ledger 2).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <button
          type="button"
          onClick={() => setTab("STUDENT")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === "STUDENT" ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Student Fee Receipts ({studentReceipts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("AMKA")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === "AMKA" ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          AMKA Payment Receipts ({amkaReceipts.length})
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">{tab === "STUDENT" ? "Receipt No." : "Voucher No."}</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Student</th>
                <th className="px-4 py-3 text-left">Mode</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tab === "STUDENT" ? (
                studentReceipts.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No student receipts yet.</td></tr>
                ) : (
                  studentReceipts.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-blue-700">{r.receiptNo}</td>
                      <td className="px-4 py-3 text-slate-600">{r.paymentDate}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.studentName} ({r.refNo})</td>
                      <td className="px-4 py-3 text-xs">{r.paymentMode}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">{formatINR(r.amountInr)}</td>
                      <td className="px-4 py-3 text-right">
                        <a href={r.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50">
                          <Download className="h-3.5 w-3.5" /> PDF
                        </a>
                      </td>
                    </tr>
                  ))
                )
              ) : amkaReceipts.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No AMKA receipts yet.</td></tr>
              ) : (
                amkaReceipts.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-indigo-700">{r.voucherNo}</td>
                    <td className="px-4 py-3 text-slate-600">{r.paymentDate}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.studentName}</td>
                    <td className="px-4 py-3 text-xs">{r.paymentMode}</td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">{formatINR(r.amountInr)}</td>
                    <td className="px-4 py-3 text-right">
                      <a href={r.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50">
                        <Download className="h-3.5 w-3.5" /> PDF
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
