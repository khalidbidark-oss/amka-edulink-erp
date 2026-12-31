"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  Download,
  FileCheck2,
  FileText,
  GraduationCap,
  Inbox,
  IndianRupee,
  MessageCircle,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { ErrorAlert, TableSkeleton } from "@/components/states/states";
import {
  AdmissionsFunnelChart,
  MonthlyCollectionChart,
  PaymentModesDonutChart,
} from "@/components/modules/dashboard-charts";
import {
  formatINRCompact,
  formatIstLongDate,
  formatIstShortTime,
  formatIstTimestamp,
  getIstDateKey,
  getIstGreeting,
} from "@/lib/ist-date";
import { ROLE_LABELS } from "@/lib/rbac";
import { formatINR } from "@/lib/utils";
import type { AuthContext } from "@/lib/tenant";
import type { DashboardPeriod, DashboardSummaryPayload } from "@/lib/dashboard-data";

const DAY_NAMES: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
};

type ExecPayload = Extract<DashboardSummaryPayload, { kpis: unknown }>;
type AgentPayload = Extract<DashboardSummaryPayload, { agentPortal: unknown }>;
type StaffPayload = Extract<DashboardSummaryPayload, { staffPortal: unknown }>;
type StudentPayload = Extract<DashboardSummaryPayload, { studentPortal: unknown }>;

function BentoSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="h-3 w-28 rounded bg-slate-200" />
            <div className="mt-4 h-7 w-24 rounded bg-slate-200" />
            <div className="mt-3 h-2.5 w-40 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="h-64 rounded-2xl border border-slate-200 bg-white" />
        <div className="h-64 rounded-2xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}

