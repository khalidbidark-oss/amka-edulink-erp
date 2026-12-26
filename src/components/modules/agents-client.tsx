"use client";

import * as React from "react";
import {
  Plus,
  IndianRupee,
  CheckCircle2,
  UserPlus,
  Phone,
  Mail,
  MapPin,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import type { CommissionCalcType, UserRole } from "@prisma/client";

type EnquiryStatus = "PENDING" | "CONTACTED" | "APPROVED" | "REJECTED";

interface AgentRow {
  id: string;
  agentCode: string;
  agencyName: string;
  interestedCourseNames?: string[];
  user: { fullName: string; email: string; phone: string | null };
  colleges: Array<{ id: string; code: string; name: string }>;
  stats: {
    leads: number;
    applications: number;
    students: number;
    payableCommission: number;
    paidCommission: number;
  };
}

interface AgentEnquiryRow {
  id: string;
  referenceNo: string;
  fullName: string;
  agencyName: string;
  phone: string;
  email: string;
  cityState: string;
  courseIds: string[];
  courseNames: string[];
  experienceIntake: string | null;
  notes: string | null;
  status: EnquiryStatus;
  approvedAgentId: string | null;
  createdAt: string;
}

interface LedgerRow {
  id: string;
  entryType: string;
  amount: string;
  status: string;
  referenceNo: string | null;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
  college: { code: string };
  agent: { agentCode: string; agencyName: string };
  application: { applicationNo: string; applicantName: string; course: { code: string } } | null;
}

interface RuleRow {
  id: string;
  label: string;
  calcType: CommissionCalcType;
  value: string;
  college: { code: string };
  agent: { agentCode: string } | null;
  course: { code: string } | null;
}

const ENQUIRY_STATUS_BADGE: Record<EnquiryStatus, "warning" | "info" | "success" | "danger"> = {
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
  const defaultTab: "agents" | "enquiries" | "ledger" | "rules" =
    role === "AGENT"
      ? "ledger"
      : role === "ADMISSION_STAFF"
        ? "enquiries"
        : "agents";

  const [tab, setTab] = React.useState<"agents" | "enquiries" | "ledger" | "rules">(defaultTab);
  const [agents, setAgents] = React.useState<AgentRow[]>([]);
  const [enquiries, setEnquiries] = React.useState<AgentEnquiryRow[]>([]);
  const [pendingEnquiries, setPendingEnquiries] = React.useState(0);
  const [enquiryStatusFilter, setEnquiryStatusFilter] = React.useState<"" | EnquiryStatus>("");
  const [ledger, setLedger] = React.useState<LedgerRow[]>([]);
  const [rules, setRules] = React.useState<RuleRow[]>([]);
  const [summary, setSummary] = React.useState({ payable: 0, paid: 0 });
  const [colleges, setColleges] = React.useState<Array<{ id: string; name: string; code: string }>>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; name: string; collegeId: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [agentModal, setAgentModal] = React.useState(false);
  const [ruleModal, setRuleModal] = React.useState(false);
  const [payItem, setPayItem] = React.useState<LedgerRow | null>(null);
  const [payRef, setPayRef] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const [agentForm, setAgentForm] = React.useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    agencyName: "",
    city: "",
    state: "",
    enquiryId: "",
    interestedCourseIds: [] as string[],
    interestedCourseNames: [] as string[],
  });
  const [agentFormKey, setAgentFormKey] = React.useState(0);
  const [ruleForm, setRuleForm] = React.useState({
    collegeId: "",
    agentId: "",
    courseId: "",
    label: "",
    calcType: "FIXED" as CommissionCalcType,
    value: "5000",
  });

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, eRes, lRes, rRes] = await Promise.all([
        role === "AGENT" ? Promise.resolve(null) : fetch("/api/agents"),
        canViewEnquiries ? fetch("/api/agent-enquiries") : Promise.resolve(null),
        canReadCommissions ? fetch("/api/commissions/ledger") : Promise.resolve(null),
        canReadCommissions ? fetch("/api/commissions/rules") : Promise.resolve(null),
      ]);

      if (aRes) {
        const aJson = await aRes.json();
        if (!aRes.ok) throw new Error(aJson.error || "Failed to load agents");
        setAgents(aJson.data ?? []);
      }

      if (eRes) {
        const eJson = await eRes.json();
        if (!eRes.ok) throw new Error(eJson.error || "Failed to load agent registration requests");
        setEnquiries(eJson.data ?? []);
        setPendingEnquiries(eJson.summary?.pending ?? 0);
      }

      if (lRes) {
        const lJson = await lRes.json();
        if (!lRes.ok) throw new Error(lJson.error || "Failed to load ledger");
        setLedger(lJson.data ?? []);
        setSummary(lJson.summary ?? { payable: 0, paid: 0 });
      }

      if (rRes) {
        const rJson = await rRes.json();
        if (rRes.ok) setRules(rJson.data ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [role, canViewEnquiries, canReadCommissions]);

  React.useEffect(() => {
    loadAll();
    if (isSuperAdmin) {
      fetch("/api/colleges?all=true")
        .then((r) => r.json())
        .then((j) => setColleges(j.data ?? []))
        .catch(() => undefined);
    }
    if (canManageRules) {
      fetch("/api/courses?all=true")
        .then((r) => r.json())
        .then((j) =>
          setCourses(
            (j.data ?? []).map(
              (c: {
                id: string;
                code: string;
                name: string;
                collegeId?: string;
                college?: { id: string };
              }) => ({
                id: c.id,
                code: c.code,
                name: c.name,
                collegeId: c.collegeId ?? c.college?.id ?? "",
              })
            )
          )
        )
        .catch(() => undefined);
    }
  }, [loadAll, isSuperAdmin, canManageRules]);

  function openNewAgentModal() {
    setAgentForm({
      fullName: "",
      email: "",
      phone: "",
      password: "",
      agencyName: "",
      city: "",
      state: "",
      enquiryId: "",
      interestedCourseIds: [],
      interestedCourseNames: [],
    });
    setAgentFormKey((k) => k + 1);
    setAgentModal(true);
  }

  function openApproveFromEnquiry(enq: AgentEnquiryRow) {
    const parts = enq.cityState.split(",").map((s) => s.trim());
    const city = parts[0] || "";
    const state = parts.slice(1).join(", ") || "";
    setAgentForm({
      fullName: enq.fullName,
      email: enq.email,
      phone: enq.phone,
      password: "",
      agencyName: enq.agencyName,
      city,
      state,
      enquiryId: enq.id,
      interestedCourseIds: enq.courseIds ?? [],
      interestedCourseNames: enq.courseNames ?? [],
    });
    setAgentFormKey((k) => k + 1);
    setAgentModal(true);
  }

  async function updateEnquiryStatus(id: string, status: EnquiryStatus) {
    try {
      const res = await fetch(`/api/agent-enquiries/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not update status");
        return;
      }
      toast.success(`Request marked ${status}`);
      loadAll();
    } catch {
      toast.error("Network error");
    }
  }

  async function createAgent(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: agentForm.fullName,
          email: agentForm.email,
          phone: agentForm.phone,
          password: agentForm.password,
          agencyName: agentForm.agencyName,
          city: agentForm.city,
          state: agentForm.state,
          enquiryId: agentForm.enquiryId || undefined,
          interestedCourseIds: agentForm.interestedCourseIds,
          interestedCourseNames: agentForm.interestedCourseNames,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create agent");
        setSubmitting(false);
        return;
      }
      toast.success(
        agentForm.enquiryId
          ? `Approved & created Agent ${json.data.agentCode} (${json.data.agencyName})`
          : `Agent ${json.data.agentCode} created (${json.data.agencyName})`
      );
      setAgentModal(false);
      setAgentForm({
        fullName: "",
        email: "",
        phone: "",
        password: "",
        agencyName: "",
        city: "",
        state: "",
        enquiryId: "",
        interestedCourseIds: [],
        interestedCourseNames: [],
      });
      loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function createRule(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/commissions/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...ruleForm,
          collegeId: ruleForm.collegeId || undefined,
          agentId: ruleForm.agentId || null,
          courseId: ruleForm.courseId || null,
          value: Number(ruleForm.value),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create rule");
        setSubmitting(false);
        return;
      }
      toast.success("Commission rule saved");
      setRuleModal(false);
      loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function markPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!payItem) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/commissions/ledger/${payItem.id}/pay`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referenceNo: payRef }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Payout failed");
        setSubmitting(false);
        return;
      }
      toast.success("Commission marked PAID");
      setPayItem(null);
      setPayRef("");
      loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  const filteredEnquiries = enquiries.filter((e) =>
    enquiryStatusFilter ? e.status === enquiryStatusFilter : true
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Agents &amp; Commission Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "AGENT"
              ? "Your private payable and paid commission ledger."
              : role === "ADMISSION_STAFF"
                ? "Review public Agent Registration requests and track partner agents."
                : "Manage partner agents, public agent registration requests, referral rules, and payouts."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageRules && (
            <Button
              variant="outline"
              onClick={() => {
                setRuleForm({
                  collegeId: colleges[0]?.id ?? "",
                  agentId: "",
                  courseId: "",
                  label: "",
                  calcType: "FIXED",
                  value: "5000",
                });
                setRuleModal(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Rule
            </Button>
          )}
          {canManageAgents && (
            <Button onClick={openNewAgentModal}>
              <Plus className="h-4 w-4" /> Add Agent
            </Button>
          )}
        </div>
      </div>

      {canReadCommissions && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <StatCard
            label="Payable Commissions"
            value={formatINR(summary.payable)}
            hint="Accrued from confirmed admissions"
            icon={<IndianRupee className="h-5 w-5" />}
            accent="amber"
          />
          <StatCard
            label="Paid Commissions"
            value={formatINR(summary.paid)}
            hint="Disbursed payouts with references"
            icon={<CheckCircle2 className="h-5 w-5" />}
            accent="emerald"
          />
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={loadAll} />}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        {role !== "AGENT" && (
          <Button
            variant={tab === "agents" ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab("agents")}
          >
            Agents ({agents.length})
          </Button>
        )}
        {canViewEnquiries && (
          <Button
            variant={tab === "enquiries" ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab("enquiries")}
          >
            Agent Registration Requests ({enquiries.length})
            {pendingEnquiries > 0 && (
              <span className="ml-1.5 inline-flex items-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingEnquiries}
              </span>
            )}
          </Button>
        )}
        {canReadCommissions && (
          <>
            <Button
              variant={tab === "ledger" ? "default" : "ghost"}
              size="sm"
              onClick={() => setTab("ledger")}
            >
              Commission Ledger ({ledger.length})
            </Button>
            <Button
              variant={tab === "rules" ? "default" : "ghost"}
              size="sm"
              onClick={() => setTab("rules")}
            >
              Rules ({rules.length})
            </Button>
          </>
        )}
      </div>

      <Card>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : tab === "enquiries" ? (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <p className="text-xs font-semibold text-slate-600">
                Public partner applications submitted from the main website
              </p>
              <Select
                value={enquiryStatusFilter}
                onChange={(e) => setEnquiryStatusFilter(e.target.value as "" | EnquiryStatus)}
                className="sm:w-44 h-8.5 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="CONTACTED">Contacted</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>

            {filteredEnquiries.length === 0 ? (
              <EmptyState
                title="No agent registration requests"
                description="Applications submitted via the website's Become an Agent form will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3 font-medium">Applicant / Agency</th>
                      <th className="px-5 py-3 font-medium">Contact &amp; Location</th>
                      <th className="px-5 py-3 font-medium">Selected Courses</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium">Date</th>
                      <th className="px-5 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEnquiries.map((enq) => (
                      <tr key={enq.id} className="hover:bg-slate-50/60 align-top">
                        <td className="px-5 py-3.5 text-xs">
                          <p className="font-mono text-[10px] font-semibold text-blue-700">
                            {enq.referenceNo}
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-slate-900">
                            {enq.fullName}
                          </p>
                          <p className="text-slate-600">{enq.agencyName}</p>
                          {enq.experienceIntake && (
                            <p className="mt-1 text-[11px] text-slate-500">
                              Intake: {enq.experienceIntake}
                            </p>
                          )}
                          {enq.notes && (
                            <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-2 max-w-[220px]">
                              {enq.notes}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs space-y-1">
                          <p className="flex items-center gap-1.5 text-slate-800">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <a
                              href={`https://wa.me/91${enq.phone.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium hover:text-emerald-700 hover:underline"
                            >
                              {enq.phone}
                            </a>
                          </p>
                          <p className="flex items-center gap-1.5 text-slate-600">
                            <Mail className="h-3 w-3 text-slate-400" />
                            <span className="truncate max-w-[180px]">{enq.email}</span>
                          </p>
                          <p className="flex items-center gap-1.5 text-slate-500">
                            <MapPin className="h-3 w-3 text-slate-400" />
                            <span>{enq.cityState}</span>
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap gap-1 max-w-[260px]">
                            {enq.courseNames.length > 0 ? (
                              enq.courseNames.map((name) => (
                                <Badge key={name} variant="info">
                                  {name}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 space-y-1.5">
                          <Badge variant={ENQUIRY_STATUS_BADGE[enq.status]}>
                            {enq.status}
                          </Badge>
                          {enq.status !== "APPROVED" && (
                            <select
                              value={enq.status}
                              onChange={(e) =>
                                updateEnquiryStatus(enq.id, e.target.value as EnquiryStatus)
                              }
                              className="block rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700"
                              aria-label="Update status"
                            >
                              <option value="PENDING">Pending</option>
                              <option value="CONTACTED">Contacted</option>
                              <option value="REJECTED">Rejected</option>
                            </select>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                          {formatDate(enq.createdAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {canManageAgents && enq.status !== "APPROVED" ? (
                            <Button
                              size="sm"
                              onClick={() => openApproveFromEnquiry(enq)}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Approve &amp; Create Login
                            </Button>
                          ) : enq.status === "APPROVED" ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">View Only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === "agents" ? (
          agents.length === 0 ? (
            <EmptyState
              title="No agents yet"
              description="Add an education agent to start tracking referrals."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 font-medium">Agent</th>
                    <th className="px-5 py-3 font-medium">Code / Access / Courses</th>
                    <th className="px-5 py-3 font-medium text-right">Leads / Apps / Enrolled</th>
                    <th className="px-5 py-3 font-medium text-right">Payable</th>
                    <th className="px-5 py-3 font-medium text-right">Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agents.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{a.agencyName}</p>
                        <p className="text-xs text-slate-500">
                          {a.user.fullName} · {a.user.email}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="warning">{a.agentCode}</Badge>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {a.colleges.length > 0 ? (
                            a.colleges.map((c) => (
                              <Badge key={c.id} variant="info">
                                {c.code}
                              </Badge>
                            ))
                          ) : (
                            <Badge variant="success">All Colleges</Badge>
                          )}
                          {(a.interestedCourseNames ?? []).slice(0, 3).map((name) => (
                            <Badge key={name} variant="default">
                              {name}
                            </Badge>
                          ))}
                          {(a.interestedCourseNames ?? []).length > 3 && (
                            <Badge variant="default">
                              +{(a.interestedCourseNames ?? []).length - 3} courses
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-xs text-slate-700">
                        {a.stats.leads} / {a.stats.applications} / <strong>{a.stats.students}</strong>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-amber-700">
                        {formatINR(a.stats.payableCommission)}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-emerald-700">
                        {formatINR(a.stats.paidCommission)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === "ledger" ? (
          ledger.length === 0 ? (
            <EmptyState
              title="No ledger entries"
              description="Commissions auto-accrue when referred admissions are confirmed."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 font-medium">Agent</th>
                    <th className="px-5 py-3 font-medium">Reference / Application</th>
                    <th className="px-5 py-3 font-medium text-right">Amount</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 text-xs">
                        <p className="font-semibold text-slate-900">{l.agent.agencyName}</p>
                        <p className="text-slate-500">
                          {l.agent.agentCode} · {l.college.code}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <p className="text-slate-800">{l.notes ?? l.entryType}</p>
                        {l.referenceNo && (
                          <p className="font-mono text-emerald-700">Ref: {l.referenceNo}</p>
                        )}
                        <p className="text-slate-400">{formatDate(l.createdAt)}</p>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-bold text-slate-900">
                        {formatINR(l.amount)}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={l.status === "PAID" ? "success" : "warning"}>
                          {l.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canPayout && l.status === "PAYABLE" ? (
                          <Button
                            size="sm"
                            onClick={() => {
                              setPayItem(l);
                              setPayRef("");
                            }}
                          >
                            Mark Paid
                          </Button>
                        ) : l.paidAt ? (
                          <span className="text-xs text-slate-400">{formatDate(l.paidAt)}</span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div>
            <CardHeader>
              <CardTitle className="text-sm">Active Commission Rules</CardTitle>
            </CardHeader>
            {rules.length === 0 ? (
              <EmptyState
                title="No commission rules"
                description="Configure fixed or percentage slabs per course or agent."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3 font-medium">Label</th>
                      <th className="px-5 py-3 font-medium">College / Course</th>
                      <th className="px-5 py-3 font-medium">Applies To</th>
                      <th className="px-5 py-3 font-medium text-right">Commission</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rules.map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-3.5 font-medium text-slate-900">{r.label}</td>
                        <td className="px-5 py-3.5 text-xs">
                          <Badge variant="info">{r.college.code}</Badge>{" "}
                          {r.course ? r.course.code : "All Courses"}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          {r.agent ? r.agent.agentCode : "All Agents (Default)"}
                        </td>
                        <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                          {r.calcType === "FIXED"
                            ? formatINR(r.value)
                            : `${Number(r.value)}% of Fee`}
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

      {/* Add / Approve Agent Modal — multi-college, auto-generated Agent Code, autofill-safe */}
      <Modal
        open={agentModal}
        onClose={() => {
          setAgentModal(false);
          setAgentForm({
            fullName: "",
            email: "",
            phone: "",
            password: "",
            agencyName: "",
            city: "",
            state: "",
            enquiryId: "",
            interestedCourseIds: [],
            interestedCourseNames: [],
          });
        }}
        title={agentForm.enquiryId ? "Approve & Create Agent Login" : "Create Agent Login"}
        description="Agents can submit leads and admissions for all colleges & courses while only viewing their own referrals."
      >
        <form key={agentFormKey} onSubmit={createAgent} autoComplete="off" className="space-y-4">
          {/* Hidden dummy inputs prevent browsers from autofilling logged-in admin credentials */}
          <input
            type="text"
            name="fake_username"
            autoComplete="username"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            type="password"
            name="fake_password"
            autoComplete="current-password"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />

          <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
            <strong>Access Scope:</strong> All Colleges &amp; All Courses (strict agent-only referral isolation).
          </div>

          {agentForm.interestedCourseNames.length > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 space-y-1.5">
              <p className="text-[11px] font-semibold text-emerald-900">
                Selected Courses from Partner Enquiry (saved on Agent profile):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {agentForm.interestedCourseNames.map((name) => (
                  <Badge key={name} variant="success">
                    {name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Agency Name *</Label>
              <Input
                name="agent_agency_name"
                autoComplete="off"
                placeholder="e.g. Global Edu Consultants"
                value={agentForm.agencyName}
                onChange={(e) => setAgentForm({ ...agentForm, agencyName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Agent Name *</Label>
              <Input
                name="agent_full_name"
                autoComplete="off"
                placeholder="e.g. Ravi Kumar"
                value={agentForm.fullName}
                onChange={(e) => setAgentForm({ ...agentForm, fullName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Email *</Label>
              <Input
                type="email"
                name="agent_login_email"
                autoComplete="off"
                placeholder="agent@example.com"
                value={agentForm.email}
                onChange={(e) => setAgentForm({ ...agentForm, email: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                name="agent_contact_phone"
                autoComplete="off"
                placeholder="10-digit mobile number"
                value={agentForm.phone}
                onChange={(e) => setAgentForm({ ...agentForm, phone: e.target.value })}
              />
            </div>
            <div>
              <Label>Password *</Label>
              <Input
                type="password"
                name="agent_new_password"
                autoComplete="new-password"
                minLength={8}
                placeholder="Min 8 characters"
                value={agentForm.password}
                onChange={(e) => setAgentForm({ ...agentForm, password: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Agent Code</Label>
              <Input
                value="Auto-generated (e.g. AGT-0001)"
                readOnly
                disabled
                className="bg-slate-100 text-slate-500 cursor-not-allowed font-mono text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAgentModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Creating..."
                : agentForm.enquiryId
                  ? "Approve & Create Agent"
                  : "Create Agent"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Commission Rule Modal */}
      <Modal open={ruleModal} onClose={() => setRuleModal(false)} title="Add Commission Rule">
        <form onSubmit={createRule} className="space-y-4">
          {isSuperAdmin && (
            <div>
              <Label>College *</Label>
              <Select
                value={ruleForm.collegeId}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, collegeId: e.target.value, courseId: "" })
                }
                required
              >
                <option value="">Select college...</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label>Rule Label *</Label>
            <Input
              value={ruleForm.label}
              onChange={(e) => setRuleForm({ ...ruleForm, label: e.target.value })}
              placeholder="e.g. BCA Standard Referral Bonus"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Type</Label>
              <Select
                value={ruleForm.calcType}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, calcType: e.target.value as CommissionCalcType })
                }
              >
                <option value="FIXED">Fixed INR</option>
                <option value="PERCENTAGE">Percentage of Course Fee</option>
              </Select>
            </div>
            <div>
              <Label>Value *</Label>
              <Input
                type="number"
                step="0.01"
                min={1}
                value={ruleForm.value}
                onChange={(e) => setRuleForm({ ...ruleForm, value: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Specific Agent (optional)</Label>
              <Select
                value={ruleForm.agentId}
                onChange={(e) => setRuleForm({ ...ruleForm, agentId: e.target.value })}
              >
                <option value="">All Agents</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agentCode} — {a.agencyName}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Specific Course (optional)</Label>
              <Select
                value={ruleForm.courseId}
                onChange={(e) => setRuleForm({ ...ruleForm, courseId: e.target.value })}
              >
                <option value="">All Courses</option>
                {courses
                  .filter((c) => !isSuperAdmin || !ruleForm.collegeId || c.collegeId === ruleForm.collegeId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRuleModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Rule"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Mark Payout Paid Modal */}
      <Modal
        open={Boolean(payItem)}
        onClose={() => setPayItem(null)}
        title="Record Commission Payout"
      >
        <form onSubmit={markPaid} className="space-y-4">
          <p className="text-xs text-slate-600">
            Marking <strong>{payItem ? formatINR(payItem.amount) : ""}</strong> payable to{" "}
            <strong>{payItem?.agent.agencyName}</strong> as PAID.
          </p>
          <div>
            <Label>Bank / UPI / NEFT Reference No *</Label>
            <Input
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="NEFT-2026-XXXXX"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayItem(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Processing..." : "Confirm Payout"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
