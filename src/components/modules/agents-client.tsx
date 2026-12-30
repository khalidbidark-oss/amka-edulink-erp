"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  IndianRupee,
  KeyRound,
  MessageCircle,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import type { UserRole } from "@prisma/client";
import { AgentFormModal } from "./agents/agent-form-modal";
import { Agent360Drawer } from "./agents/agent-360-drawer";
import type {
  AgentKpis,
  AgentRow,
  CollegeOption,
  SessionOption,
} from "./agents/types";

type TabKey = "agents" | "submissions";

interface PendingAgentSubmissionRow {
  id: string;
  referenceNo: string;
  fullName: string;
  phone: string;
  department: string | null;
  admissionYear: number | null;
  approvalStatus: string;
  createdAt: string;
  masterCourse?: { name: string; code: string } | null;
  course?: { name: string; code: string } | null;
  agent?: { agencyName: string; agentCode: string } | null;
}

export function AgentsClient({
  isSuperAdmin,
  canManageAgents,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canManageAgents: boolean;
  canReadCommissions?: boolean;
  canManageRules?: boolean;
  canPayout?: boolean;
  canViewEnquiries?: boolean;
}) {
  const [tab, setTab] = React.useState<TabKey>("agents");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [sessions, setSessions] = React.useState<SessionOption[]>([]);

  const [collegeFilter, setCollegeFilter] = React.useState("ALL");
  const [sessionFilter, setSessionFilter] = React.useState("ALL");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");

  const [agents, setAgents] = React.useState<AgentRow[]>([]);
  const [agentSubmissions, setAgentSubmissions] = React.useState<PendingAgentSubmissionRow[]>([]);
  const [kpis, setKpis] = React.useState<AgentKpis>({
    activeAgents: 0,
    pendingAgentRequests: 0,
    pendingCollegeSubmissions: 0,
    referredLeads: 0,
    referredAdmissions: 0,
    conversionPct: 0,
    totalFixedRateValue: 0,
    totalPaidToAmka: 0,
    lockedCommissions: 0,
    netPayableCommissions: 0,
    totalDisbursedPayouts: 0,
  });

  // Modals & Drawers
  const [agentModalOpen, setAgentModalOpen] = React.useState(false);
  const [editingAgent, setEditingAgent] = React.useState<AgentRow | null>(null);
  const [viewAgentId, setViewAgentId] = React.useState<string | null>(null);
  const [welcomeCreds, setWelcomeCreds] = React.useState<{
    agentCode: string;
    agencyName: string;
    email?: string;
    password?: string;
    referralUrl?: string;
  } | null>(null);

  // SUPER_ADMIN Password Vault Modal
  const [pwdAgent, setPwdAgent] = React.useState<AgentRow | null>(null);
  const [revealedPwd, setRevealedPwd] = React.useState<string | null>(null);
  const [newPwd, setNewPwd] = React.useState("");
  const [pwdBusy, setPwdBusy] = React.useState(false);

  const loadMeta = React.useCallback(async () => {
    try {
      const [colRes, sesRes] = await Promise.all([
        fetch("/api/colleges?limit=200", { cache: "no-store" }),
        fetch("/api/sessions?limit=100", { cache: "no-store" }),
      ]);
      const colData = await colRes.json().catch(() => ({}));
      const sesData = await sesRes.json().catch(() => ({}));
      setColleges(colData.colleges ?? colData.data ?? []);
      setSessions(sesData.sessions ?? sesData.data ?? []);
    } catch {
      // non-fatal
    }
  }, []);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (collegeFilter !== "ALL") qs.set("collegeId", collegeFilter);
      if (sessionFilter !== "ALL") qs.set("sessionId", sessionFilter);
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);

      const [agRes, subRes] = await Promise.all([
        fetch(`/api/agents?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/approvals?status=PENDING&source=AGENT", { cache: "no-store" }),
      ]);

      const agData = await agRes.json().catch(() => ({}));
      if (!agRes.ok) throw new Error(agData.error || "Failed to load agents");
      setAgents(agData.data ?? []);
      if (agData.kpis) setKpis(agData.kpis);

      const subData = await subRes.json().catch(() => ({}));
      const allPending = (subData.students ?? []) as PendingAgentSubmissionRow[];
      setAgentSubmissions(
        allPending.filter(
          (s) => s.approvalStatus === "PENDING_COLLEGE_ASSIGNMENT" || Boolean(s.agent)
        )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load agents module");
    } finally {
      setLoading(false);
    }
  }, [collegeFilter, sessionFilter, search, statusFilter]);

  React.useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function copyReferral(url: string, code: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Referral link (${code}) copied!`);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  }

  async function toggleSuspendAgent(agent: AgentRow) {
    const nextStatus = agent.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const res = await fetch(`/api/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Update failed");
      return;
    }
    toast.success(`Agent ${nextStatus === "ACTIVE" ? "activated" : "suspended"}`);
    loadAll();
  }

  async function deleteAgent(agent: AgentRow) {
    if (!confirm(`Delete partner agent ${agent.agencyName} (${agent.agentCode})?`)) return;
    const res = await fetch(`/api/agents/${agent.id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || "Unable to delete agent");
      return;
    }
    toast.success("Partner agent deleted");
    loadAll();
  }

  async function handleRevealPassword() {
    if (!pwdAgent) return;
    setPwdBusy(true);
    try {
      const res = await fetch(`/api/agents/${pwdAgent.id}/reset-password`, { cache: "no-store" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || "Unable to reveal password");
        return;
      }
      setRevealedPwd(d.password || "Not stored in vault (reset below)");
    } finally {
      setPwdBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwdAgent || newPwd.length < 8) return;
    setPwdBusy(true);
    try {
      const res = await fetch(`/api/agents/${pwdAgent.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: newPwd }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || "Failed to reset password");
        return;
      }
      setRevealedPwd(newPwd);
      setNewPwd("");
      toast.success("Agent password reset & active sessions revoked");
    } finally {
      setPwdBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Agents</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage AMKA EduLink partner agents, central admissions pipeline &amp; college allocation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="h-9 w-44 text-xs">
            <option value="ALL">All Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
          <Select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="h-9 w-36 text-xs">
            <option value="ALL">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
          <Link
            href="/agents/requests"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
          >
            <UserCheck className="h-4 w-4" />
            Agent Requests ({kpis.pendingAgentRequests})
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          {canManageAgents && (
            <Button
              size="sm"
              onClick={() => {
                setEditingAgent(null);
                setAgentModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Agent
            </Button>
          )}
        </div>
      </div>

      {/* 5 Live Bento KPIs (Fixed-Rate Model) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatCard
          label="Active Partner Agents"
          value={String(kpis.activeAgents)}
          hint="Verified AMKA partner logins"
          icon={<Users className="h-5 w-5" />}
          accent="blue"
        />
        <Link href="/agents/requests" className="block transition hover:scale-[1.01]">
          <StatCard
            label="Pending Agent Requests"
            value={String(kpis.pendingAgentRequests)}
            hint="Click to review & approve →"
            icon={<UserCheck className="h-5 w-5" />}
            accent="amber"
          />
        </Link>
        <StatCard
          label="Agent Admissions"
          value={`${kpis.pendingCollegeSubmissions ?? 0} / ${kpis.referredAdmissions}`}
          hint="Pending College / Enrolled"
          icon={<UserPlus className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          label="Total Fixed-Rate Value"
          value={formatINR(kpis.totalFixedRateValue ?? 0)}
          hint="Agreed AMKA net obligation"
          icon={<IndianRupee className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Agent Paid to AMKA"
          value={formatINR(kpis.totalPaidToAmka ?? 0)}
          hint="Synced with /accounts"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={() => loadAll()} />}

      {/* 2 Clean Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "agents" ? "default" : "ghost"} size="sm" onClick={() => setTab("agents")}>
          1. Partner Agents ({agents.length})
        </Button>
        <Button variant={tab === "submissions" ? "default" : "ghost"} size="sm" onClick={() => setTab("submissions")}>
          2. Agent Submissions (Pending College)
          {agentSubmissions.length > 0 && (
            <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {agentSubmissions.length}
            </span>
          )}
        </Button>
        <div className="ml-auto">
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Tab Content */}
      <Card className="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6"><TableSkeleton rows={6} /></div>
        ) : tab === "agents" ? (
          <div>
            <div className="flex flex-col sm:flex-row gap-3 border-b border-slate-100 p-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search agent name, agency, code (AGT-0001), phone, or city..."
                  className="pl-9 h-9 text-xs"
                />
              </div>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-44 h-9 text-xs">
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>

            {agents.length === 0 ? (
              <EmptyState title="No partner agents found" description="Create an agent or approve a public application in Agent Requests." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Agent &amp; Agency</th>
                      <th className="px-4 py-3">Connection</th>
                      <th className="px-4 py-3 text-right">Pipeline</th>
                      <th className="px-4 py-3 text-right">Students Fee Paid</th>
                      <th className="px-4 py-3 text-right">AMKA Fixed Rate / Paid / Balance</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {agents.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-blue-800">{a.agentCode}</span>
                            <span className="font-semibold text-slate-900">{a.agencyName}</span>
                          </div>
                          <p className="text-slate-600 mt-0.5">{a.user.fullName} · {a.user.phone || a.user.email}</p>
                          {(a.city || a.state) && (
                            <p className="text-[11px] text-slate-400">{[a.city, a.state].filter(Boolean).join(", ")}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant="info">Connected to: AMKA EduLink HQ</Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap text-slate-700">
                          {a.stats.leads} / {a.stats.applications} / <strong>{a.stats.students}</strong>
                          <p className="text-[10px] text-slate-400">Leads / Apps / Enrolled</p>
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-slate-900">
                          {formatINR(a.stats.feesCollected)}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                          <p className="text-slate-700">Rate: {formatINR(a.stats.fixedRateValue ?? 0)}</p>
                          <p className="text-emerald-700 font-semibold">Paid: {formatINR(a.stats.paidToAmka ?? 0)}</p>
                          <p className="text-amber-700">Bal: {formatINR(a.stats.balanceToAmka ?? 0)}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant={a.status === "ACTIVE" ? "success" : "danger"}>{a.status}</Badge>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="View 360° Profile" onClick={() => setViewAgentId(a.id)}>
                              <Eye className="h-3.5 w-3.5" /> 360°
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="Copy Referral Link" onClick={() => copyReferral(a.referralUrl, a.agentCode)}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <a
                              href={`https://wa.me/${(a.whatsappPhone || a.user.phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(`Your AMKA EduLink Referral Link (${a.agentCode}):\n${a.referralUrl}`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Share Referral Link on WhatsApp"
                              className="inline-flex h-7 items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                            {canManageAgents && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="Edit Agent" onClick={() => { setEditingAgent(a); setAgentModalOpen(true); }}>
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {isSuperAdmin && (
                              <>
                                <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="View / Reset Password" onClick={() => { setPwdAgent(a); setRevealedPwd(null); setNewPwd(""); }}>
                                  <KeyRound className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title={a.status === "ACTIVE" ? "Suspend" : "Activate"} onClick={() => toggleSuspendAgent(a)}>
                                  <PauseCircle className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="sm" variant="outline" className="h-7 px-2 text-[11px] text-red-600 border-red-200 hover:bg-red-50" title="Delete Agent" onClick={() => deleteAgent(a)}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : agentSubmissions.length === 0 ? (
          <EmptyState
            title="No pending agent submissions"
            description="Students submitted by partner agents awaiting AMKA EduLink college assignment will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Ref #</th>
                  <th className="px-4 py-3">Student &amp; Phone</th>
                  <th className="px-4 py-3">Submitted By Agent</th>
                  <th className="px-4 py-3">Requested Department</th>
                  <th className="px-4 py-3">Requested Course &amp; Year</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agentSubmissions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-blue-800">{s.referenceNo}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{s.fullName}</p>
                      <p className="text-[11px] text-slate-500">{s.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      {s.agent ? (
                        <span className="font-medium text-slate-800">
                          {s.agent.agencyName} · <span className="font-mono">{s.agent.agentCode}</span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{s.department || "—"}</td>
                    <td className="px-4 py-3 text-slate-800 font-medium">
                      {s.masterCourse?.name ?? s.course?.name ?? "—"} (Year {s.admissionYear ?? 1})
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(s.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href="/approvals?status=PENDING"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        Assign College &amp; Approve →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modals & Drawers */}
      <AgentFormModal
        open={agentModalOpen}
        onClose={() => setAgentModalOpen(false)}
        editingAgent={editingAgent}
        colleges={colleges}
        prefillEnquiry={null}
        onSaved={(created) => {
          loadAll();
          if (created) setWelcomeCreds(created);
        }}
      />

      <Modal open={Boolean(welcomeCreds)} onClose={() => setWelcomeCreds(null)} title="Agent Login & Referral Link Ready">
        {welcomeCreds && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1.5">
              <p><strong>Agency:</strong> {welcomeCreds.agencyName} ({welcomeCreds.agentCode})</p>
              {welcomeCreds.email && <p><strong>Email:</strong> {welcomeCreds.email}</p>}
              {welcomeCreds.password && <p><strong>Password:</strong> <span className="font-mono">{welcomeCreds.password}</span></p>}
              {welcomeCreds.referralUrl && <p className="break-all"><strong>Referral Link:</strong> <span className="font-mono">{welcomeCreds.referralUrl}</span></p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {welcomeCreds.referralUrl && (
                <Button variant="outline" size="sm" onClick={() => copyReferral(welcomeCreds.referralUrl!, welcomeCreds.agentCode)}>
                  <Copy className="h-3.5 w-3.5" /> Copy Referral Link
                </Button>
              )}
              <Button size="sm" onClick={() => setWelcomeCreds(null)}>Done</Button>
            </div>
          </div>
        )}
      </Modal>

      <Agent360Drawer agentId={viewAgentId} onClose={() => setViewAgentId(null)} />

      {/* SUPER_ADMIN Password Vault Modal */}
      <Modal open={Boolean(pwdAgent)} onClose={() => setPwdAgent(null)} title={`Password Vault — ${pwdAgent?.agentCode}`}>
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-slate-500">Current Stored Password (AES-256-GCM):</p>
              <p className="font-mono font-bold text-slate-900 mt-0.5">{revealedPwd || "••••••••••••"}</p>
            </div>
            <Button size="sm" variant="outline" onClick={handleRevealPassword} disabled={pwdBusy}>
              Reveal
            </Button>
          </div>
          <form onSubmit={handleResetPassword} className="space-y-3">
            <div>
              <Label>Set New Password (resets login &amp; revokes active sessions)</Label>
              <Input type="text" minLength={8} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="New password (min 8 chars)" required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPwdAgent(null)}>Close</Button>
              <Button type="submit" disabled={pwdBusy}>{pwdBusy ? "Saving..." : "Reset Password"}</Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
