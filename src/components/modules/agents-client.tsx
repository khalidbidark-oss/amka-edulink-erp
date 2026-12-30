"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  FileDown,
  FileSpreadsheet,
  HandCoins,
  IndianRupee,
  KeyRound,
  Lock,
  MessageCircle,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { AcademicCascadeSelector } from "@/components/shared/AcademicCascadeSelector";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import type { CommissionCalcType, UserRole } from "@prisma/client";
import { AgentFormModal } from "./agents/agent-form-modal";
import { Agent360Drawer } from "./agents/agent-360-drawer";
import { PayoutModal } from "./agents/payout-modal";
import {
  COMMISSION_STATUS_META,
  TRIGGER_LABELS,
  type AccountBookOption,
  type AgentEnquiryRow,
  type AgentKpis,
  type AgentPayoutRow,
  type AgentRow,
  type CollegeOption,
  type CommissionRuleRow,
  type CourseOption,
  type EnquiryStatus,
  type SessionOption,
  type StudentCommissionRow,
  type UnlockTrigger,
} from "./agents/types";

type TabKey = "agents" | "submissions" | "enquiries" | "rules" | "ledger" | "payouts";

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

const ENQUIRY_BADGE: Record<EnquiryStatus, "warning" | "info" | "success" | "danger"> = {
  PENDING: "warning",
  CONTACTED: "info",
  APPROVED: "success",
  REJECTED: "danger",
};