function KpiBentoCard({
  href,
  label,
  value,
  subtitle,
  icon,
  tone,
  pulse,
  extra,
}: {
  href: string;
  label: string;
  value: string | number;
  subtitle: React.ReactNode;
  icon: React.ReactNode;
  tone: "blue" | "emerald" | "indigo" | "amber" | "violet" | "slate";
  pulse?: boolean;
  extra?: React.ReactNode;
}) {
  const iconTone = {
    blue: "bg-blue-50 text-blue-700 ring-blue-100",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    indigo: "bg-indigo-50 text-indigo-700 ring-indigo-100",
    amber: "bg-amber-50 text-amber-700 ring-amber-100",
    violet: "bg-violet-50 text-violet-700 ring-violet-100",
    slate: "bg-slate-100 text-slate-700 ring-slate-200",
  }[tone];

  return (
    <Link
      href={href}
      className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
            {label}
            {pulse && (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
              </span>
            )}
          </p>
          <p className="mt-2 text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums">
            {value}
          </p>
        </div>
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 transition-transform group-hover:scale-105 ${iconTone}`}
        >
          {icon}
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <div className="text-xs text-slate-600">{subtitle}</div>
        {extra}
      </div>
    </Link>
  );
}

export function DashboardClient({ user }: { user: AuthContext }) {
  const role = String(user.role).toUpperCase();
  const isSuperAdmin = role === "SUPER_ADMIN";
  const isAccountant = role === "ACCOUNTANT";
  const isAdmission = role === "ADMISSION_STAFF";

  const [collegeId, setCollegeId] = React.useState<string>(isSuperAdmin ? "ALL" : user.collegeId ?? "ALL");
  const [sessionId, setSessionId] = React.useState<string>("");
  const [period, setPeriod] = React.useState<DashboardPeriod>("SESSION");
  const [chartTab, setChartTab] = React.useState<"modes" | "funnel">(
    isAdmission ? "funnel" : "modes"
  );

  const [data, setData] = React.useState<DashboardSummaryPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = React.useState<Date | null>(null);

  // Daily Summary PDF & WhatsApp modals
  const [pdfModalOpen, setPdfModalOpen] = React.useState(false);
  const [pdfDate, setPdfDate] = React.useState<string>(getIstDateKey());
  const [waModalOpen, setWaModalOpen] = React.useState(false);

  const loadSummary = React.useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const sp = new URLSearchParams();
        if (collegeId && collegeId !== "ALL") sp.set("collegeId", collegeId);
        if (sessionId) sp.set("sessionId", sessionId);
        sp.set("period", period);
        const res = await fetch(`/api/dashboard/summary?${sp.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Failed to load executive dashboard");
        }
        setData(json);
        if (!sessionId && json?.scope?.sessionId) {
          setSessionId(json.scope.sessionId);
        }
        setLastUpdated(new Date());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Network error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [collegeId, sessionId, period]
  );

  React.useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const execData = data && "kpis" in data ? (data as ExecPayload) : null;
  const agentData = data && "agentPortal" in data ? (data as AgentPayload) : null;
  const staffData = data && "staffPortal" in data ? (data as StaffPayload) : null;
  const studentData = data && "studentPortal" in data ? (data as StudentPayload) : null;

  const canDownloadDailyPdf = Boolean(isSuperAdmin || isAccountant);
  const todayIstKey = getIstDateKey();

  const dailyPdfUrl = React.useMemo(() => {
    const sp = new URLSearchParams();
    sp.set("date", pdfDate || todayIstKey);
    if (collegeId && collegeId !== "ALL") sp.set("collegeId", collegeId);
    if (sessionId) sp.set("sessionId", sessionId);
    return `/api/dashboard/daily-report-pdf?${sp.toString()}`;
  }, [pdfDate, todayIstKey, collegeId, sessionId]);

  const whatsappText = React.useMemo(() => {
    if (!execData) return "";
    const k = execData.kpis;
    const d = execData.dailyActivity;
    const dateLabel = formatIstLongDate(execData.reportDate);
    const scopeLabel = execData.scope.collegeName;
    if (isAccountant) {
      return [
        `📊 *AMKA EduLink — Daily Collection Summary*`,
        `📅 Date: ${dateLabel}`,
        `🏫 Scope: ${scopeLabel}`,
        ``,
        `💰 *Today's Collection:* ${formatINR(k.todayCollection)} (${k.todayReceiptsCount} receipts)`,
        `• Cash: ${formatINR(k.todayCash)}`,
        `• UPI / Bank / Online: ${formatINR(k.todayUpiBank)}`,
        `📈 *Month-to-Date:* ${formatINR(k.monthToDateCollection)}`,
        `⏳ *Pending Dues:* ${formatINR(k.totalPendingDues)}`,
        ``,
        `_Generated via AMKA EduLink ERP_`,
      ].join("\n");
    }
    return [
      `📊 *AMKA EduLink — Daily Executive Summary*`,
      `📅 Date: ${dateLabel}`,
      `🏫 Scope: ${scopeLabel}`,
      ``,
      `💰 *Today's Collection:* ${formatINR(k.todayCollection)} (${k.todayReceiptsCount} receipts)`,
      `• Cash: ${formatINR(k.todayCash)} | UPI/Bank: ${formatINR(k.todayUpiBank)}`,
      `⏳ *Pending Dues:* ${formatINR(k.totalPendingDues)} (${k.collectionRecoveryPct}% recovered)`,
      ``,
      `🎓 *Admissions & Approvals:*`,
      `• New Leads Today: ${d.newLeadsToday} | Website Regs: ${d.websiteRegistrationsToday}`,
      `• Confirmed Today: ${d.confirmedAdmissionsToday} | Pending Approvals: ${k.pendingApprovalsTotal}`,
      ``,
      `📋 *Attendance Today:*`,
      `• Students: ${k.todayStudentAttendance.marked > 0 ? `${k.todayStudentAttendance.percent}% (${k.todayStudentAttendance.present}/${k.todayStudentAttendance.marked})` : "Not marked"}`,
      `• Staff/Faculty: ${k.todayStaffAttendance.effectivePresent} / ${k.todayStaffAttendance.activeTotal} present`,
      ``,
      `_AMKA EduLink Multi-College ERP_`,
    ].join("\n");
  }, [execData, isAccountant]);

  const greeting = getIstGreeting();
  const displayCollegeTitle =
    data?.scope?.collegeId && data.scope.collegeName
      ? data.scope.collegeName
      : isSuperAdmin
        ? "AMKA EduLink — Executive Command Center"
        : user.collegeName ?? "AMKA EduLink";

  // Quick Actions Strip (strictly role & assigned-module aware)
  const quickActions = React.useMemo(() => {
    const mods = new Set(user.effectiveModules ?? []);
    const canSee = (key: string) => isSuperAdmin || mods.has(key);
    const items: Array<{ label: string; href: string; icon: React.ReactNode; badge?: number; primary?: boolean }> = [];
    if (canSee("fee_collection")) {
      items.push({
        label: "+ Collect Fee",
        href: "/fee-collection",
        icon: <IndianRupee className="h-3.5 w-3.5" />,
        primary: true,
      });
    }
    if (canSee("admissions")) {
      items.push({
        label: "+ New Admission",
        href: "/admissions",
        icon: <FileCheck2 className="h-3.5 w-3.5" />,
      });
    }
    if (canSee("leads")) {
      items.push({
        label: "+ Add Lead",
        href: "/leads",
        icon: <UserPlus className="h-3.5 w-3.5" />,
      });
    }
    if (isSuperAdmin || canSee("attendance")) {
      items.push({
        label: "+ Mark Attendance",
        href: "/attendance",
        icon: <ClipboardCheck className="h-3.5 w-3.5" />,
      });
    }
    if (isSuperAdmin && canSee("faculty")) {
      items.push({
        label: "+ Add Faculty",
        href: "/faculty",
        icon: <UserCheck className="h-3.5 w-3.5" />,
      });
    }
    if (canSee("approvals")) {
      items.push({
        label: "Pending Approvals",
        href: "/approvals",
        icon: <Inbox className="h-3.5 w-3.5" />,
        badge: execData?.kpis.pendingApprovalsTotal ?? 0,
      });
    }
    if (canSee("day_book")) {
      items.push({
        label: "Day Book & Petty Cash",
        href: "/day-book",
        icon: <Wallet className="h-3.5 w-3.5" />,
      });
    }
    if (canSee("accounts")) {
      items.push({
        label: "Accounts & Bank",
        href: "/accounts",
        icon: <Wallet className="h-3.5 w-3.5" />,
      });
    }
    return items;
  }, [isSuperAdmin, user.effectiveModules, execData?.kpis.pendingApprovalsTotal]);

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-blue-200">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-blue-100">
                <CalendarDays className="h-3 w-3" /> {formatIstLongDate(todayIstKey)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-medium text-emerald-200">
                <Sparkles className="h-3 w-3" /> {ROLE_LABELS[user.role]}
              </span>
              {lastUpdated && (
                <span className="text-blue-200/80">
                  Updated {formatIstShortTime(lastUpdated)} IST
                </span>
              )}
            </div>
            <h1 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight truncate">
              {displayCollegeTitle}
            </h1>
            <p className="mt-0.5 text-sm text-blue-100/85">
              {greeting}, {user.fullName.split(" ")[0]} — live operational snapshot synced directly with Production PostgreSQL.
            </p>
          </div>

          {/* Executive Report Buttons */}
          {canDownloadDailyPdf && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="outline"
                className="bg-white text-slate-900 border-white hover:bg-blue-50 font-semibold"
                onClick={() => {
                  setPdfDate(todayIstKey);
                  setPdfModalOpen(true);
                }}
              >
                <Download className="h-4 w-4 text-blue-700" />
                Daily Summary PDF
              </Button>
              <Button
                className="bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/60 font-semibold"
                onClick={() => setWaModalOpen(true)}
                disabled={!execData}
              >
                <MessageCircle className="h-4 w-4" />
                Share on WhatsApp
              </Button>
            </div>
          )}
        </div>

        {/* Interactive Filter Bar */}
        {execData && (
          <div className="mt-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-t border-white/15 pt-4">
            <div className="flex flex-wrap items-center gap-2.5">
              {isSuperAdmin && (
                <select
                  value={collegeId}
                  onChange={(e) => setCollegeId(e.target.value)}
                  aria-label="Filter by College Scope"
                  className="h-9 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-medium text-white backdrop-blur-xs focus:outline-none focus:ring-2 focus:ring-blue-300"
                >
                  <option value="ALL" className="text-slate-900">
                    All Affiliated Colleges
                  </option>
                  {execData.filters.colleges.map((c) => (
                    <option key={c.id} value={c.id} className="text-slate-900">
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              )}

              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                aria-label="Filter by Academic Session"
                className="h-9 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-medium text-white backdrop-blur-xs focus:outline-none focus:ring-2 focus:ring-blue-300"
              >
                <option value="ALL" className="text-slate-900">
                  All Academic Sessions
                </option>
                {execData.filters.sessions.map((s) => (
                  <option key={s.id} value={s.id} className="text-slate-900">
                    {s.label} {s.isCurrent ? "(Current)" : s.isGlobal ? "(Global)" : ""}
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-lg border border-white/20 bg-white/10 p-0.5 text-xs">
                {(["TODAY", "MONTH", "SESSION"] as DashboardPeriod[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`rounded-md px-3 py-1.5 font-medium transition cursor-pointer ${
                      period === p
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-blue-100 hover:text-white"
                    }`}
                  >
                    {p === "TODAY" ? "Today" : p === "MONTH" ? "This Month" : "This Session"}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => loadSummary({ silent: true })}
              disabled={refreshing}
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        )}
      </div>

      {/* Quick Actions Pill Strip */}
      {quickActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {quickActions.map((qa) => (
            <Link
              key={qa.href + qa.label}
              href={qa.href}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition shadow-xs ${
                qa.primary
                  ? "border-blue-700 bg-blue-700 text-white hover:bg-blue-800"
                  : qa.badge && qa.badge > 0
                    ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700"
              }`}
            >
              {qa.icon}
              <span>{qa.label}</span>
              {typeof qa.badge === "number" && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    qa.badge > 0
                      ? "bg-red-600 text-white"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {qa.badge}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={() => loadSummary()} />}

      {loading ? (
        <BentoSkeleton />
      ) : agentData ? (
        /* ==================== AGENT PARTNER PORTAL ==================== */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiBentoCard
              href="/leads"
              label="My Referred Leads"
              value={agentData.agentPortal.myLeads}
              subtitle="Strictly your assigned leads"
              icon={<UserPlus className="h-5 w-5" />}
              tone="blue"
            />
            <KpiBentoCard
              href="/students"
              label="My Enrolled Students"
              value={agentData.agentPortal.myStudents}
              subtitle={`${agentData.agentPortal.myApplicationsTotal} total applications`}
              icon={<GraduationCap className="h-5 w-5" />}
              tone="emerald"
            />
            <KpiBentoCard
              href="/agents"
              label="Commission Earned"
              value={formatINR(agentData.agentPortal.commissionEarned)}
              subtitle={`Paid: ${formatINR(agentData.agentPortal.commissionPaid)}`}
              icon={<IndianRupee className="h-5 w-5" />}
              tone="indigo"
            />
            <KpiBentoCard
              href="/agents"
              label="Commission Payable"
              value={formatINR(agentData.agentPortal.commissionPayable)}
              subtitle="Pending payout clearance"
              icon={<Wallet className="h-5 w-5" />}
              tone="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="rounded-2xl">
              <CardHeader>
                <CardTitle>Application Status Breakdown</CardTitle>
                <CardDescription>Live progress of your submitted admissions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {agentData.agentPortal.appStatusBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">No applications submitted yet.</p>
                ) : (
                  agentData.agentPortal.appStatusBreakdown.map((item) => (
                    <div
                      key={item.status}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-semibold text-slate-800">{item.status}</span>
                      <Badge variant="info">{item.count}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>My Recent Student Leads</CardTitle>
                  <CardDescription>Latest leads submitted under your Agent Code.</CardDescription>
                </div>
                <Link href="/leads" className="text-xs font-semibold text-blue-700 hover:underline">
                  View All →
                </Link>
              </CardHeader>
              <div className="divide-y divide-slate-100">
                {agentData.agentPortal.recentLeads.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">No leads submitted yet.</p>
                ) : (
                  agentData.agentPortal.recentLeads.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{l.fullName}</p>
                        <p className="text-slate-500 truncate">
                          {l.courseName} · {l.collegeCode}
                        </p>
                      </div>
                      <Badge variant={l.status === "CONVERTED" ? "success" : "info"}>
                        {l.status}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      ) : staffData ? (
        /* ==================== FACULTY / STAFF WORKSPACE ==================== */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiBentoCard
              href="/timetable"
              label="Assigned Subjects"
              value={staffData.staffPortal.assignedSubjects.length}
              subtitle="Active courses & subjects"
              icon={<GraduationCap className="h-5 w-5" />}
              tone="blue"
            />
            <KpiBentoCard
              href="/attendance"
              label={`My Attendance (${staffData.staffPortal.monthAttendance.label})`}
              value={`${staffData.staffPortal.monthAttendance.percent}%`}
              subtitle={`${staffData.staffPortal.monthAttendance.presentDays} / ${staffData.staffPortal.monthAttendance.totalMarkedDays} day(s) present`}
              icon={<ClipboardCheck className="h-5 w-5" />}
              tone="emerald"
            />
            <KpiBentoCard
              href="/payroll"
              label="Leave Balance"
              value={staffData.staffPortal.leaveBalance.remaining}
              subtitle={`${staffData.staffPortal.leaveBalance.usedLeaves} used · ${staffData.staffPortal.leaveBalance.pendingCount} pending`}
              icon={<CalendarDays className="h-5 w-5" />}
              tone="violet"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="rounded-2xl">
              <CardHeader>
                <CardTitle>My Weekly Timetable</CardTitle>
                <CardDescription>Upcoming assigned teaching slots.</CardDescription>
              </CardHeader>
              <div className="divide-y divide-slate-100">
                {staffData.staffPortal.todaySlots.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">No timetable slots assigned yet.</p>
                ) : (
                  staffData.staffPortal.todaySlots.map((slot) => (
                    <div key={slot.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{slot.subjectName}</p>
                        <p className="text-slate-500">
                          {DAY_NAMES[slot.dayOfWeek] ?? `Day ${slot.dayOfWeek}`} · {slot.startTime}–{slot.endTime} · Room {slot.roomNo}
                        </p>
                      </div>
                      <Badge variant="info">{slot.courseCode}</Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="rounded-2xl">
              <CardHeader>
                <CardTitle>Recent Leave Requests</CardTitle>
                <CardDescription>Latest applications submitted under your profile.</CardDescription>
              </CardHeader>
              <div className="divide-y divide-slate-100">
                {staffData.staffPortal.leaveBalance.recentRequests.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">No leave requests recorded.</p>
                ) : (
                  staffData.staffPortal.leaveBalance.recentRequests.map((lr) => (
                    <div key={lr.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{lr.leaveType}</p>
                        <p className="text-slate-500">
                          {lr.startDate} to {lr.endDate} ({lr.totalDays} day{lr.totalDays > 1 ? "s" : ""})
                        </p>
                      </div>
                      <Badge
                        variant={
                          lr.status === "APPROVED"
                            ? "success"
                            : lr.status === "REJECTED"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {lr.status}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      ) : studentData ? (
        /* ==================== STUDENT WORKSPACE ==================== */
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiBentoCard
            href="/attendance"
            label="My Attendance"
            value={`${studentData.studentPortal.attendancePercent}%`}
            subtitle={`${studentData.studentPortal.attendancePresent} / ${studentData.studentPortal.attendanceTotal} classes`}
            icon={<ClipboardCheck className="h-5 w-5" />}
            tone={studentData.studentPortal.attendancePercent < 75 ? "amber" : "emerald"}
          />
          <KpiBentoCard
            href="/fee-collection"
            label="Fees Paid"
            value={formatINR(studentData.studentPortal.feesPaid)}
            subtitle="Verified payments recorded"
            icon={<IndianRupee className="h-5 w-5" />}
            tone="blue"
          />
          <KpiBentoCard
            href="/fee-collection"
            label="Pending Balance"
            value={formatINR(studentData.studentPortal.feesPending)}
            subtitle={
              studentData.studentPortal.student
                ? `${studentData.studentPortal.student.course.code} · Year ${studentData.studentPortal.student.currentYear}`
                : "Current balance"
            }
            icon={<Wallet className="h-5 w-5" />}
            tone={studentData.studentPortal.feesPending > 0 ? "amber" : "emerald"}
          />
        </div>
      ) : execData ? (
        /* ==================== EXECUTIVE / ADMIN / ACCOUNTANT / ADMISSION ==================== */
        <div className="space-y-6">
          {user.role === "ORG_ADMIN" && (
            <Card className="border-purple-200 bg-purple-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-purple-800">
                    Organization Workspace — {user.organizationName ?? "Assigned Organization"}
                  </p>
                  <p className="text-xs text-purple-700 mt-0.5">
                    Strictly isolated to your organization&apos;s colleges, campuses, students, and finance records.
                  </p>
                </div>
                <Badge variant="info">ORG_ADMIN</Badge>
              </div>
            </Card>
          )}
          {/* 6 Live KPI Bento Cards (Role-Aware) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <KpiBentoCard
              href="/students"
              label="Total Enrolled Students"
              value={execData.kpis.enrolledStudents.toLocaleString("en-IN")}
              subtitle={
                <span>
                  <strong className="text-emerald-700">+{execData.kpis.newStudentsThisMonth}</strong> this month ·{" "}
                  {execData.kpis.filledSeats} / {execData.kpis.totalSeats} seats ({execData.kpis.seatFillPct}%)
                </span>
              }
              icon={<Users className="h-5 w-5" />}
              tone="blue"
              extra={
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${execData.kpis.seatFillPct}%` }}
                  />
                </div>
              }
            />

            {execData.permissions.canSeeFinance && (
              <>
                <KpiBentoCard
                  href="/fee-collection"
                  label="Today's Collection"
                  value={formatINR(execData.kpis.todayCollection)}
                  subtitle={
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Cash {formatINRCompact(execData.kpis.todayCash)}
                      </span>
                      <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                        UPI / Bank {formatINRCompact(execData.kpis.todayUpiBank)}
                      </span>
                    </span>
                  }
                  icon={<IndianRupee className="h-5 w-5" />}
                  tone="emerald"
                  extra={
                    <p className="text-[11px] text-slate-500">
                      {execData.kpis.todayReceiptsCount} receipt(s) today · MTD{" "}
                      <strong className="text-slate-700">
                        {formatINRCompact(execData.kpis.monthToDateCollection)}
                      </strong>
                    </p>
                  }
                />

                <KpiBentoCard
                  href="/fee-collection"
                  label="Fee Collection & Dues"
                  value={formatINRCompact(execData.kpis.totalCollected)}
                  subtitle={
                    <span>
                      Pending Dues:{" "}
                      <strong className="text-amber-700">
                        {formatINRCompact(execData.kpis.totalPendingDues)}
                      </strong>{" "}
                      · <strong>{execData.kpis.collectionRecoveryPct}%</strong> recovered
                    </span>
                  }
                  icon={<Wallet className="h-5 w-5" />}
                  tone="indigo"
                  extra={
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${execData.kpis.collectionRecoveryPct}%` }}
                      />
                    </div>
                  }
                />
              </>
            )}

            {execData.permissions.canSeeApprovals && (
              <KpiBentoCard
                href="/approvals"
                label="Pending Website Approvals"
                value={execData.kpis.pendingApprovalsTotal}
                pulse={execData.kpis.pendingApprovalsTotal > 0}
                subtitle={
                  <span className="flex flex-wrap gap-1.5">
                    <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">
                      Students: {execData.kpis.pendingStudentRegistrations}
                    </span>
                    <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      Agents: {execData.kpis.pendingAgentRegistrations}
                    </span>
                  </span>
                }
                icon={<Inbox className="h-5 w-5" />}
                tone={execData.kpis.pendingApprovalsTotal > 0 ? "amber" : "slate"}
              />
            )}

            {execData.permissions.canSeeAttendance && (
              <KpiBentoCard
                href="/attendance"
                label="Today's Attendance Snapshot"
                value={
                  execData.kpis.todayStudentAttendance.marked > 0
                    ? `${execData.kpis.todayStudentAttendance.percent}%`
                    : "—"
                }
                subtitle={
                  <span>
                    Staff:{" "}
                    <strong>
                      {execData.kpis.todayStaffAttendance.effectivePresent} /{" "}
                      {execData.kpis.todayStaffAttendance.activeTotal}
                    </strong>{" "}
                    present
                  </span>
                }
                icon={<ClipboardCheck className="h-5 w-5" />}
                tone="violet"
                extra={
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">
                      Manual: {execData.alerts.biometricStatus.manualToday}
                    </span>
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">
                      Biometric: {execData.alerts.biometricStatus.biometricToday}
                    </span>
                  </span>
                }
              />
            )}

            {execData.permissions.canSeeNetwork && (
              <KpiBentoCard
                href="/colleges"
                label="Affiliated Network Summary"
                value={`${execData.kpis.network.collegesCount} Colleges`}
                subtitle={
                  <span className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <strong>{execData.kpis.network.coursesCount}</strong> Courses ·{" "}
                    <strong>{execData.kpis.network.facultyCount}</strong> Faculty ·{" "}
                    <strong>{execData.kpis.network.agentsCount}</strong> Agents
                  </span>
                }
                icon={<Building2 className="h-5 w-5" />}
                tone="slate"
              />
            )}

            {/* Extra KPI cards for Admission Handler (since finance/attendance/network hidden) */}
            {isAdmission && (
              <>
                <KpiBentoCard
                  href="/leads"
                  label="Today's Follow-Ups Due"
                  value={execData.alerts.todayFollowUpsCount}
                  subtitle="Leads waiting for callback"
                  icon={<PhoneCall className="h-5 w-5" />}
                  tone={execData.alerts.todayFollowUpsCount > 0 ? "amber" : "slate"}
                />
                <KpiBentoCard
                  href="/students"
                  label="Pending Original Documents"
                  value={execData.alerts.pendingDocsCount}
                  subtitle="Documents awaiting verification"
                  icon={<FileText className="h-5 w-5" />}
                  tone={execData.alerts.pendingDocsCount > 0 ? "amber" : "emerald"}
                />
              </>
            )}
          </div>

          {/* "Action Needed Today" Priority Bento Row */}
          {(execData.permissions.canSeeApprovals || execData.permissions.canSeeAttendance || isAdmission) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {execData.permissions.canSeeApprovals && (
                <Card className="rounded-2xl overflow-hidden">
                  <CardHeader className="flex flex-row items-center justify-between bg-slate-50/70">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Inbox className="h-4 w-4 text-amber-600" />
                        Pending Website Registrations
                      </CardTitle>
                      <CardDescription>
                        Latest 5 online Student &amp; Agent submissions awaiting review.
                      </CardDescription>
                    </div>
                    <Link
                      href="/approvals"
                      className="text-xs font-semibold text-blue-700 hover:underline shrink-0"
                    >
                      Open All →
                    </Link>
                  </CardHeader>
                  <div className="divide-y divide-slate-100">
                    {execData.pendingApprovalsQueue.length === 0 ? (
                      <div className="flex flex-col items-center justify-center p-8 text-center">
                        <CheckCircle2 className="h-9 w-9 text-emerald-500" />
                        <p className="mt-2 text-sm font-semibold text-slate-800">All caught up!</p>
                        <p className="text-xs text-slate-500">
                          Zero pending Student or Agent website registrations right now.
                        </p>
                      </div>
                    ) : (
                      execData.pendingApprovalsQueue.map((item) => (
                        <div
                          key={`${item.kind}-${item.id}`}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 hover:bg-slate-50/60"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={item.kind === "STUDENT" ? "info" : "success"}>
                                {item.kind}
                              </Badge>
                              <span className="font-mono text-[11px] font-semibold text-slate-500">
                                {item.refNo}
                              </span>
                              {item.eligibilityStatus && (
                                <Badge
                                  variant={
                                    item.eligibilityStatus === "Eligible" ? "success" : "danger"
                                  }
                                >
                                  {item.twelfthPercent !== null
                                    ? `${item.twelfthPercent}% · `
                                    : ""}
                                  {item.eligibilityStatus}
                                </Badge>
                              )}
                            </div>
                            <p className="mt-1 text-sm font-semibold text-slate-900 truncate">
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {item.subtitle} · {formatIstTimestamp(item.createdAt)}
                            </p>
                          </div>
                          <Link
                            href={item.href}
                            className="inline-flex w-fit items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 shrink-0"
                          >
                            Review <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              )}

              <Card className="rounded-2xl overflow-hidden">
                <CardHeader className="bg-slate-50/70">
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Operational Alerts &amp; Follow-Ups
                  </CardTitle>
                  <CardDescription>
                    Live action items across attendance, documents, CRM &amp; sync.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
                  {execData.permissions.canSeeAttendance && (
                    <Link
                      href="/attendance"
                      className="rounded-xl border border-slate-200 p-3.5 hover:border-amber-300 hover:bg-amber-50/40 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Low Attendance (&lt;75%)
                        </span>
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                        {execData.alerts.lowAttendanceCount}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Students needing attention →
                      </p>
                    </Link>
                  )}

                  {execData.permissions.canSeeAdmissions && (
                    <Link
                      href="/students"
                      className="rounded-xl border border-slate-200 p-3.5 hover:border-red-300 hover:bg-red-50/40 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Pending Original Docs
                        </span>
                        <FileText className="h-4 w-4 text-red-500" />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                        {execData.alerts.pendingDocsCount}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Unverified student files →
                      </p>
                    </Link>
                  )}

                  {execData.permissions.canSeeAdmissions && (
                    <Link
                      href="/leads"
                      className="rounded-xl border border-slate-200 p-3.5 hover:border-blue-300 hover:bg-blue-50/40 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Today&apos;s CRM Follow-Ups
                        </span>
                        <PhoneCall className="h-4 w-4 text-blue-600" />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                        {execData.alerts.todayFollowUpsCount}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Due or overdue callbacks →
                      </p>
                    </Link>
                  )}

                  {execData.permissions.canSeeAttendance && (
                    <Link
                      href="/attendance"
                      className="rounded-xl border border-slate-200 p-3.5 hover:border-violet-300 hover:bg-violet-50/40 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Biometric Sync Status
                        </span>
                        <Cpu className="h-4 w-4 text-violet-600" />
                      </div>
                      <p className="mt-2 text-sm font-bold text-slate-900">
                        Not Connected
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {execData.alerts.biometricStatus.manualToday} Manual ·{" "}
                        {execData.alerts.biometricStatus.biometricToday} Biometric today
                      </p>
                    </Link>
                  )}

                  {execData.permissions.canSeeFinance && (
                    <Link
                      href="/day-book"
                      className="rounded-xl border border-slate-200 p-3.5 hover:border-amber-300 hover:bg-amber-50/40 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Pending Day Book Verifications
                        </span>
                        <Wallet className="h-4 w-4 text-amber-600" />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                        {execData.alerts.pendingDayBookCount}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Petty cash closings awaiting review →
                      </p>
                    </Link>
                  )}

                  {(execData.permissions.canSeeFinance || execData.permissions.canSeeAttendance) && (
                    <Link
                      href="/payroll"
                      className="rounded-xl border border-slate-200 p-3.5 hover:border-indigo-300 hover:bg-indigo-50/40 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          Pending Leave Requests
                        </span>
                        <CalendarDays className="h-4 w-4 text-indigo-600" />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                        {execData.alerts.pendingLeavesCount}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Staff leaves awaiting approval →
                      </p>
                    </Link>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Modern Visual Analytics Bento Row (65% / 35%) */}
          {(execData.permissions.canSeeFinance || execData.permissions.canSeeAdmissions) && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {execData.permissions.canSeeFinance && (
                <Card
                  className={`rounded-2xl ${
                    execData.permissions.canSeeAdmissions || isAccountant
                      ? "xl:col-span-8"
                      : "xl:col-span-12"
                  }`}
                >
                  <CardHeader>
                    <CardTitle>Monthly Fee Collection Trend</CardTitle>
                    <CardDescription>
                      Verified collections versus billed fee installments (INR).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <MonthlyCollectionChart data={execData.analytics.monthlyTrend} />
                  </CardContent>
                </Card>
              )}

              <Card
                className={`rounded-2xl ${
                  execData.permissions.canSeeFinance ? "xl:col-span-4" : "xl:col-span-12"
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">
                      {chartTab === "modes" ? "Payment Modes" : "Admissions Funnel"}
                    </CardTitle>
                    {execData.permissions.canSeeFinance && execData.permissions.canSeeAdmissions && (
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setChartTab("modes")}
                          className={`rounded px-2 py-1 font-medium cursor-pointer ${
                            chartTab === "modes"
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-500"
                          }`}
                        >
                          Modes
                        </button>
                        <button
                          type="button"
                          onClick={() => setChartTab("funnel")}
                          className={`rounded px-2 py-1 font-medium cursor-pointer ${
                            chartTab === "funnel"
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-500"
                          }`}
                        >
                          Funnel
                        </button>
                      </div>
                    )}
                  </div>
                  <CardDescription>
                    {chartTab === "modes"
                      ? `Split across ${period === "TODAY" ? "today" : period === "MONTH" ? "this month" : "selected session"}`
                      : "Lead to confirmed student conversion pipeline"}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {chartTab === "modes" && execData.permissions.canSeeFinance ? (
                    <PaymentModesDonutChart
                      data={execData.analytics.paymentModeSplit}
                      totalAmount={execData.analytics.periodTotalAmount}
                    />
                  ) : (
                    <AdmissionsFunnelChart funnel={execData.analytics.admissionsFunnel} />
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Affiliated Colleges Performance Table OR Seat Availability (Admission Handler) */}
          {isAdmission ? (
            <Card className="rounded-2xl overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Seat Availability by College</CardTitle>
                  <CardDescription>Live intake capacity &amp; open seats across programs.</CardDescription>
                </div>
                <Link href="/admissions" className="text-xs font-semibold text-blue-700 hover:underline">
                  Manage Admissions →
                </Link>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3 font-medium">College</th>
                      <th className="px-5 py-3 font-medium text-right">Filled</th>
                      <th className="px-5 py-3 font-medium text-right">Total Seats</th>
                      <th className="px-5 py-3 font-medium text-right">Open Seats</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {execData.seatsByCollege.map((s) => (
                      <tr key={s.collegeId}>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900">{s.collegeName}</p>
                          <Badge variant="info" className="mt-0.5">{s.collegeCode}</Badge>
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums">{s.filledSeats}</td>
                        <td className="px-5 py-3 text-right tabular-nums">{s.totalSeats}</td>
                        <td className="px-5 py-3 text-right tabular-nums font-bold text-emerald-700">
                          {s.availableSeats}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <Card className="rounded-2xl overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Affiliated Colleges Performance Overview</CardTitle>
                  <CardDescription>
                    {isSuperAdmin
                      ? "Click any college row to filter the entire command center to that campus."
                      : "Live campus metrics across courses, students, fees, and attendance."}
                  </CardDescription>
                </div>
                {isSuperAdmin && collegeId !== "ALL" && (
                  <Button variant="outline" size="sm" onClick={() => setCollegeId("ALL")}>
                    Reset to All Colleges
                  </Button>
                )}
              </CardHeader>
              {execData.collegePerformance.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No active colleges found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-5 py-3 font-medium">College Name &amp; Location</th>
                        <th className="px-4 py-3 font-medium text-right">Courses</th>
                        <th className="px-4 py-3 font-medium">Students / Seats</th>
                        {!isAccountant && (
                          <th className="px-4 py-3 font-medium text-right">Faculty</th>
                        )}
                        {execData.permissions.canSeeFinance && (
                          <>
                            <th className="px-4 py-3 font-medium text-right">Collected (₹)</th>
                            <th className="px-4 py-3 font-medium text-right">Pending Dues (₹)</th>
                          </>
                        )}
                        {execData.permissions.canSeeAttendance && (
                          <th className="px-4 py-3 font-medium text-right">Today&apos;s Att.</th>
                        )}
                        {isSuperAdmin && (
                          <th className="px-5 py-3 font-medium text-right">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {execData.collegePerformance.map((c) => {
                        const seatPct =
                          c.totalSeats > 0
                            ? Math.min(100, Math.round((c.studentsCount / c.totalSeats) * 100))
                            : 0;
                        return (
                          <tr
                            key={c.id}
                            onClick={() => isSuperAdmin && setCollegeId(c.id)}
                            className={`transition ${
                              isSuperAdmin ? "cursor-pointer hover:bg-blue-50/50" : "hover:bg-slate-50/60"
                            } ${collegeId === c.id ? "bg-blue-50/70" : ""}`}
                          >
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-900">{c.name}</span>
                                <Badge variant="info">{c.code}</Badge>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {c.city}, {c.state} · {c.universityCode}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                              {c.coursesCount}
                            </td>
                            <td className="px-4 py-3.5 min-w-[130px]">
                              <div className="flex items-center justify-between text-xs tabular-nums">
                                <span className="font-semibold text-slate-900">
                                  {c.studentsCount}
                                </span>
                                <span className="text-slate-400">/ {c.totalSeats}</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-blue-600"
                                  style={{ width: `${seatPct}%` }}
                                />
                              </div>
                            </td>
                            {!isAccountant && (
                              <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                                {c.facultyCount}
                              </td>
                            )}
                            {execData.permissions.canSeeFinance && (
                              <>
                                <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-emerald-700">
                                  {formatINR(c.collected)}
                                </td>
                                <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-amber-700">
                                  {formatINR(c.pendingDues)}
                                </td>
                              </>
                            )}
                            {execData.permissions.canSeeAttendance && (
                              <td className="px-4 py-3.5 text-right text-xs tabular-nums text-slate-700">
                                {c.todayStudentPct !== null ? (
                                  <span className="font-semibold">{c.todayStudentPct}%</span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                                <p className="text-[10px] text-slate-400">
                                  Staff {c.todayStaffPresent}/{c.todayStaffTotal}
                                </p>
                              </td>
                            )}
                            {isSuperAdmin && (
                              <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                <span className="text-xs font-semibold text-blue-700 hover:underline">
                                  Open Scope →
                                </span>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {/* Bottom Bento Row: Recent Fee Receipts + Recent Audit Activity (SUPER_ADMIN only) */}
          {(execData.permissions.canSeeFinance || execData.permissions.canSeeAudit) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {execData.permissions.canSeeFinance && (
                <Card
                  className={`rounded-2xl overflow-hidden ${
                    execData.permissions.canSeeAudit ? "" : "lg:col-span-2"
                  }`}
                >
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle>Recent Fee Receipts</CardTitle>
                      <CardDescription>
                        Latest verified payments with 1-click dual-copy A4 PDF download.
                      </CardDescription>
                    </div>
                    <Link
                      href="/fee-collection?tab=receipts"
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View All →
                    </Link>
                  </CardHeader>
                  {execData.recentReceipts.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500">
                      No verified fee receipts recorded yet for this scope.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {execData.recentReceipts.map((r) => (
                        <div
                          key={r.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3 hover:bg-slate-50/60"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-blue-700">
                                {r.receiptNo}
                              </span>
                              <Badge variant="muted">{r.methodLabel}</Badge>
                              <span className="text-[11px] text-slate-400">
                                {r.collegeCode} · {r.courseCode}
                              </span>
                            </div>
                            <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                              {r.studentName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatIstTimestamp(r.issuedAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-sm font-bold text-emerald-700 tabular-nums">
                              {formatINR(r.amount)}
                            </span>
                            <a
                              href={`/api/pdf/receipts/${r.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                            >
                              <Download className="h-3 w-3" /> PDF
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {execData.permissions.canSeeAudit && (
                <Card className="rounded-2xl overflow-hidden">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-indigo-600" />
                        Recent Audit Activity
                      </CardTitle>
                      <CardDescription>
                        Immutable security &amp; operational trail (IST timestamps).
                      </CardDescription>
                    </div>
                    <Link
                      href="/audit-logs"
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View All →
                    </Link>
                  </CardHeader>
                  {execData.recentAudit.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500">No audit entries recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {execData.recentAudit.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-50/60"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {log.action}{" "}
                              <span className="font-normal text-slate-500">
                                · {log.module}
                              </span>
                            </p>
                            <p className="text-slate-500 truncate">
                              {log.actorEmail} ·{" "}
                              <span className="font-medium text-slate-700">
                                {log.collegeCode}
                              </span>
                            </p>
                          </div>
                          <span className="shrink-0 text-[11px] text-slate-400">
                            {formatIstTimestamp(log.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}
        </div>
      ) : (
        <TableSkeleton rows={4} cols={4} />
      )}

      {/* Daily Executive Summary PDF Modal */}
      {canDownloadDailyPdf && (
        <Modal
          open={pdfModalOpen}
          onClose={() => setPdfModalOpen(false)}
          title={
            isAccountant
              ? "Download Daily Collection Summary PDF"
              : "Download Daily Executive Summary PDF"
          }
          description="Generates a crisp 1-page A4 Portrait executive report from live Production PostgreSQL."
        >
          <div className="space-y-4">
            <div>
              <Label htmlFor="daily-pdf-date">Report Date (IST) *</Label>
              <Input
                id="daily-pdf-date"
                type="date"
                value={pdfDate}
                max={todayIstKey}
                onChange={(e) => setPdfDate(e.target.value)}
              />
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
              <p>
                <strong>Scope:</strong> {data?.scope.collegeName ?? "All Affiliated Colleges"}
              </p>
              <p>
                <strong>Session:</strong> {data?.scope.sessionLabel ?? "Current"}
              </p>
              <p>
                <strong>Contents:</strong>{" "}
                {isAccountant
                  ? "Today's collection, mode split, MTD collection, pending dues, and college-wise collection table."
                  : "Financial summary, admissions/leads/approvals snapshot, daily attendance & biometric split, and college-wise performance table."}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPdfModalOpen(false)}>
                Cancel
              </Button>
              <a
                href={dailyPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPdfModalOpen(false)}
              >
                <Button>
                  <Download className="h-4 w-4" /> Download A4 PDF
                </Button>
              </a>
            </div>
          </div>
        </Modal>
      )}

      {/* Share Daily Summary on WhatsApp Modal */}
      {canDownloadDailyPdf && (
        <Modal
          open={waModalOpen}
          onClose={() => setWaModalOpen(false)}
          title="Share Daily Summary on WhatsApp"
          description="Formatted live summary ready to send to Management / Directors."
        >
          <div className="space-y-4">
            <pre className="whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 font-sans text-xs leading-relaxed text-slate-800 max-h-80 overflow-y-auto">
              {whatsappText}
            </pre>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(whatsappText);
                    toast.success("Daily summary copied to clipboard!");
                  } catch {
                    toast.error("Could not copy automatically. Select the text manually.");
                  }
                }}
              >
                <Copy className="h-4 w-4" /> Copy Summary Text
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button className="bg-emerald-600 hover:bg-emerald-500 text-white">
                  <MessageCircle className="h-4 w-4" /> Open in WhatsApp
                </Button>
              </a>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
