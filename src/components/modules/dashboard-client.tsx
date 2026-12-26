"use client";

import * as React from "react";
import Link from "next/link";
import {
  Building2,
  CalendarRange,
  GraduationCap,
  Inbox,
  Landmark,
  ShieldCheck,
  Users,
  ArrowRight,
  Lock,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { ROLE_LABELS, UPCOMING_PHASE_MODULES } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import type { AuthContext } from "@/lib/tenant";

interface DashboardStats {
  role: string;
  collegeId: string | null;
  collegeName: string | null;
  metrics: {
    universitiesCount: number;
    collegesCount: number;
    coursesCount: number;
    activeSessionsCount: number;
    usersCount: number;
    totalSeats: number;
    filledSeats: number;
    leadsCount: number;
    pendingAppsCount: number;
    studentsCount: number;
    payableCommission: number;
    pendingStudentRegistrations?: number;
    pendingAgentRegistrations?: number;
  };
  recentAudit: Array<{
    id: string;
    module: string;
    action: string;
    actorEmail: string | null;
    entityType: string;
    createdAt: string;
    college: { code: string } | null;
  }>;
  collegeBreakdown: Array<{
    id: string;
    name: string;
    code: string;
    city: string;
    state: string;
    university: { code: string };
    _count: { courses: number; users: number; sessions: number };
  }>;
}

export function DashboardClient({ user }: { user: AuthContext }) {
  const [data, setData] = React.useState<DashboardStats | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const loadStats = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/stats", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load dashboard summary");
        setLoading(false);
        return;
      }
      setData(json);
    } catch {
      setError("Network error while loading dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadStats();
  }, [loadStats]);

  const occupancyPct =
    data && data.metrics.totalSeats > 0
      ? Math.round((data.metrics.filledSeats / data.metrics.totalSeats) * 100)
      : 0;

  const upcomingModules = UPCOMING_PHASE_MODULES.filter((m) =>
    m.roles.includes(user.role)
  );

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back, {user.fullName.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user.role === "SUPER_ADMIN"
              ? "Consultancy-wide overview across all affiliated colleges."
              : `Isolated workspace for ${user.collegeName ?? "your college"} · ${ROLE_LABELS[user.role]}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">All 7 Phases Live</Badge>
          <Badge variant="success">
            {user.role === "SUPER_ADMIN" ? "Global Access" : `Scoped: ${user.collegeCode ?? "College"}`}
          </Badge>
        </div>
      </div>

      {error && <ErrorAlert message={error} onRetry={loadStats} />}

      {/* Pending Website Registrations Summary Card */}
      {["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(user.role) && (
        <Card className="border-amber-200 bg-gradient-to-r from-amber-50/90 via-white to-blue-50/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                <Inbox className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Pending Website Registrations
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Review new online student applications &amp; partner agent enquiries submitted on the main website.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                  <Link
                    href="/approvals?tab=students&status=PENDING"
                    className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 py-1 font-semibold text-blue-900 hover:bg-blue-50"
                  >
                    Pending Students:
                    <span className="rounded-full bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {loading ? "—" : data?.metrics.pendingStudentRegistrations ?? 0}
                    </span>
                  </Link>
                  <Link
                    href="/approvals?tab=agents&status=PENDING"
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 font-semibold text-emerald-900 hover:bg-emerald-50"
                  >
                    Pending Agents:
                    <span className="rounded-full bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {loading ? "—" : data?.metrics.pendingAgentRegistrations ?? 0}
                    </span>
                  </Link>
                </div>
              </div>
            </div>
            <Link
              href="/approvals"
              className="inline-flex w-fit items-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800 transition-colors shrink-0"
            >
              Open Approvals Center <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {user.role === "SUPER_ADMIN" ? (
          <>
            <StatCard
              label="Affiliating Universities"
              value={loading ? "—" : data?.metrics.universitiesCount ?? 0}
              hint="Active regulatory boards"
              icon={<Landmark className="h-5 w-5" />}
              accent="indigo"
            />
            <StatCard
              label="Affiliated Colleges"
              value={loading ? "—" : data?.metrics.collegesCount ?? 0}
              hint="Isolated tenant workspaces"
              icon={<Building2 className="h-5 w-5" />}
              accent="blue"
            />
          </>
        ) : (
          <>
            <StatCard
              label="Current Sessions"
              value={loading ? "—" : data?.metrics.activeSessionsCount ?? 0}
              hint="Active academic cycles"
              icon={<CalendarRange className="h-5 w-5" />}
              accent="indigo"
            />
            <StatCard
              label="Seat Utilization"
              value={loading ? "—" : `${occupancyPct}%`}
              hint={
                loading
                  ? "Loading..."
                  : `${data?.metrics.filledSeats ?? 0} / ${data?.metrics.totalSeats ?? 0} seats filled`
              }
              icon={<Users className="h-5 w-5" />}
              accent="amber"
            />
          </>
        )}

        <StatCard
          label="Active Courses"
          value={loading ? "—" : data?.metrics.coursesCount ?? 0}
          hint="UG, PG & Diploma programs"
          icon={<GraduationCap className="h-5 w-5" />}
          accent="emerald"
        />

        {user.role === "SUPER_ADMIN" || user.role === "COLLEGE_ADMIN" ? (
          <StatCard
            label="Active Users"
            value={loading ? "—" : data?.metrics.usersCount ?? 0}
            hint={user.role === "SUPER_ADMIN" ? "Across all colleges" : "Staff, agents & students"}
            icon={<ShieldCheck className="h-5 w-5" />}
            accent="slate"
          />
        ) : (
          <StatCard
            label="Total Intake Capacity"
            value={loading ? "—" : data?.metrics.totalSeats ?? 0}
            hint={`${data?.metrics.filledSeats ?? 0} currently enrolled`}
            icon={<Building2 className="h-5 w-5" />}
            accent="blue"
          />
        )}
      </div>

      {/* Super Admin: Affiliated College Breakdown */}
      {user.role === "SUPER_ADMIN" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Affiliated Colleges Overview</CardTitle>
              <CardDescription>
                Each college operates inside a strictly isolated tenant boundary.
              </CardDescription>
            </div>
            <Link
              href="/colleges"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
            >
              Manage Colleges <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          {loading ? (
            <TableSkeleton rows={3} cols={5} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 font-medium">College</th>
                    <th className="px-5 py-3 font-medium">Code</th>
                    <th className="px-5 py-3 font-medium">University</th>
                    <th className="px-5 py-3 font-medium">Location</th>
                    <th className="px-5 py-3 font-medium text-right">Courses</th>
                    <th className="px-5 py-3 font-medium text-right">Users</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.collegeBreakdown ?? []).map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 font-medium text-slate-900">{c.name}</td>
                      <td className="px-5 py-3.5">
                        <Badge variant="info">{c.code}</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{c.university.code}</td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {c.city}, {c.state}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                        {c._count.courses}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                        {c._count.users}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Security / Audit Activity for Admins */}
        {(user.role === "SUPER_ADMIN" || user.role === "COLLEGE_ADMIN") && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Audit Activity</CardTitle>
                <CardDescription>
                  Immutable log of logins, permissions, colleges, and course updates.
                </CardDescription>
              </div>
              <Link
                href="/audit-logs"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            {loading ? (
              <TableSkeleton rows={4} cols={3} />
            ) : (
              <div className="divide-y divide-slate-100">
                {(data?.recentAudit ?? []).length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">No audit entries recorded yet.</p>
                ) : (
                  (data?.recentAudit ?? []).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 truncate">
                          {log.action}{" "}
                          <span className="font-normal text-slate-500">
                            · {log.module}
                          </span>
                        </p>
                        <p className="text-slate-500 truncate">
                          {log.actorEmail ?? "System"}
                          {log.college ? ` (${log.college.code})` : " (Global)"}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </Card>
        )}

        {/* Roadmap for this role */}
        <Card>
          <CardHeader>
            <CardTitle>Role Module Rollout Status</CardTitle>
            <CardDescription>
              Modules assigned to <strong>{ROLE_LABELS[user.role]}</strong> across build phases.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                Auth, RBAC, Colleges, Sessions, Courses &amp; Audit
              </span>
              <Badge variant="success">Live · P1</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                CRM, Online Admission, Docs, Students &amp; Agents
              </span>
              <Badge variant="success">Live · P2</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                Fees, Razorpay, PDF Receipts &amp; Accounts
              </span>
              <Badge variant="success">Live · P3</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                Attendance, QR ID Cards, Timetable &amp; LMS
              </span>
              <Badge variant="success">Live · P4</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                Exams, Marksheets &amp; Dept Library
              </span>
              <Badge variant="success">Live · P5</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                Payroll, Leave, Hostel &amp; Transport
              </span>
              <Badge variant="success">Live · P6</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                WhatsApp Alerts, Reports Hub &amp; Deployment
              </span>
              <Badge variant="success">Live · P7</Badge>
            </div>
            {upcomingModules.map((mod) => (
              <div
                key={mod.label}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500"
              >
                <span className="flex items-center gap-2 font-medium">
                  <Lock className="h-3.5 w-3.5" />
                  {mod.label}
                </span>
                <Badge variant="muted">Phase {mod.phase}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