export function AgentsClient({
  role,
  isSuperAdmin,
  canManageAgents,
  canReadCommissions,
  canManageRules,
  canPayout,
  canViewEnquiries,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canManageAgents: boolean;
  canReadCommissions: boolean;
  canManageRules: boolean;
  canPayout: boolean;
  canViewEnquiries: boolean;
}) {
  const defaultTab: TabKey =
    role === "ADMISSION_STAFF" ? "enquiries" : "agents";

  const [tab, setTab] = React.useState<TabKey>(defaultTab);
  const [collegeFilter, setCollegeFilter] = React.useState("ALL");
  const [sessionFilter, setSessionFilter] = React.useState("ALL");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [ledgerStatusFilter, setLedgerStatusFilter] = React.useState("ALL");
  const [ledgerAgentFilter, setLedgerAgentFilter] = React.useState("");
  const [enquiryStatusFilter, setEnquiryStatusFilter] = React.useState<"" | EnquiryStatus>("");

  const [agents, setAgents] = React.useState<AgentRow[]>([]);
  const [kpis, setKpis] = React.useState<AgentKpis>({
    activeAgents: 0,
    pendingAgentRequests: 0,
    referredLeads: 0,
    referredAdmissions: 0,
    conversionPct: 0,
    lockedCommissions: 0,
    netPayableCommissions: 0,
    totalDisbursedPayouts: 0,
  });
  const [enquiries, setEnquiries] = React.useState<AgentEnquiryRow[]>([]);
  const [agentSubmissions, setAgentSubmissions] = React.useState<PendingAgentSubmissionRow[]>([]);
  const [rules, setRules] = React.useState<CommissionRuleRow[]>([]);
  const [ledger, setLedger] = React.useState<StudentCommissionRow[]>([]);
  const [payouts, setPayouts] = React.useState<AgentPayoutRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [courses, setCourses] = React.useState<CourseOption[]>([]);
  const [sessions, setSessions] = React.useState<SessionOption[]>([]);
  const [accountBooks, setAccountBooks] = React.useState<AccountBookOption[]>([]);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Modals & Drawers
  const [agentModalOpen, setAgentModalOpen] = React.useState(false);
  const [editingAgent, setEditingAgent] = React.useState<AgentRow | null>(null);
  const [prefillEnquiry, setPrefillEnquiry] = React.useState<{
    enquiryId: string;
    fullName: string;
    agencyName: string;
    email: string;
    phone: string;
    city: string;
    state: string;
    interestedCourseIds: string[];
    interestedCourseNames: string[];
  } | null>(null);
  const [welcomeCreds, setWelcomeCreds] = React.useState<{
    agentCode: string;
    agencyName: string;
    email?: string;
    password?: string;
    phone?: string;
    referralUrl?: string;
  } | null>(null);

  const [viewAgentId, setViewAgentId] = React.useState<string | null>(null);
  const [payoutModalOpen, setPayoutModalOpen] = React.useState(false);
  const [payoutAgentId, setPayoutAgentId] = React.useState<string | null>(null);

  // Password view/reset modal
  const [pwdAgent, setPwdAgent] = React.useState<AgentRow | null>(null);
  const [revealedPwd, setRevealedPwd] = React.useState<string | null>(null);
  const [newPwd, setNewPwd] = React.useState("");
  const [pwdBusy, setPwdBusy] = React.useState(false);

  // Rule modal
  const [ruleModalOpen, setRuleModalOpen] = React.useState(false);
  const [editingRule, setEditingRule] = React.useState<CommissionRuleRow | null>(null);
  const [ruleForm, setRuleForm] = React.useState({
    label: "",
    academicSessionId: "",
    collegeId: "",
    courseId: "",
    agentId: "",
    calcType: "FIXED" as CommissionCalcType,
    value: "5000",
    unlockTrigger: "ON_MIN_FEE_PAID" as UnlockTrigger,
    minFeeThresholdInr: "25000",
    isActive: true,
  });
  const [ruleSaving, setRuleSaving] = React.useState(false);

  // Adjust / Hold modal
  const [adjustItem, setAdjustItem] = React.useState<StudentCommissionRow | null>(null);
  const [adjustMode, setAdjustMode] = React.useState<"ADJUST_AMOUNT" | "HOLD" | "FORCE_UNLOCK">("FORCE_UNLOCK");
  const [adjustGross, setAdjustGross] = React.useState("");
  const [adjustTds, setAdjustTds] = React.useState("0");
  const [adjustRemarks, setAdjustRemarks] = React.useState("");
  const [adjustBusy, setAdjustBusy] = React.useState(false);

  // Reverse payout modal
  const [reverseTarget, setReverseTarget] = React.useState<AgentPayoutRow | null>(null);
  const [reverseReason, setReverseReason] = React.useState("");
  const [reverseBusy, setReverseBusy] = React.useState(false);

  // Reject enquiry modal
  const [rejectEnquiry, setRejectEnquiry] = React.useState<AgentEnquiryRow | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");

  const loadMeta = React.useCallback(async () => {
    try {
      const [colRes, crsRes, sesRes, accRes] = await Promise.all([
        fetch("/api/colleges?all=true", { cache: "no-store" }),
        fetch("/api/courses?all=true", { cache: "no-store" }),
        fetch("/api/sessions?all=true", { cache: "no-store" }),
        canPayout ? fetch("/api/accounts/books", { cache: "no-store" }) : Promise.resolve(null),
      ]);
      if (colRes.ok) {
        const j = await colRes.json();
        setColleges(j.data ?? []);
      }
      if (crsRes.ok) {
        const j = await crsRes.json();
        setCourses(
          (j.data ?? []).map((c: { id: string; code: string; name: string; collegeId?: string; college?: { id: string } }) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            collegeId: c.collegeId ?? c.college?.id ?? "",
          }))
        );
      }
      if (sesRes.ok) {
        const j = await sesRes.json();
        setSessions(j.data ?? []);
      }
      if (accRes && accRes.ok) {
        const j = await accRes.json();
        setAccountBooks(j.data ?? []);
      }
    } catch {
      // ignore meta errors silently
    }
  }, [canPayout]);

  const loadAll = React.useCallback(async (syncLedger = false) => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (collegeFilter !== "ALL") q.set("collegeId", collegeFilter);
      if (sessionFilter !== "ALL") q.set("sessionId", sessionFilter);

      const lq = new URLSearchParams(q);
      if (syncLedger) lq.set("sync", "true");
      if (ledgerStatusFilter !== "ALL") lq.set("status", ledgerStatusFilter);
      if (ledgerAgentFilter) lq.set("agentId", ledgerAgentFilter);

      const aq = new URLSearchParams(q);
      if (search.trim()) aq.set("search", search.trim());
      if (statusFilter !== "ALL") aq.set("status", statusFilter);

      const [aRes, sRes, eRes, rRes, lRes, pRes] = await Promise.all([
        fetch(`/api/agents?${aq.toString()}`, { cache: "no-store" }),
        fetch("/api/approvals?source=AGENT&status=PENDING", { cache: "no-store" }),
        canViewEnquiries ? fetch("/api/agent-enquiries", { cache: "no-store" }) : Promise.resolve(null),
        canReadCommissions ? fetch(`/api/commissions/rules?${q.toString()}`, { cache: "no-store" }) : Promise.resolve(null),
        canReadCommissions ? fetch(`/api/commissions/ledger?${lq.toString()}`, { cache: "no-store" }) : Promise.resolve(null),
        canReadCommissions ? fetch("/api/commissions/payouts", { cache: "no-store" }) : Promise.resolve(null),
      ]);

      if (!aRes.ok) {
        const j = await aRes.json().catch(() => ({}));
        throw new Error(j.error || "Failed to load agents");
      }
      const aJson = await aRes.json();
      setAgents(aJson.data ?? []);
      if (aJson.kpis) setKpis(aJson.kpis);

      if (sRes && sRes.ok) {
        const sj = await sRes.json();
        setAgentSubmissions(sj.students ?? []);
      }

      if (eRes && eRes.ok) {
        const j = await eRes.json();
        setEnquiries(j.data ?? []);
      }
      if (rRes && rRes.ok) {
        const j = await rRes.json();
        setRules(j.data ?? []);
      }
      if (lRes && lRes.ok) {
        const j = await lRes.json();
        setLedger(j.data ?? []);
      }
      if (pRes && pRes.ok) {
        const j = await pRes.json();
        setPayouts(j.data ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [collegeFilter, sessionFilter, search, statusFilter, ledgerStatusFilter, ledgerAgentFilter, canViewEnquiries, canReadCommissions]);

  React.useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  function copyReferral(url: string, code: string) {
    navigator.clipboard.writeText(url).then(() => {
      toast.success(`Referral link copied (${code})`);
    });
  }

  function openNewRule() {
    setEditingRule(null);
    setRuleForm({
      label: "",
      academicSessionId: "",
      collegeId: "",
      courseId: "",
      agentId: "",
      calcType: "FIXED",
      value: "5000",
      unlockTrigger: "ON_MIN_FEE_PAID",
      minFeeThresholdInr: "25000",
      isActive: true,
    });
    setRuleModalOpen(true);
  }

  function openEditRule(r: CommissionRuleRow) {
    setEditingRule(r);
    setRuleForm({
      label: r.label,
      academicSessionId: r.academicSessionId || "",
      collegeId: r.collegeId || "",
      courseId: r.courseId || "",
      agentId: r.agentId || "",
      calcType: r.calcType,
      value: String(r.value),
      unlockTrigger: r.unlockTrigger,
      minFeeThresholdInr: String(r.minFeeThresholdInr || 0),
      isActive: r.isActive,
    });
    setRuleModalOpen(true);
  }

  async function saveRule(e: React.FormEvent) {
    e.preventDefault();
    setRuleSaving(true);
    try {
      const payload = {
        label: ruleForm.label,
        academicSessionId: ruleForm.academicSessionId || null,
        collegeId: ruleForm.collegeId || null,
        courseId: ruleForm.courseId || null,
        agentId: ruleForm.agentId || null,
        calcType: ruleForm.calcType,
        value: Number(ruleForm.value),
        unlockTrigger: ruleForm.unlockTrigger,
        minFeeThresholdInr: ruleForm.unlockTrigger === "ON_MIN_FEE_PAID" ? Number(ruleForm.minFeeThresholdInr || 0) : 0,
        isActive: ruleForm.isActive,
      };
      const url = editingRule ? `/api/commissions/rules/${editingRule.id}` : "/api/commissions/rules";
      const res = await fetch(url, {
        method: editingRule ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save rule");
        return;
      }
      toast.success(editingRule ? "Rule updated" : "Commission rule created");
      setRuleModalOpen(false);
      loadAll();
    } finally {
      setRuleSaving(false);
    }
  }

  async function toggleRuleActive(r: CommissionRuleRow) {
    const res = await fetch(`/api/commissions/rules/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !r.isActive }),
    });
    if (res.ok) {
      toast.success(`Rule ${!r.isActive ? "activated" : "paused"}`);
      loadAll();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Failed to toggle rule");
    }
  }

  async function deleteRule(r: CommissionRuleRow) {
    if (!confirm(`Delete rule "${r.label}"?`)) return;
    const res = await fetch(`/api/commissions/rules/${r.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Rule deleted");
      loadAll();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Failed to delete rule");
    }
  }

  async function toggleSuspendAgent(a: AgentRow) {
    const nextStatus = a.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const res = await fetch(`/api/agents/${a.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(j.error || "Failed to update status");
      return;
    }
    toast.success(`${a.agencyName} marked ${nextStatus}`);
    loadAll();
  }

  async function deleteAgent(a: AgentRow) {
    if (!confirm(`Delete partner agent "${a.agencyName} (${a.agentCode})"? Agents with paid payouts cannot be deleted.`)) return;
    const res = await fetch(`/api/agents/${a.id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(j.error || "Could not delete agent");
      return;
    }
    toast.success(j.message || "Agent deleted");
    loadAll();
  }

  async function handleRevealPassword() {
    if (!pwdAgent) return;
    setPwdBusy(true);
    try {
      const res = await fetch(`/api/users/${pwdAgent.userId}/reveal-password`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) {
        toast.error(j.error || "Could not reveal password");
        return;
      }
      setRevealedPwd(j.password);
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
      const j = await res.json();
      if (!res.ok) {
        toast.error(j.error || "Could not reset password");
        return;
      }
      toast.success(j.message || "Password reset!");
      setRevealedPwd(newPwd);
      setNewPwd("");
    } finally {
      setPwdBusy(false);
    }
  }

  async function handleLedgerAction(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    setAdjustBusy(true);
    try {
      const body =
        adjustMode === "ADJUST_AMOUNT"
          ? {
              action: "ADJUST_AMOUNT",
              grossCommissionInr: Number(adjustGross),
              tdsDeductedInr: Number(adjustTds || 0),
              remarks: adjustRemarks,
            }
          : {
              action: adjustMode,
              remarks: adjustRemarks || undefined,
            };
      const res = await fetch(`/api/commissions/ledger/${adjustItem.id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!res.ok) {
        toast.error(j.error || "Action failed");
        return;
      }
      toast.success("Commission updated & logged");
      setAdjustItem(null);
      loadAll();
    } finally {
      setAdjustBusy(false);
    }
  }

  async function handleReversePayout(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget) return;
    setReverseBusy(true);
    try {
      const res = await fetch(`/api/commissions/payouts/${reverseTarget.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reverseReason }),
      });
      const j = await res.json();
      if (!res.ok) {
        toast.error(j.error || "Reversal failed");
        return;
      }
      toast.success(j.message || "Payout reversed");
      setReverseTarget(null);
      setReverseReason("");
      loadAll();
    } finally {
      setReverseBusy(false);
    }
  }

  async function handleRejectEnquiry(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectEnquiry) return;
    const res = await fetch(`/api/agent-enquiries/${rejectEnquiry.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "REJECTED", rejectionReason: rejectReason }),
    });
    if (res.ok) {
      toast.success("Request rejected");
      setRejectEnquiry(null);
      setRejectReason("");
      loadAll();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Failed to reject request");
    }
  }

  const ruleCourses = React.useMemo(
    () =>
      ruleForm.collegeId
        ? courses.filter((c) => c.collegeId === ruleForm.collegeId)
        : courses,
    [courses, ruleForm.collegeId]
  );

  const filteredEnquiries = enquiries.filter((e) =>
    enquiryStatusFilter ? e.status === enquiryStatusFilter : true
  );

  return (
    <div className="space-y-5">
      {/* Header & Global Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Agents
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage AMKA EduLink partner agents, central admissions pipeline &amp; college allocation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="h-9 w-44 text-xs">
            <option value="ALL">All Colleges</option>
            {colleges.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
          </Select>
          <Select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="h-9 w-36 text-xs">
            <option value="ALL">All Sessions</option>
            {sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
          {canManageRules && (
            <Button variant="outline" size="sm" onClick={openNewRule}>
              <Plus className="h-4 w-4" /> Add Rule
            </Button>
          )}
          {canPayout && (
            <Button variant="outline" size="sm" onClick={() => { setPayoutAgentId(null); setPayoutModalOpen(true); }}>
              <HandCoins className="h-4 w-4" /> Pay Commission
            </Button>
          )}
          {canManageAgents && (
            <Button size="sm" onClick={() => { setEditingAgent(null); setPrefillEnquiry(null); setAgentModalOpen(true); }}>
              <Plus className="h-4 w-4" /> Add Agent
            </Button>
          )}
        </div>
      </div>

      {/* 5 Live Bento KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatCard
          label="Active Partner Agents"
          value={String(kpis.activeAgents)}
          hint={kpis.pendingAgentRequests > 0 ? `${kpis.pendingAgentRequests} pending request(s)` : "Verified partner logins"}
          icon={<Users className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Agent Admissions"
          value={`${kpis.referredLeads} → ${kpis.referredAdmissions}`}
          hint={`Conversion: ${kpis.conversionPct}%`}
          icon={<UserPlus className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          label="Locked Commissions"
          value={formatINR(kpis.lockedCommissions)}
          hint="Waiting student fee threshold"
          icon={<Lock className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Net Payable"
          value={formatINR(kpis.netPayableCommissions)}
          hint="Unlocked & ready to pay"
          icon={<IndianRupee className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Disbursed Payouts"
          value={formatINR(kpis.totalDisbursedPayouts)}
          hint="Synced with /accounts"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={() => loadAll()} />}

      {/* 5 Clean Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "agents" ? "default" : "ghost"} size="sm" onClick={() => setTab("agents")}>
          1. Partner Agents ({agents.length})
        </Button>
        <Button variant={tab === "submissions" ? "default" : "ghost"} size="sm" onClick={() => setTab("submissions")}>
          Agent Submissions (Pending College)
          {agentSubmissions.length > 0 && (
            <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {agentSubmissions.length}
            </span>
          )}
        </Button>
        {canViewEnquiries && (
          <Button variant={tab === "enquiries" ? "default" : "ghost"} size="sm" onClick={() => setTab("enquiries")}>
            2. Public Agent Requests ({enquiries.length})
            {kpis.pendingAgentRequests > 0 && (
              <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {kpis.pendingAgentRequests}
              </span>
            )}
          </Button>
        )}
        {canReadCommissions && (
          <>
            <Button variant={tab === "rules" ? "default" : "ghost"} size="sm" onClick={() => setTab("rules")}>
              3. Commission Rules ({rules.length})
            </Button>
            <Button variant={tab === "ledger" ? "default" : "ghost"} size="sm" onClick={() => setTab("ledger")}>
              4. Commission Ledger ({ledger.length})
            </Button>
            <Button variant={tab === "payouts" ? "default" : "ghost"} size="sm" onClick={() => setTab("payouts")}>
              5. Payout History ({payouts.length})
            </Button>
          </>
        )}
      </div>

      <Card>
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : tab === "agents" ? (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, code, city, phone..."
                  className="h-8.5 pl-8 text-xs"
                />
              </div>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8.5 sm:w-36 text-xs">
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
            {agents.length === 0 ? (
              <EmptyState title="No partner agents found" description="Add a partner agent or clear filters." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Agent &amp; Agency</th>
                      <th className="px-4 py-3 font-medium">Scope</th>
                      <th className="px-4 py-3 font-medium text-right">Pipeline</th>
                      <th className="px-4 py-3 font-medium text-right">Student Fees</th>
                      <th className="px-4 py-3 font-medium text-right">Locked / Payable / Paid</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {agents.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 align-top">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-slate-900 text-sm">{a.agencyName}</p>
                            <Badge variant="warning">{a.agentCode}</Badge>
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
                          <p className="text-amber-700">L: {formatINR(a.stats.lockedCommission)}</p>
                          <p className="text-blue-700 font-semibold">P: {formatINR(a.stats.payableCommission)}</p>
                          <p className="text-emerald-700">✓ {formatINR(a.stats.paidCommission)}</p>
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
                            {canPayout && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px] border-blue-200 text-blue-700" title="Pay Commission" onClick={() => { setPayoutAgentId(a.id); setPayoutModalOpen(true); }}>
                                <HandCoins className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canManageAgents && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="Edit Agent" onClick={() => { setEditingAgent(a); setPrefillEnquiry(null); setAgentModalOpen(true); }}>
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
        ) : tab === "submissions" ? (
          agentSubmissions.length === 0 ? (
            <EmptyState
              title="No pending agent submissions"
              description="Students submitted by partner agents awaiting AMKA EduLink college assignment will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Ref ID</th>
                    <th className="px-4 py-3 font-medium">Student &amp; Phone</th>
                    <th className="px-4 py-3 font-medium">Submitted By Agent</th>
                    <th className="px-4 py-3 font-medium">Requested Department</th>
                    <th className="px-4 py-3 font-medium">Requested Course &amp; Year</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agentSubmissions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-blue-900">{s.referenceNo}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{s.fullName}</p>
                        <p className="text-slate-500">{s.phone}</p>
                      </td>
                      <td className="px-4 py-3">
                        {s.agent ? (
                          <Badge variant="warning">
                            {s.agent.agencyName} · {s.agent.agentCode}
                          </Badge>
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
          )
        ) : tab === "enquiries" ? (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <p className="text-xs font-semibold text-slate-600">
                Public partner applications awaiting approval
              </p>
              <Select value={enquiryStatusFilter} onChange={(e) => setEnquiryStatusFilter(e.target.value as "" | EnquiryStatus)} className="sm:w-44 h-8.5 text-xs">
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="CONTACTED">Contacted</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>
            {filteredEnquiries.length === 0 ? (
              <EmptyState title="No agent requests" description="Public website agent applications appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Applicant / Agency</th>
                      <th className="px-4 py-3 font-medium">Contact</th>
                      <th className="px-4 py-3 font-medium">Courses</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEnquiries.map((enq) => (
                      <tr key={enq.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-mono text-[10px] font-bold text-blue-700">{enq.referenceNo}</p>
                          <p className="font-bold text-slate-900">{enq.fullName}</p>
                          <p className="text-slate-600">{enq.agencyName}</p>
                        </td>
                        <td className="px-4 py-3 space-y-0.5">
                          <p>{enq.phone}</p>
                          <p className="text-slate-500">{enq.email}</p>
                          <p className="text-slate-400">{enq.cityState}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {enq.courseNames.map((n) => <Badge key={n} variant="info">{n}</Badge>)}
                          </div>
                        </td>
                        <td className="px-4 py-3"><Badge variant={ENQUIRY_BADGE[enq.status]}>{enq.status}</Badge></td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(enq.createdAt)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canManageAgents && enq.status !== "APPROVED" ? (
                            <div className="inline-flex gap-1.5">
                              <Button
                                size="sm"
                                className="h-7 text-[11px]"
                                onClick={() => {
                                  const parts = enq.cityState.split(",").map((s) => s.trim());
                                  setEditingAgent(null);
                                  setPrefillEnquiry({
                                    enquiryId: enq.id,
                                    fullName: enq.fullName,
                                    agencyName: enq.agencyName,
                                    email: enq.email,
                                    phone: enq.phone,
                                    city: parts[0] || "",
                                    state: parts.slice(1).join(", ") || "",
                                    interestedCourseIds: enq.courseIds,
                                    interestedCourseNames: enq.courseNames,
                                  });
                                  setAgentModalOpen(true);
                                }}
                              >
                                <UserPlus className="h-3.5 w-3.5" /> Approve &amp; Create Login
                              </Button>
                              {enq.status !== "REJECTED" && (
                                <Button size="sm" variant="outline" className="h-7 text-[11px] text-red-600 border-red-200" onClick={() => { setRejectEnquiry(enq); setRejectReason(""); }}>
                                  Reject
                                </Button>
                              )}
                            </div>
                          ) : (
                            <span className="text-emerald-700 font-semibold">{enq.status === "APPROVED" ? "Approved ✓" : "—"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === "rules" ? (
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <p className="text-xs font-semibold text-slate-600">
                Specific Agent + Course + Session rules automatically beat generic College/Global rules.
              </p>
              {canManageRules && (
                <Button size="sm" onClick={openNewRule}><Plus className="h-3.5 w-3.5" /> Add Rule</Button>
              )}
            </div>
            {rules.length === 0 ? (
              <EmptyState title="No commission rules" description="Add rules to auto-calculate student referral commissions." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Rule Label</th>
                      <th className="px-4 py-3 font-medium">Session / College / Course</th>
                      <th className="px-4 py-3 font-medium">Agent</th>
                      <th className="px-4 py-3 font-medium">Unlock Trigger</th>
                      <th className="px-4 py-3 font-medium text-right">Value</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rules.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {r.label}
                          <p className="text-[10px] font-normal text-slate-400">Priority #{r.priorityOrder}</p>
                        </td>
                        <td className="px-4 py-3 space-y-0.5">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="default">{r.academicSession?.label || "All Sessions"}</Badge>
                            <Badge variant="info">{r.college ? r.college.code : "All Colleges"}</Badge>
                          </div>
                          <p className="text-slate-700">{r.course ? r.course.name : "All Courses"}</p>
                        </td>
                        <td className="px-4 py-3">{r.agent ? `${r.agent.agencyName} (${r.agent.agentCode})` : "All Agents"}</td>
                        <td className="px-4 py-3">
                          <Badge variant={r.unlockTrigger === "ON_ADMISSION_CONFIRMED" ? "success" : "warning"}>
                            {TRIGGER_LABELS[r.unlockTrigger] ?? r.unlockTrigger}
                          </Badge>
                          {r.unlockTrigger === "ON_MIN_FEE_PAID" && (
                            <p className="text-[10px] text-slate-500 mt-0.5">Min Paid ≥ {formatINR(r.minFeeThresholdInr)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                          {r.calcType === "FIXED" ? formatINR(r.value) : `${r.value}% of Tuition`}
                        </td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => canManageRules && toggleRuleActive(r)} className="cursor-pointer">
                            <Badge variant={r.isActive ? "success" : "danger"}>{r.isActive ? "ACTIVE" : "OFF"}</Badge>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canManageRules && (
                            <div className="inline-flex gap-1">
                              <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => openEditRule(r)}>
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              {isSuperAdmin && (
                                <Button size="sm" variant="outline" className="h-7 px-2 text-red-600 border-red-200" onClick={() => deleteRule(r)}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === "ledger" ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <div className="flex flex-wrap gap-2">
                <Select value={ledgerAgentFilter} onChange={(e) => setLedgerAgentFilter(e.target.value)} className="h-8.5 w-48 text-xs">
                  <option value="">All Agents</option>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.agentCode} — {a.agencyName}</option>)}
                </Select>
                <Select value={ledgerStatusFilter} onChange={(e) => setLedgerStatusFilter(e.target.value)} className="h-8.5 w-44 text-xs">
                  <option value="ALL">All Statuses</option>
                  <option value="LOCKED_WAITING_FEE">Locked (Waiting Fee)</option>
                  <option value="PAYABLE">Payable</option>
                  <option value="PARTIALLY_PAID">Partially Paid</option>
                  <option value="PAID">Paid</option>
                  <option value="ON_HOLD_CANCELLED">On Hold</option>
                </Select>
              </div>
              <Button size="sm" variant="outline" onClick={() => loadAll(true)}>
                <RefreshCw className="h-3.5 w-3.5" /> Sync &amp; Re-check Unlocks
              </Button>
            </div>
            {ledger.length === 0 ? (
              <EmptyState title="No student commissions yet" description="Commissions auto-create when referred admissions are confirmed." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Agent</th>
                      <th className="px-4 py-3 font-medium">Student / Course</th>
                      <th className="px-4 py-3 font-medium text-right">Fee Paid / Total</th>
                      <th className="px-4 py-3 font-medium">Rule &amp; Trigger</th>
                      <th className="px-4 py-3 font-medium text-right">Net / Paid / Bal</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{row.agent.agencyName}</p>
                          <p className="text-[10px] text-slate-500">{row.agent.agentCode}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{row.student.fullName}</p>
                          <p className="text-[10px] text-slate-500">{row.student.enrollmentNo} · {row.college.code} · {row.course.name}</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          <p className="font-semibold text-emerald-700">{formatINR(row.student.feePaid)}</p>
                          <p className="text-[10px] text-slate-500">of {formatINR(row.student.feeBilled)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800">{row.rule?.label || "—"}</p>
                          <p className="text-[10px] text-slate-500">
                            {TRIGGER_LABELS[row.unlockTrigger] ?? row.unlockTrigger}
                            {row.unlockTrigger === "ON_MIN_FEE_PAID" ? ` (≥ ${formatINR(row.minFeeThresholdInr)})` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          <p className="font-bold text-slate-900">{formatINR(row.netPayableInr)}</p>
                          <p className="text-[10px] text-emerald-700">Paid: {formatINR(row.paidAmountInr)}</p>
                          <p className="text-[10px] text-blue-700">Bal: {formatINR(row.balancePayableInr)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={COMMISSION_STATUS_META[row.status]?.variant ?? "default"}>
                            {COMMISSION_STATUS_META[row.status]?.label ?? row.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex gap-1">
                            {canPayout && (row.status === "PAYABLE" || row.status === "PARTIALLY_PAID") && (
                              <Button size="sm" className="h-7 px-2 text-[11px]" onClick={() => { setPayoutAgentId(row.agentId); setPayoutModalOpen(true); }}>
                                Pay
                              </Button>
                            )}
                            {isSuperAdmin && row.status === "LOCKED_WAITING_FEE" && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="Force Unlock" onClick={() => { setAdjustItem(row); setAdjustMode("FORCE_UNLOCK"); setAdjustRemarks(""); }}>
                                <Unlock className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {isSuperAdmin && row.status !== "PAID" && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" title="Adjust / Hold" onClick={() => { setAdjustItem(row); setAdjustMode("ADJUST_AMOUNT"); setAdjustGross(String(row.grossCommissionInr)); setAdjustTds(String(row.tdsDeductedInr)); setAdjustRemarks(""); }}>
                                <ShieldAlert className="h-3.5 w-3.5" />
                              </Button>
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
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <p className="text-xs font-semibold text-slate-600">
                Disbursed commission vouchers synced with /accounts
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/exports/agent-payouts?mode=register"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> Export Register (.xlsx)
                </a>
                <a
                  href="/api/exports/agent-payouts?mode=bank-bulk"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Bulk Bank NEFT/IMPS (.xlsx)
                </a>
              </div>
            </div>
            {payouts.length === 0 ? (
              <EmptyState title="No payouts disbursed yet" description="Use Pay Commission to record vouchers and sync with Accounts." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Voucher / Date</th>
                      <th className="px-4 py-3 font-medium">Agent</th>
                      <th className="px-4 py-3 font-medium">Account / Mode / UTR</th>
                      <th className="px-4 py-3 font-medium text-right">Gross / TDS / Net</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payouts.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-mono font-bold text-slate-900">{p.payoutVoucherNo}</p>
                          <p className="text-[10px] text-slate-500">{formatDate(p.payoutDate)} · {p.paidBy}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{p.agent.agencyName}</p>
                          <p className="text-[10px] text-slate-500">{p.agent.agentCode}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800">{p.sourceAccount.name} ({p.paymentMode.replace(/_/g, " ")})</p>
                          <p className="font-mono text-[10px] text-slate-500">{p.referenceUtr || "No UTR"}</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <p className="text-slate-500">G: {formatINR(p.grossAmount)} · TDS: {formatINR(p.tdsAmount)}</p>
                          <p className="font-bold text-emerald-700">Net: {formatINR(p.netPaidAmount)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={p.status === "REVERSED" ? "danger" : "success"}>{p.status}</Badge>
                          {p.reversalReason && <p className="text-[10px] text-red-600 mt-0.5">{p.reversalReason}</p>}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex gap-1.5">
                            <a
                              href={`/api/pdf/agent-payouts/${p.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                            >
                              <FileDown className="h-3.5 w-3.5" /> PDF
                            </a>
                            {isSuperAdmin && p.status === "POSTED" && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px] text-red-600 border-red-200" onClick={() => { setReverseTarget(p); setReverseReason(""); }}>
                                <RotateCcw className="h-3.5 w-3.5" /> Void
                              </Button>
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
        )}
      </Card>

      {/* Modals & Drawers */}
      <AgentFormModal
        open={agentModalOpen}
        onClose={() => setAgentModalOpen(false)}
        editingAgent={editingAgent}
        colleges={colleges}
        prefillEnquiry={prefillEnquiry}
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
              <p><strong>Email:</strong> {welcomeCreds.email}</p>
              {welcomeCreds.password && <p><strong>Password:</strong> <span className="font-mono">{welcomeCreds.password}</span></p>}
              {welcomeCreds.referralUrl && <p className="break-all"><strong>Referral Link:</strong> <span className="font-mono">{welcomeCreds.referralUrl}</span></p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {welcomeCreds.referralUrl && (
                <Button variant="outline" size="sm" onClick={() => copyReferral(welcomeCreds.referralUrl!, welcomeCreds.agentCode)}>
                  <Copy className="h-3.5 w-3.5" /> Copy Referral Link
                </Button>
              )}
              <a
                href={`https://wa.me/${(welcomeCreds.phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(`Welcome to AMKA EduLink Partner Portal!\nAgency: ${welcomeCreds.agencyName} (${welcomeCreds.agentCode})\nLogin: https://amka-edulink-erp.vercel.app/login\nEmail: ${welcomeCreds.email}\nPassword: ${welcomeCreds.password || ""}\nYour Referral Link: ${welcomeCreds.referralUrl || ""}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Share on WhatsApp
              </a>
            </div>
          </div>
        )}
      </Modal>

      <Agent360Drawer agentId={viewAgentId} onClose={() => setViewAgentId(null)} />

      <PayoutModal
        open={payoutModalOpen}
        onClose={() => setPayoutModalOpen(false)}
        onPaid={() => { loadAll(); loadMeta(); }}
        agents={agents}
        initialAgentId={payoutAgentId}
        commissions={ledger}
        accountBooks={accountBooks}
      />

      {/* Smart Commission Rule Modal */}
      <Modal open={ruleModalOpen} onClose={() => setRuleModalOpen(false)} title={editingRule ? "Edit Commission Rule" : "Add Smart Commission Rule"} size="lg">
        <form onSubmit={saveRule} className="space-y-4">
          <AcademicCascadeSelector
            showCollege
            showSession
            showCourse
            allowAllOption
            value={{
              collegeId: ruleForm.collegeId,
              sessionId: ruleForm.academicSessionId,
              courseId: ruleForm.courseId,
            }}
            onChange={(next) =>
              setRuleForm({
                ...ruleForm,
                collegeId: next.collegeId === "ALL" ? "" : next.collegeId,
                academicSessionId: next.sessionId === "ALL" ? "" : next.sessionId,
                courseId: next.courseId === "ALL" ? "" : next.courseId,
              })
            }
            gridClassName="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
          />
          <div>
            <Label>Rule Label *</Label>
            <Input
              value={ruleForm.label}
              onChange={(e) => setRuleForm({ ...ruleForm, label: e.target.value })}
              placeholder="e.g. B.Sc. Nursing Standard Referral Bonus"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Academic Session</Label>
              <Select value={ruleForm.academicSessionId} onChange={(e) => setRuleForm({ ...ruleForm, academicSessionId: e.target.value })}>
                <option value="">All Sessions</option>
                {sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>
            </div>
            <div>
              <Label>College</Label>
              <Select value={ruleForm.collegeId} onChange={(e) => setRuleForm({ ...ruleForm, collegeId: e.target.value, courseId: "" })}>
                <option value="">All Colleges</option>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </Select>
            </div>
            <div>
              <Label>Course (Auto-filtered)</Label>
              <Select value={ruleForm.courseId} onChange={(e) => setRuleForm({ ...ruleForm, courseId: e.target.value })}>
                <option value="">All Courses</option>
                {ruleCourses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Specific Agent</Label>
              <Select value={ruleForm.agentId} onChange={(e) => setRuleForm({ ...ruleForm, agentId: e.target.value })}>
                <option value="">All Agents</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.agencyName} ({a.agentCode})</option>)}
              </Select>
            </div>
            <div>
              <Label>Commission Type *</Label>
              <Select value={ruleForm.calcType} onChange={(e) => setRuleForm({ ...ruleForm, calcType: e.target.value as CommissionCalcType })}>
                <option value="FIXED">Fixed INR (₹)</option>
                <option value="PERCENTAGE">% of 1st Year Tuition Fee</option>
              </Select>
            </div>
            <div>
              <Label>Value *</Label>
              <Input type="number" step="0.01" min={0.1} value={ruleForm.value} onChange={(e) => setRuleForm({ ...ruleForm, value: e.target.value })} required />
            </div>
            <div>
              <Label>Unlock Trigger *</Label>
              <Select value={ruleForm.unlockTrigger} onChange={(e) => setRuleForm({ ...ruleForm, unlockTrigger: e.target.value as UnlockTrigger })}>
                <option value="ON_ADMISSION_CONFIRMED">On Admission Confirmed</option>
                <option value="ON_MIN_FEE_PAID">After Student Pays Min Fee (₹)</option>
                <option value="ON_FULL_YEAR1_FEE_PAID">After Full 1st Year Fee Paid</option>
              </Select>
            </div>
            {ruleForm.unlockTrigger === "ON_MIN_FEE_PAID" && (
              <div>
                <Label>Min Fee Paid Threshold (₹) *</Label>
                <Input type="number" min={0} step="100" value={ruleForm.minFeeThresholdInr} onChange={(e) => setRuleForm({ ...ruleForm, minFeeThresholdInr: e.target.value })} required />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRuleModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={ruleSaving}>{ruleSaving ? "Saving..." : editingRule ? "Update Rule" : "Save Rule"}</Button>
          </div>
        </form>
      </Modal>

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

      {/* SUPER_ADMIN Commission Force Unlock / Adjust / Hold Modal */}
      <Modal open={Boolean(adjustItem)} onClose={() => setAdjustItem(null)} title={`Manage Commission — ${adjustItem?.student.fullName}`}>
        <form onSubmit={handleLedgerAction} className="space-y-4 text-xs">
          <div>
            <Label>Action</Label>
            <Select value={adjustMode} onChange={(e) => setAdjustMode(e.target.value as "ADJUST_AMOUNT" | "HOLD" | "FORCE_UNLOCK")}>
              <option value="FORCE_UNLOCK">Force Unlock (Make Payable)</option>
              <option value="ADJUST_AMOUNT">Adjust Gross / TDS Amount</option>
              <option value="HOLD">Place On Hold / Cancel</option>
            </Select>
          </div>
          {adjustMode === "ADJUST_AMOUNT" && (
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Gross Commission (₹)</Label><Input type="number" step="0.01" min={0} value={adjustGross} onChange={(e) => setAdjustGross(e.target.value)} required /></div>
              <div><Label>TDS Deducted (₹)</Label><Input type="number" step="0.01" min={0} value={adjustTds} onChange={(e) => setAdjustTds(e.target.value)} /></div>
            </div>
          )}
          <div>
            <Label>Audit Remarks {adjustMode !== "FORCE_UNLOCK" ? "*" : ""}</Label>
            <Input value={adjustRemarks} onChange={(e) => setAdjustRemarks(e.target.value)} placeholder="Reason logged in Audit Logs..." required={adjustMode !== "FORCE_UNLOCK"} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjustItem(null)}>Cancel</Button>
            <Button type="submit" disabled={adjustBusy}>{adjustBusy ? "Updating..." : "Apply Action"}</Button>
          </div>
        </form>
      </Modal>

      {/* SUPER_ADMIN Reverse Payout Modal */}
      <Modal open={Boolean(reverseTarget)} onClose={() => setReverseTarget(null)} title={`Reverse / Void Payout — ${reverseTarget?.payoutVoucherNo}`}>
        <form onSubmit={handleReversePayout} className="space-y-4 text-xs">
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
            This will atomically reverse the <strong>{reverseTarget ? formatINR(reverseTarget.netPaidAmount) : ""}</strong> entry from <strong>/accounts</strong>, restore the Cash/Bank balance, and reopen the linked student commissions as PAYABLE.
          </p>
          <div>
            <Label>Reversal Reason *</Label>
            <Input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g. Wrong UTR / cheque bounced" required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>Cancel</Button>
            <Button type="submit" className="bg-red-600 hover:bg-red-700" disabled={reverseBusy}>{reverseBusy ? "Reversing..." : "Confirm Reversal"}</Button>
          </div>
        </form>
      </Modal>

      {/* Reject Enquiry Modal */}
      <Modal open={Boolean(rejectEnquiry)} onClose={() => setRejectEnquiry(null)} title={`Reject Request — ${rejectEnquiry?.referenceNo}`}>
        <form onSubmit={handleRejectEnquiry} className="space-y-4 text-xs">
          <div>
            <Label>Rejection Reason *</Label>
            <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason for rejecting this partner application" required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectEnquiry(null)}>Cancel</Button>
            <Button type="submit" className="bg-red-600 hover:bg-red-700">Reject Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
