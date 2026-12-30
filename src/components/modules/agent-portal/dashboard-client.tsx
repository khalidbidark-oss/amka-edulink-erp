"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  Download,
  IndianRupee,
  Lock,
  MessageCircle,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatINR } from "@/lib/utils";

interface DashboardPayload {
  agent: {
    agentCode: string;
    agencyName: string;
    referralSlug: string;
    referralUrl: string;
    referralQrDataUrl: string | null;
  };
  kpis: {
    totalLeads: number;
    pendingLeads: number;
    approvedLeads: number;
    confirmedAdmissions: number;
    courseBreakdown: Array<{ courseName: string; count: number }>;
    totalFeePaid: number;
    totalFeePending: number;
    payableCommission: number;
    lockedCommission: number;
    totalCommissionReceived: number;
  };
  attentionStudents: Array<{
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    courseName: string;
    collegeCode: string;
    feePending: number;
    docsPending: number;
  }>;
}

export function AgentPortalDashboard() {
  const [data, setData] = React.useState<DashboardPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agent-portal/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load partner dashboard");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  function copyLink() {
    if (!data?.agent.referralUrl) return;
    navigator.clipboard.writeText(data.agent.referralUrl).then(() => {
      toast.success("Your personal referral link is copied!");
    });
  }

  return (
    <div className="space-y-5">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-blue-950 to-blue-900 p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-amber-400/20 border border-amber-300/30 px-3 py-0.5 text-xs font-semibold text-amber-200">
                Partner Agent Portal · {data?.agent.agentCode || "..."}
              </span>
              <span className="inline-flex items-center rounded-full bg-emerald-400/20 border border-emerald-300/30 px-3 py-0.5 text-xs font-semibold text-emerald-100">
                Connected to: AMKA EduLink HQ
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome, {data?.agent.agencyName || "Partner"}
            </h1>
            <p className="text-sm text-blue-100/80 max-w-xl">
              Track only your own referred students, read-only fee statements, pending documents, and commission payouts in real time.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button size="sm" className="bg-white text-blue-950 hover:bg-blue-50" onClick={copyLink}>
                <Copy className="h-3.5 w-3.5" /> Copy My Referral Link
              </Button>
              {data?.agent.referralQrDataUrl && (
                <a
                  href={data.agent.referralQrDataUrl}
                  download={`AMKA_${data.agent.agentCode}_QR.png`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" /> Download My QR
                </a>
              )}
              <Link
                href="/agent-portal/submit"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                <UserPlus className="h-3.5 w-3.5" /> + Submit New Student
              </Link>
            </div>
          </div>
          {data?.agent.referralQrDataUrl && (
            <div className="hidden sm:flex flex-col items-center rounded-xl bg-white p-2.5 shrink-0 shadow-md">
              <img src={data.agent.referralQrDataUrl} alt="Referral QR" className="h-24 w-24" />
              <span className="mt-1 font-mono text-[10px] font-bold text-slate-700">{data.agent.agentCode}</span>
            </div>
          )}
        </div>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* 5 Personal KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatCard
          label="My Leads & Applications"
          value={String(data?.kpis.totalLeads ?? 0)}
          hint={`${data?.kpis.pendingLeads ?? 0} pending · ${data?.kpis.approvedLeads ?? 0} approved`}
          icon={<UserPlus className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Confirmed Admissions"
          value={String(data?.kpis.confirmedAdmissions ?? 0)}
          hint={
            data?.kpis.courseBreakdown.length
              ? data.kpis.courseBreakdown.slice(0, 2).map((c) => `${c.count} ${c.courseName}`).join(", ")
              : "Strictly your referrals"
          }
          icon={<Users className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          label="My Students' Fee Status"
          value={formatINR(data?.kpis.totalFeePaid ?? 0)}
          hint={`Pending dues: ${formatINR(data?.kpis.totalFeePending ?? 0)}`}
          icon={<IndianRupee className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Payable Commission"
          value={formatINR(data?.kpis.payableCommission ?? 0)}
          hint={`Locked: ${formatINR(data?.kpis.lockedCommission ?? 0)}`}
          icon={<Lock className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Commission Received"
          value={formatINR(data?.kpis.totalCommissionReceived ?? 0)}
          hint="Total disbursed payouts"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {/* Follow-up Attention Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100">
          <div>
            <CardTitle className="text-base">
              My Students With Pending Fees / Pending Documents
            </CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              Follow up politely with your referred students &amp; parents.
            </p>
          </div>
          <Link href="/agent-portal/students" className="text-xs font-semibold text-blue-700 hover:underline">
            View All My Students →
          </Link>
        </CardHeader>
        {loading ? (
          <TableSkeleton rows={3} cols={5} />
        ) : !data || data.attentionStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            All of your referred students are up to date on fees and documents.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Student</th>
                  <th className="px-5 py-3 font-medium">College / Course</th>
                  <th className="px-5 py-3 font-medium text-right">Pending Fee</th>
                  <th className="px-5 py-3 font-medium">Documents</th>
                  <th className="px-5 py-3 font-medium text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.attentionStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{st.fullName}</p>
                      <p className="font-mono text-[10px] text-slate-500">{st.enrollmentNo}</p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant="info">{st.collegeCode}</Badge>{" "}
                      <span className="text-slate-700">{st.courseName}</span>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums text-amber-700">
                      {st.feePending > 0 ? formatINR(st.feePending) : "Cleared ✓"}
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant={st.docsPending > 0 ? "warning" : "success"}>
                        {st.docsPending > 0 ? `${st.docsPending} Pending` : "Verified"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <a
                        href={`https://wa.me/${st.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${st.fullName}, polite reminder from ${data.agent.agencyName} (${data.agent.agentCode}) regarding your pending admission documents/fees at ${st.collegeCode} (${st.courseName}). Pending balance: ${formatINR(st.feePending)}. Please connect with the college desk.`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Reminder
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
