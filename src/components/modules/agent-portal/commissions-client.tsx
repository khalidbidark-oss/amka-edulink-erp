"use client";

import * as React from "react";
import { CheckCircle2, FileDown, IndianRupee, Lock } from "lucide-react";
import { Badge, Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import { COMMISSION_STATUS_META, TRIGGER_LABELS } from "@/components/modules/agents/types";

interface CommissionItem {
  id: string;
  status: string;
  unlockTrigger: string;
  minFeeThresholdInr: number;
  grossCommissionInr: number;
  tdsDeductedInr: number;
  netPayableInr: number;
  paidAmountInr: number;
  balancePayableInr: number;
  remarks: string | null;
  student: { fullName: string; enrollmentNo: string };
  college: { name: string; code: string };
  course: { name: string; code: string };
  rule: { label: string } | null;
}

interface PayoutItem {
  id: string;
  payoutVoucherNo: string;
  payoutDate: string;
  paymentMode: string;
  referenceUtr: string | null;
  grossAmount: number;
  tdsAmount: number;
  netPaidAmount: number;
  status: string;
  pdfUrl: string;
}

export function AgentPortalCommissionsClient() {
  const [summary, setSummary] = React.useState({ locked: 0, payable: 0, paid: 0 });
  const [commissions, setCommissions] = React.useState<CommissionItem[]>([]);
  const [payouts, setPayouts] = React.useState<PayoutItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agent-portal/commissions", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load commissions");
      setSummary(json.summary ?? { locked: 0, payable: 0, paid: 0 });
      setCommissions(json.commissions ?? []);
      setPayouts(json.payouts ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          My Commissions &amp; Payouts
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Student-by-student commission passbook and downloadable payout vouchers.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Locked (Waiting Fee)" value={formatINR(summary.locked)} hint="Unlocks once student pays min fee" icon={<Lock className="h-5 w-5" />} accent="amber" />
        <StatCard label="Payable Balance" value={formatINR(summary.payable)} hint="Approved & ready for payout" icon={<IndianRupee className="h-5 w-5" />} accent="blue" />
        <StatCard label="Total Received" value={formatINR(summary.paid)} hint="Disbursed payouts" icon={<CheckCircle2 className="h-5 w-5" />} accent="emerald" />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="text-sm">Student-Wise Commission Status</CardTitle>
        </CardHeader>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : commissions.length === 0 ? (
          <EmptyState title="No commissions recorded yet" description="Commissions appear automatically once your referred admissions are confirmed." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">College / Course</th>
                  <th className="px-4 py-3">Unlock Rule</th>
                  <th className="px-4 py-3 text-right">Net / Paid / Bal</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {commissions.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{c.student.fullName}</p>
                      <p className="font-mono text-[10px] text-slate-500">{c.student.enrollmentNo}</p>
                    </td>
                    <td className="px-4 py-3">{c.college.code} · {c.course.name}</td>
                    <td className="px-4 py-3">
                      <p>{TRIGGER_LABELS[c.unlockTrigger] ?? c.unlockTrigger}</p>
                      {c.unlockTrigger === "ON_MIN_FEE_PAID" && (
                        <p className="text-[10px] text-slate-500">Min fee: {formatINR(c.minFeeThresholdInr)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <p className="font-bold text-slate-900">{formatINR(c.netPayableInr)}</p>
                      <p className="text-[10px] text-emerald-700">Paid: {formatINR(c.paidAmountInr)}</p>
                      <p className="text-[10px] text-blue-700">Bal: {formatINR(c.balancePayableInr)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={COMMISSION_STATUS_META[c.status]?.variant ?? "default"}>
                        {COMMISSION_STATUS_META[c.status]?.label ?? c.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="text-sm">Payout History &amp; Vouchers</CardTitle>
        </CardHeader>
        {loading ? (
          <TableSkeleton rows={3} cols={5} />
        ) : payouts.length === 0 ? (
          <EmptyState title="No payouts yet" description="Disbursed payouts with UTR references and PDF slips will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Voucher / Date</th>
                  <th className="px-4 py-3">Mode / UTR</th>
                  <th className="px-4 py-3 text-right">Net Received</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Slip</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-900">{p.payoutVoucherNo}</p>
                      <p className="text-[10px] text-slate-500">{formatDate(p.payoutDate)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{p.paymentMode.replace(/_/g, " ")}</p>
                      <p className="font-mono text-[10px] text-slate-500">{p.referenceUtr || "—"}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">{formatINR(p.netPaidAmount)}</td>
                    <td className="px-4 py-3"><Badge variant={p.status === "REVERSED" ? "danger" : "success"}>{p.status}</Badge></td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={p.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        <FileDown className="h-3.5 w-3.5" /> PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
