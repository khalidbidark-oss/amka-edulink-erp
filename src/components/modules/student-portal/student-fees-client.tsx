"use client";

import * as React from "react";
import { FileDown, IndianRupee } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";

interface FeesPayload {
  feeAssignments: Array<{
    id: string;
    feeHeadName: string;
    sessionLabel: string;
    totalFee: number;
    paidAmount: number;
    balanceAmount: number;
    installments: Array<{
      id: string;
      installmentNo: number;
      dueDate: string;
      amount: number;
      paidAmount: number;
      status: string;
    }>;
  }>;
  payments: Array<{
    id: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string | null;
    status: string;
    paidAt: string;
    receiptId: string | null;
    receiptNo: string | null;
  }>;
}

export function StudentFeesClient() {
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<FeesPayload | null>(null);

  React.useEffect(() => {
    fetch("/api/student-portal/fees", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load fees");
        return j as FeesPayload;
      })
      .then(setData)
      .catch((err) => toast.error(err instanceof Error ? err.message : "Load failed"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <Card className="p-8 text-center text-slate-500">Loading fee ledger &amp; receipts...</Card>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
        <IndianRupee className="h-6 w-6 text-emerald-700" />
        My Fees &amp; Official Receipts
      </h1>

      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Fee Structure &amp; Installment Status</h2>
        {!data?.feeAssignments.length ? (
          <p className="text-xs text-slate-500">No fee assignments recorded yet.</p>
        ) : (
          <div className="space-y-4">
            {data.feeAssignments.map((fa) => (
              <div key={fa.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-sm text-slate-900">
                    {fa.feeHeadName} {fa.sessionLabel ? `(${fa.sessionLabel})` : ""}
                  </p>
                  <div className="flex gap-3 text-xs">
                    <span>Total: <strong>{formatINR(fa.totalFee)}</strong></span>
                    <span className="text-emerald-700">Paid: <strong>{formatINR(fa.paidAmount)}</strong></span>
                    <span className="text-rose-600">Due: <strong>{formatINR(fa.balanceAmount)}</strong></span>
                  </div>
                </div>
                {fa.installments.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {fa.installments.map((inst) => (
                      <div key={inst.id} className="rounded-lg bg-slate-50 border border-slate-100 p-2 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold">Inst #{inst.installmentNo}</span>
                          <Badge variant={inst.status === "PAID" ? "success" : "warning"}>
                            {inst.status}
                          </Badge>
                        </div>
                        <p className="text-slate-600 mt-0.5">
                          {formatINR(inst.amount)} · Due {inst.dueDate}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">Payment History &amp; Receipts</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Receipt No</th>
                <th className="px-4 py-3">Mode / Reference</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data?.payments.length ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No fee payments recorded yet.
                  </td>
                </tr>
              ) : (
                data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.paidAt}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {p.receiptNo || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {p.paymentMethod} {p.referenceNo ? `· ${p.referenceNo}` : ""}
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-700">
                      {formatINR(p.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.receiptId && (
                        <a
                          href={`/api/pdf/receipts/${p.receiptId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button size="sm" variant="outline">
                            <FileDown className="h-3.5 w-3.5 mr-1" />
                            Receipt PDF
                          </Button>
                        </a>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
