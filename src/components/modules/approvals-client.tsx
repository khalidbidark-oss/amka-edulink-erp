"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  Handshake,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatDate, formatDateTime } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

interface StudentRegRow {
  id: string;
  referenceNo: string;
  fullName: string;
  fatherName: string | null;
  motherName: string | null;
  dob: string | null;
  phone: string;
  email: string | null;
  tenthPercent: number | null;
  englishMarks: number | null;
  physicsMarks: number | null;
  chemistryMarks: number | null;
  biologyMarks: number | null;
  twelfthPercent: number | null;
  eligibilityStatus: string | null;
  neetRank: string | null;
  aadhaarMasked: string;
  aadhaarNumber?: string | null;
  aadhaarAddress: string | null;
  notes: string | null;
  approvalStatus: string;
  rejectionReason: string | null;
  approvedStudentId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  college: { id: string; name: string; code: string } | null;
  course: { id: string; name: string; code: string; level: string } | null;
  source?: string;
  department?: string | null;
  masterCourseId?: string | null;
  masterCourse?: { id: string; name: string; code: string; department: string; level: string } | null;
  admissionYear?: number | null;
  sessionId?: string | null;
  agent?: { id: string; agentCode: string; agencyName: string } | null;
  agentQuotedStudentFee?: number | null;
  amkaFixedNetRate?: number | null;
  agentFeePackageNotes?: string | null;
  programCategory: "BACHELOR" | "MASTER";
  programLevelLabel: string;
  application: { id: string; applicationNo: string; status: string } | null;
}

interface AgentRegRow {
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
  status: string;
  approvedAgentId: string | null;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface ApprovalsSummary {
  pendingStudents: number;
  approvedStudents: number;
  rejectedStudents: number;
  pendingAgents: number;
  approvedAgents: number;
  rejectedAgents: number;
  totalPending: number;
}

function waUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  const norm = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${norm}?text=${encodeURIComponent(text)}`;
}

function generateStrongTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const nums = "23456789";
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  let out = "Amka" + pick(upper) + pick(nums) + pick(lower) + pick(nums) + pick(upper) + pick(nums);
  return out;
}

export function ApprovalsClient({
  role,
  isSuperAdmin,
  canApproveAgents,
  colleges,
  courses,
  sessions,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canApproveAgents: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{
    id: string;
    name: string;
    code: string;
    level: string;
    collegeId: string;
    totalSeats?: number;
    filledSeats?: number;
  }>;
  sessions: Array<{ id: string; label: string; collegeId: string | null; isCurrent: boolean }>;
}) {
  const strictSuperAdmin =
    isSuperAdmin && String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "agents" ? "agents" : "students";
  const initialStatus = ["PENDING", "APPROVED", "REJECTED", "ALL"].includes(
    (searchParams.get("status") ?? "").toUpperCase()
  )
    ? (searchParams.get("status") ?? "PENDING").toUpperCase()
    : "PENDING";

  const [tab, setTab] = React.useState<"students" | "agents">(initialTab);
  const [statusFilter, setStatusFilter] = React.useState<string>(initialStatus);
  const [eligibilityFilter, setEligibilityFilter] = React.useState("ALL");
  const [search, setSearch] = React.useState("");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  const [students, setStudents] = React.useState<StudentRegRow[]>([]);
  const [agents, setAgents] = React.useState<AgentRegRow[]>([]);
  const [summary, setSummary] = React.useState<ApprovalsSummary>({
    pendingStudents: 0,
    approvedStudents: 0,
    rejectedStudents: 0,
    pendingAgents: 0,
    approvedAgents: 0,
    rejectedAgents: 0,
    totalPending: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Modals
  const [viewStudent, setViewStudent] = React.useState<StudentRegRow | null>(null);
  const [viewStudentLoading, setViewStudentLoading] = React.useState(false);
  const [approveStudent, setApproveStudent] = React.useState<StudentRegRow | null>(null);
  const [admQuotedFee, setAdmQuotedFee] = React.useState("");
  const [admFixedRate, setAdmFixedRate] = React.useState("");
  const [admCollegeRate, setAdmCollegeRate] = React.useState("");
  const [rejectStudent, setRejectStudent] = React.useState<StudentRegRow | null>(null);
  const [viewAgent, setViewAgent] = React.useState<AgentRegRow | null>(null);
  const [approveAgent, setApproveAgent] = React.useState<AgentRegRow | null>(null);
  const [rejectAgent, setRejectAgent] = React.useState<AgentRegRow | null>(null);

  // Single & Bulk Delete states (SUPER_ADMIN only)
  const [deleteStudent, setDeleteStudent] = React.useState<StudentRegRow | null>(null);
  const [deleteAgent, setDeleteAgent] = React.useState<AgentRegRow | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);
  const [selectedAgentIds, setSelectedAgentIds] = React.useState<string[]>([]);

  // Action states
  const [submitting, setSubmitting] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");

  // Student Approve Form
  const [admCollegeId, setAdmCollegeId] = React.useState("");
  const [admCourseId, setAdmCourseId] = React.useState("");
  const [admSessionId, setAdmSessionId] = React.useState("");
  const [admittedBanner, setAdmittedBanner] = React.useState<{
    enrollmentNo: string;
    collegeName: string;
    studentName: string;
  } | null>(null);

  // Agent Approve Form (anti-autofill!)
  const [agForm, setAgForm] = React.useState({
    fullName: "",
    agencyName: "",
    phone: "",
    email: "",
    password: "",
  });
  const [agPwdVisible, setAgPwdVisible] = React.useState(false);
  const [agPwdReady, setAgPwdReady] = React.useState(false);
  const [approvedAgentResult, setApprovedAgentResult] = React.useState<{
    agentCode: string;
    email: string;
    password: string;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: statusFilter,
        ...(eligibilityFilter !== "ALL" ? { eligibility: eligibilityFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(fromDate ? { from: fromDate } : {}),
        ...(toDate ? { to: toDate } : {}),
      });
      const res = await fetch(`/api/approvals?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load registrations.");
      setStudents(json.students ?? []);
      setAgents(json.agents ?? []);
      setSummary(json.summary ?? summary);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("amka:approvals-updated"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, eligibilityFilter, search, fromDate, toDate]);

  React.useEffect(() => {
    setSelectedStudentIds([]);
    setSelectedAgentIds([]);
  }, [tab, statusFilter, eligibilityFilter, fromDate, toDate]);

  React.useEffect(() => {
    const t = setTimeout(loadData, 180);
    return () => clearTimeout(t);
  }, [loadData]);

  async function openViewStudent(row: StudentRegRow) {
    setViewStudent(row);
    setViewStudentLoading(true);
    try {
      const res = await fetch(`/api/approvals/students/${row.id}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.data) {
        setViewStudent(json.data);
      }
    } finally {
      setViewStudentLoading(false);
    }
  }

  function openApproveStudent(row: StudentRegRow) {
    setActionError(null);
    const targetName = (row.masterCourse?.name ?? row.course?.name ?? "").toLowerCase();
    const offeringCollegeIds = targetName
      ? new Set(
          courses
            .filter((c) => c.name.toLowerCase() === targetName || c.id === row.course?.id)
            .map((c) => c.collegeId)
        )
      : null;
    const defaultCol =
      row.college?.id ||
      colleges.find((col) => offeringCollegeIds?.has(col.id))?.id ||
      colleges[0]?.id ||
      "";
    const colCourses = courses.filter((c) => c.collegeId === defaultCol);
    const matchedCourse =
      colCourses.find((c) => c.id === row.course?.id) ||
      colCourses.find((c) => c.name.toLowerCase() === targetName) ||
      colCourses[0];
    const colSessions = sessions.filter((s) => !s.collegeId || s.collegeId === defaultCol);
    const matchedSession =
      (row.sessionId ? colSessions.find((s) => s.id === row.sessionId) : null) ||
      colSessions.find((s) => s.isCurrent) ||
      colSessions[0];
    setAdmCollegeId(defaultCol);
    setAdmCourseId(matchedCourse?.id ?? "");
    setAdmSessionId(matchedSession?.id ?? "");
    setAdmQuotedFee(
      row.agentQuotedStudentFee !== null && row.agentQuotedStudentFee !== undefined
        ? String(row.agentQuotedStudentFee)
        : ""
    );
    setAdmFixedRate(
      row.amkaFixedNetRate !== null && row.amkaFixedNetRate !== undefined
        ? String(row.amkaFixedNetRate)
        : ""
    );
    setAdmCollegeRate("");
    setApproveStudent(row);
  }

  React.useEffect(() => {
    if (!approveStudent || !admCollegeId || !admCourseId) return;
    const qs = new URLSearchParams({
      collegeId: admCollegeId,
      courseId: admCourseId,
    });
    if (approveStudent.agent?.id) qs.set("agentId", approveStudent.agent.id);
    if (admSessionId) qs.set("sessionId", admSessionId);
    fetch(`/api/agents/rate-preview?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        if (j.lockedAmkaRateInr !== null && j.lockedAmkaRateInr !== undefined) {
          setAdmFixedRate(String(j.lockedAmkaRateInr));
        }
        if (j.lockedCollegeRateInr !== null && j.lockedCollegeRateInr !== undefined) {
          setAdmCollegeRate(String(j.lockedCollegeRateInr));
        }
      })
      .catch(() => {});
  }, [approveStudent, admCollegeId, admCourseId, admSessionId]);

  function handleAdmCollegeChange(newColId: string) {
    setAdmCollegeId(newColId);
    const colCourses = courses.filter((c) => c.collegeId === newColId);
    const targetName = (approveStudent?.masterCourse?.name ?? approveStudent?.course?.name ?? "").toLowerCase();
    const matchedCourse =
      colCourses.find((c) => c.name.toLowerCase() === targetName) || colCourses[0];
    setAdmCourseId(matchedCourse?.id ?? "");
    const colSessions = sessions.filter((s) => !s.collegeId || s.collegeId === newColId);
    const matchedSession =
      (approveStudent?.sessionId ? colSessions.find((s) => s.id === approveStudent.sessionId) : null) ||
      colSessions.find((s) => s.isCurrent) ||
      colSessions[0];
    setAdmSessionId(matchedSession?.id ?? "");
  }

  async function submitApproveStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!approveStudent) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/approvals/students/${approveStudent.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: admCollegeId,
          courseId: admCourseId,
          sessionId: admSessionId,
          agentQuotedStudentFee: admQuotedFee ? Number(admQuotedFee) : null,
          amkaFixedNetRate: admFixedRate ? Number(admFixedRate) : null,
          lockedCollegeRateInr: admCollegeRate ? Number(admCollegeRate) : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json.error || "Approval failed.");
        toast.error(json.error || "Approval failed.");
        return;
      }
      toast.success(json.message || "Student approved & admitted!");
      setAdmittedBanner({
        enrollmentNo: json.data.enrollmentNo,
        collegeName: json.data.collegeName,
        studentName: approveStudent.fullName,
      });
      setApproveStudent(null);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRejectStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectStudent) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/approvals/students/${rejectStudent.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json.error || "Rejection failed.");
        toast.error(json.error || "Rejection failed.");
        return;
      }
      toast.success("Student registration rejected.");
      setRejectStudent(null);
      setRejectReason("");
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  function openApproveAgent(row: AgentRegRow) {
    setActionError(null);
    setApprovedAgentResult(null);
    setAgPwdVisible(false);
    setAgPwdReady(false);
    setAgForm({
      fullName: row.fullName,
      agencyName: row.agencyName,
      phone: row.phone,
      email: row.email,
      password: "",
    });
    setApproveAgent(row);
  }

  async function submitApproveAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!approveAgent) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/approvals/agents/${approveAgent.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(agForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json.error || "Could not approve agent.");
        toast.error(json.error || "Could not approve agent.");
        return;
      }
      toast.success(json.message || "Agent account created & approved!");
      setApprovedAgentResult({
        agentCode: json.data.agentCode,
        email: json.data.email,
        password: agForm.password,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRejectAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectAgent) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/approvals/agents/${rejectAgent.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json.error || "Could not reject agent enquiry.");
        toast.error(json.error || "Could not reject agent enquiry.");
        return;
      }
      toast.success("Agent registration request rejected.");
      setRejectAgent(null);
      setRejectReason("");
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDeleteStudent() {
    if (!deleteStudent) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/approvals/students/${deleteStudent.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not delete student registration.";
        setActionError(msg);
        toast.error(msg);
        return;
      }
      toast.success(json.message || "Student registration deleted.");
      setSelectedStudentIds((prev) => prev.filter((id) => id !== deleteStudent.id));
      setDeleteStudent(null);
      await loadData();
    } catch {
      setActionError("Network error while deleting registration.");
      toast.error("Network error while deleting registration.");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDeleteAgent() {
    if (!deleteAgent) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/approvals/agents/${deleteAgent.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not delete agent registration.";
        setActionError(msg);
        toast.error(msg);
        return;
      }
      toast.success(json.message || "Agent registration deleted.");
      setSelectedAgentIds((prev) => prev.filter((id) => id !== deleteAgent.id));
      setDeleteAgent(null);
      await loadData();
    } catch {
      setActionError("Network error while deleting agent registration.");
      toast.error("Network error while deleting agent registration.");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmBulkDelete() {
    const ids = tab === "students" ? selectedStudentIds : selectedAgentIds;
    if (ids.length === 0) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/approvals/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: tab, ids }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Bulk delete failed.";
        setActionError(msg);
        toast.error(msg);
        return;
      }
      toast.success(json.message || `Deleted ${ids.length} registration(s).`);
      if (tab === "students") setSelectedStudentIds([]);
      else setSelectedAgentIds([]);
      setBulkDeleteOpen(false);
      await loadData();
    } catch {
      setActionError("Network error during bulk delete.");
      toast.error("Network error during bulk delete.");
    } finally {
      setSubmitting(false);
    }
  }

  const activeSelectedIds = tab === "students" ? selectedStudentIds : selectedAgentIds;
  const allStudentsSelected =
    students.length > 0 && students.every((s) => selectedStudentIds.includes(s.id));
  const allAgentsSelected =
    agents.length > 0 && agents.every((a) => selectedAgentIds.includes(a.id));
  const selectedApprovedCount =
    tab === "students"
      ? students.filter(
          (s) => selectedStudentIds.includes(s.id) && s.approvalStatus === "APPROVED"
        ).length
      : agents.filter(
          (a) => selectedAgentIds.includes(a.id) && a.status === "APPROVED"
        ).length;

  const colCourses = courses.filter((c) => c.collegeId === admCollegeId);
  const colSessions = sessions.filter((s) => !s.collegeId || s.collegeId === admCollegeId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Registrations &amp; Approvals
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isSuperAdmin
              ? "Live view of ALL public website Student & Agent registrations across AMKA EduLink (independent of sidebar college filter)."
              : "Review, verify, download receipts, and approve website registrations for your college."}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadData}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Live
        </Button>
      </div>

      {/* Quick Post-Approval Banner */}
      {admittedBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>
              <strong>{admittedBanner.studentName}</strong> admitted as{" "}
              <strong className="font-mono">{admittedBanner.enrollmentNo}</strong> ({admittedBanner.collegeName}).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/fee-collection"
              className="rounded-md bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800"
            >
              Assign Fees →
            </Link>
            <button
              type="button"
              onClick={() => setAdmittedBanner(null)}
              className="text-emerald-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Pending Students"
          value={summary.pendingStudents}
          hint="Awaiting review & admission"
          icon={<GraduationCap className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Approved Students"
          value={summary.approvedStudents}
          hint="Admitted into /students"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Pending Agents"
          value={summary.pendingAgents}
          hint="Partner login requests"
          icon={<Handshake className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Total Pending"
          value={summary.totalPending}
          hint="Students + Agents needing action"
          icon={<Sparkles className="h-5 w-5" />}
          accent="indigo"
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={loadData} />}

      {/* Main Tabs: Student Registrations | Agent Registrations */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2.5">
        <Button
          variant={tab === "students" ? "default" : "ghost"}
          size="sm"
          onClick={() => setTab("students")}
        >
          <GraduationCap className="h-4 w-4" />
          Student Registrations
          <span className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
            {summary.pendingStudents}
          </span>
        </Button>
        <Button
          variant={tab === "agents" ? "default" : "ghost"}
          size="sm"
          onClick={() => setTab("agents")}
        >
          <Handshake className="h-4 w-4" />
          Agent Registrations
          <span className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
            {summary.pendingAgents}
          </span>
        </Button>
      </div>

      {/* Filters Row */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          {["PENDING", "APPROVED", "REJECTED", "ALL"].map((s) => (
            <Button
              key={s}
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              onClick={() => setStatusFilter(s)}
            >
              {s === "ALL" ? "All" : s[0] + s.slice(1).toLowerCase()}
            </Button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search Ref ID (AMKA-2026-...), name, phone, course..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {tab === "students" && (
          <Select
            value={eligibilityFilter}
            onChange={(e) => setEligibilityFilter(e.target.value)}
            className="lg:w-44"
          >
            <option value="ALL">All Eligibility</option>
            <option value="Eligible">Eligible (50%+)</option>
            <option value="Not Eligible">Not Eligible (&lt;50%)</option>
          </Select>
        )}

        <div className="flex items-center gap-2">
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-36" />
          <span className="text-xs text-slate-400">to</span>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-36" />
        </div>

        {strictSuperAdmin && activeSelectedIds.length > 0 && (
          <Button
            size="sm"
            className="bg-red-600 hover:bg-red-700 text-white shrink-0"
            onClick={() => {
              setActionError(null);
              setBulkDeleteOpen(true);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({activeSelectedIds.length})
          </Button>
        )}
      </div>

      {/* TAB 1: Student Registrations */}
      {tab === "students" && (
        <Card>
          {loading ? (
            <TableSkeleton rows={4} cols={8} />
          ) : students.length === 0 ? (
            <EmptyState
              title="No student registrations found"
              description="Submitted public website registrations will appear here immediately."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    {strictSuperAdmin && (
                      <th className="px-3 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={allStudentsSelected}
                          onChange={(e) =>
                            setSelectedStudentIds(
                              e.target.checked ? students.map((s) => s.id) : []
                            )
                          }
                          aria-label="Select all student registrations"
                          className="h-4 w-4 rounded cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3 font-medium">Ref ID</th>
                    <th className="px-4 py-3 font-medium">Student &amp; Phone</th>
                    <th className="px-4 py-3 font-medium">Preferred Course</th>
                    <th className="px-4 py-3 font-medium text-center">10th %</th>
                    <th className="px-4 py-3 font-medium">12th (E+P+C+B)</th>
                    <th className="px-4 py-3 font-medium">NEET</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {students.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      {strictSuperAdmin && (
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedStudentIds.includes(s.id)}
                            onChange={(e) =>
                              setSelectedStudentIds((prev) =>
                                e.target.checked
                                  ? [...prev, s.id]
                                  : prev.filter((id) => id !== s.id)
                              )
                            }
                            aria-label={`Select ${s.referenceNo}`}
                            className="h-4 w-4 rounded cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono font-bold text-blue-900 whitespace-nowrap">
                        {s.referenceNo}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{s.fullName}</p>
                        <p className="text-slate-500">{s.phone}</p>
                        {s.agent && (
                          <Badge variant="warning" className="mt-0.5">
                            Agent: {s.agent.agencyName} ({s.agent.agentCode})
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[210px]">
                        <p className="font-medium text-slate-800 truncate">
                          {s.masterCourse?.name ?? s.course?.name ?? "—"}
                        </p>
                        {s.department && (
                          <p className="text-[10px] text-slate-500">
                            {s.department}{s.admissionYear ? ` · Year ${s.admissionYear}` : ""}
                          </p>
                        )}
                        <Badge variant={s.programCategory === "MASTER" ? "warning" : "info"} className="mt-0.5">
                          {s.programLevelLabel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums font-medium">
                        {s.tenthPercent !== null ? `${s.tenthPercent}%` : "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-bold text-slate-900">
                          {s.twelfthPercent !== null ? `${s.twelfthPercent.toFixed(2)}%` : "—"}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {s.englishMarks ?? "-"}/{s.physicsMarks ?? "-"}/{s.chemistryMarks ?? "-"}/{s.biologyMarks ?? "-"}
                        </p>
                        {s.eligibilityStatus && (
                          <Badge
                            variant={s.eligibilityStatus === "Eligible" ? "success" : "danger"}
                            className="mt-0.5"
                          >
                            {s.eligibilityStatus}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{s.neetRank || "—"}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {formatDate(s.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            s.approvalStatus === "APPROVED"
                              ? "success"
                              : s.approvalStatus === "REJECTED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {s.approvalStatus === "PENDING_COLLEGE_ASSIGNMENT" ||
                          s.approvalStatus === "PENDING_ALLOCATION"
                            ? "Pending College Allocation"
                            : s.approvalStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <Button size="sm" variant="outline" onClick={() => openViewStudent(rowToSafe(s))}>
                            <Eye className="h-3 w-3" /> View
                          </Button>
                          <a
                            href={`/api/approvals/students/${s.id}/receipt`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                            title="Download Course-Smart Registration Confirmation Receipt PDF"
                          >
                            <Download className="h-3 w-3" /> PDF
                          </a>
                          {s.approvalStatus !== "APPROVED" && (
                            <Button
                              size="sm"
                              onClick={() => openApproveStudent(s)}
                              className="bg-emerald-700 hover:bg-emerald-800 text-white"
                            >
                              {s.approvalStatus === "PENDING_COLLEGE_ASSIGNMENT" ||
                              s.approvalStatus === "PENDING_ALLOCATION"
                                ? "Assign College & Approve"
                                : "Approve"}
                            </Button>
                          )}
                          {(s.approvalStatus === "PENDING" ||
                            s.approvalStatus === "PENDING_ALLOCATION" ||
                            s.approvalStatus === "PENDING_COLLEGE_ASSIGNMENT") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() => {
                                setActionError(null);
                                setRejectReason("");
                                setRejectStudent(s);
                              }}
                            >
                              Reject
                            </Button>
                          )}
                          {strictSuperAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() => {
                                setActionError(null);
                                setDeleteStudent(s);
                              }}
                              title="Delete Student Registration (Super Admin)"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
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
        </Card>
      )}

      {/* TAB 2: Agent Registrations */}
      {tab === "agents" && (
        <Card>
          {loading ? (
            <TableSkeleton rows={4} cols={7} />
          ) : agents.length === 0 ? (
            <EmptyState
              title="No agent registration requests found"
              description="Partner enquiries submitted under Become an Agent on the website will appear here immediately."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    {strictSuperAdmin && (
                      <th className="px-3 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={allAgentsSelected}
                          onChange={(e) =>
                            setSelectedAgentIds(
                              e.target.checked ? agents.map((a) => a.id) : []
                            )
                          }
                          aria-label="Select all agent registrations"
                          className="h-4 w-4 rounded cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3 font-medium">Ref ID</th>
                    <th className="px-4 py-3 font-medium">Agent &amp; Agency</th>
                    <th className="px-4 py-3 font-medium">Phone / Email</th>
                    <th className="px-4 py-3 font-medium">City &amp; State</th>
                    <th className="px-4 py-3 font-medium">Selected Courses</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {agents.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      {strictSuperAdmin && (
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedAgentIds.includes(a.id)}
                            onChange={(e) =>
                              setSelectedAgentIds((prev) =>
                                e.target.checked
                                  ? [...prev, a.id]
                                  : prev.filter((id) => id !== a.id)
                              )
                            }
                            aria-label={`Select ${a.referenceNo}`}
                            className="h-4 w-4 rounded cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono font-bold text-emerald-800 whitespace-nowrap">
                        {a.referenceNo}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{a.fullName}</p>
                        <p className="text-slate-500">{a.agencyName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{a.phone}</p>
                        <p className="text-slate-500">{a.email}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{a.cityState}</td>
                      <td className="px-4 py-3 max-w-[230px]">
                        <div className="flex flex-wrap gap-1">
                          {a.courseNames.slice(0, 3).map((cn) => (
                            <Badge key={cn} variant="muted">{cn}</Badge>
                          ))}
                          {a.courseNames.length > 3 && (
                            <Badge variant="info">+{a.courseNames.length - 3} more</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {formatDate(a.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            a.status === "APPROVED"
                              ? "success"
                              : a.status === "REJECTED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {a.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <Button size="sm" variant="outline" onClick={() => setViewAgent(a)}>
                            <Eye className="h-3 w-3" /> View
                          </Button>
                          {canApproveAgents && a.status !== "APPROVED" && (
                            <Button
                              size="sm"
                              onClick={() => openApproveAgent(a)}
                              className="bg-emerald-700 hover:bg-emerald-800 text-white"
                            >
                              Approve
                            </Button>
                          )}
                          {canApproveAgents && a.status === "PENDING" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() => {
                                setActionError(null);
                                setRejectReason("");
                                setRejectAgent(a);
                              }}
                            >
                              Reject
                            </Button>
                          )}
                          {strictSuperAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() => {
                                setActionError(null);
                                setDeleteAgent(a);
                              }}
                              title="Delete Agent Registration (Super Admin)"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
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
        </Card>
      )}

      {/* VIEW STUDENT DETAILS MODAL */}
      <Modal
        open={Boolean(viewStudent)}
        onClose={() => setViewStudent(null)}
        title={viewStudent ? `Student Registration — ${viewStudent.referenceNo}` : "Student Details"}
        description={viewStudent ? `Submitted ${formatDateTime(viewStudent.createdAt)}` : ""}
        size="lg"
      >
        {viewStudent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div><span className="text-slate-500 block">Student Name</span><strong>{viewStudent.fullName}</strong></div>
              <div><span className="text-slate-500 block">Father / Mother</span><strong>{viewStudent.fatherName || "—"} / {viewStudent.motherName || "—"}</strong></div>
              <div><span className="text-slate-500 block">Date of Birth</span><strong>{viewStudent.dob || "—"}</strong></div>
              <div><span className="text-slate-500 block">Mobile / Email</span><strong>{viewStudent.phone}{viewStudent.email ? ` · ${viewStudent.email}` : ""}</strong></div>
              <div><span className="text-slate-500 block">Preferred Course</span><strong>{viewStudent.course?.name ?? "—"} ({viewStudent.programLevelLabel})</strong></div>
              <div><span className="text-slate-500 block">10th % / NEET Rank</span><strong>{viewStudent.tenthPercent ?? "—"}% · NEET: {viewStudent.neetRank || "N/A"}</strong></div>
              <div>
                <span className="text-slate-500 block">12th Marks (E/P/C/B)</span>
                <strong>
                  {viewStudent.englishMarks ?? "-"} / {viewStudent.physicsMarks ?? "-"} / {viewStudent.chemistryMarks ?? "-"} / {viewStudent.biologyMarks ?? "-"} → {viewStudent.twelfthPercent !== null ? `${viewStudent.twelfthPercent.toFixed(2)}%` : "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Eligibility</span>
                <Badge variant={viewStudent.eligibilityStatus === "Eligible" ? "success" : "danger"}>
                  {viewStudent.eligibilityStatus || "Pending"}
                </Badge>
              </div>
              <div>
                <span className="text-slate-500 block">Aadhaar Number (Authorized Staff Only)</span>
                {viewStudentLoading ? (
                  <span className="inline-flex items-center gap-1 text-slate-500"><Loader2 className="h-3 w-3 animate-spin" /> Decrypting...</span>
                ) : (
                  <strong className="font-mono">{viewStudent.aadhaarNumber || viewStudent.aadhaarMasked}</strong>
                )}
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 block">Aadhaar Address</span>
                <strong>{viewStudent.aadhaarAddress || "—"}</strong>
              </div>
              {viewStudent.rejectionReason && (
                <div className="sm:col-span-2 text-red-700">
                  <span className="font-bold block">Rejection Reason</span>
                  {viewStudent.rejectionReason}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <a
                href={waUrl(viewStudent.phone, `Hello ${viewStudent.fullName}, regarding your AMKA EduLink registration ${viewStudent.referenceNo}.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Student
              </a>
              <a
                href={`/api/approvals/students/${viewStudent.id}/receipt`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Download className="h-3.5 w-3.5" /> Download Registration Receipt PDF
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* APPROVE & ASSIGN COLLEGE MODAL */}
      <Modal
        open={Boolean(approveStudent)}
        onClose={() => !submitting && setApproveStudent(null)}
        title="Assign College &amp; Approve Student"
        description={
          approveStudent
            ? `Allocate an affiliated college and admit ${approveStudent.fullName} (${approveStudent.referenceNo}) into /students & /fee-collection.`
            : ""
        }
      >
        <form onSubmit={submitApproveStudent} className="space-y-4">
          {approveStudent?.agent && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-950 space-y-1">
              <p>
                <strong>Submitted By Agent:</strong> {approveStudent.agent.agencyName} ({approveStudent.agent.agentCode})
              </p>
              <p>
                <strong>Requested:</strong> {approveStudent.department || "—"} ·{" "}
                {approveStudent.masterCourse?.name ?? approveStudent.course?.name ?? "—"} (Year {approveStudent.admissionYear ?? 1})
              </p>
              {approveStudent.agentFeePackageNotes && (
                <p>
                  <strong>Fee Package Note:</strong> {approveStudent.agentFeePackageNotes}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                <div>
                  <Label className="text-[11px] text-blue-900">Student Quoted Fee (₹)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={admQuotedFee}
                    onChange={(e) => setAdmQuotedFee(e.target.value)}
                    placeholder="e.g. 80000"
                    className="h-8 bg-white text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[11px] text-blue-900">Locked AMKA Rate (₹)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={admFixedRate}
                    onChange={(e) => setAdmFixedRate(e.target.value)}
                    placeholder="e.g. 60000"
                    className="h-8 bg-white text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[11px] text-blue-900">Locked College Rate (₹)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={admCollegeRate}
                    onChange={(e) => setAdmCollegeRate(e.target.value)}
                    placeholder="e.g. 45000"
                    className="h-8 bg-white text-xs"
                  />
                </div>
              </div>
              {(admFixedRate || admCollegeRate) && (
                <p className="pt-1 text-[11px] font-semibold text-emerald-800">
                  AMKA Gross Difference (Locked Margin): ₹
                  {((Number(admFixedRate) || 0) - (Number(admCollegeRate) || 0)).toLocaleString("en-IN")}
                </p>
              )}
            </div>
          )}
          {actionError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}
          <div>
            <Label>Assign Affiliated College *</Label>
            <Select value={admCollegeId} onChange={(e) => handleAdmCollegeChange(e.target.value)} required>
              <option value="">Select affiliated college...</option>
              {(() => {
                const reqName = (
                  approveStudent?.masterCourse?.name ??
                  approveStudent?.course?.name ??
                  ""
                ).toLowerCase();
                const matching = reqName
                  ? colleges.filter((col) =>
                      courses.some(
                        (c) => c.collegeId === col.id && c.name.toLowerCase() === reqName
                      )
                    )
                  : colleges;
                const list = matching.length > 0 ? matching : colleges;
                return list.map((c) => {
                  const matchedCourse = reqName
                    ? courses.find(
                        (cr) => cr.collegeId === c.id && cr.name.toLowerCase() === reqName
                      )
                    : null;
                  const seats =
                    matchedCourse && matchedCourse.totalSeats !== undefined
                      ? ` — ${Math.max(0, matchedCourse.totalSeats - (matchedCourse.filledSeats ?? 0))} / ${matchedCourse.totalSeats} seats available`
                      : "";
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code}){seats}
                    </option>
                  );
                });
              })()}
            </Select>
          </div>
          <div>
            <Label>Course *</Label>
            <Select value={admCourseId} onChange={(e) => setAdmCourseId(e.target.value)} required>
              <option value="">Select course...</option>
              {colCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Academic Session *</Label>
            <Select value={admSessionId} onChange={(e) => setAdmSessionId(e.target.value)} required>
              <option value="">Select session...</option>
              {colSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} {s.isCurrent ? "(Current)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setApproveStudent(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="bg-emerald-700 hover:bg-emerald-800 text-white">
              {submitting ? "Admitting..." : "Confirm Approve & Admit"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* REJECT STUDENT MODAL */}
      <Modal
        open={Boolean(rejectStudent)}
        onClose={() => !submitting && setRejectStudent(null)}
        title="Reject Student Registration"
        description={rejectStudent ? `Reject ${rejectStudent.referenceNo} (${rejectStudent.fullName})` : ""}
      >
        <form onSubmit={submitRejectStudent} className="space-y-4">
          {actionError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{actionError}</div>
          )}
          <div>
            <Label>Rejection Reason *</Label>
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Below eligibility marks / invalid documents"
              minLength={3}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectStudent(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting} className="bg-red-600 hover:bg-red-700 text-white">
              <XCircle className="h-3.5 w-3.5" /> {submitting ? "Rejecting..." : "Confirm Reject"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* VIEW AGENT DETAILS MODAL */}
      <Modal
        open={Boolean(viewAgent)}
        onClose={() => setViewAgent(null)}
        title={viewAgent ? `Agent Enquiry — ${viewAgent.referenceNo}` : "Agent Enquiry"}
        size="lg"
      >
        {viewAgent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div><span className="text-slate-500 block">Agent Full Name</span><strong>{viewAgent.fullName}</strong></div>
              <div><span className="text-slate-500 block">Agency / Consultancy</span><strong>{viewAgent.agencyName}</strong></div>
              <div><span className="text-slate-500 block">Phone / Email</span><strong>{viewAgent.phone} · {viewAgent.email}</strong></div>
              <div><span className="text-slate-500 block">City &amp; State</span><strong>{viewAgent.cityState}</strong></div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 block mb-1">Selected Courses</span>
                <div className="flex flex-wrap gap-1.5">
                  {viewAgent.courseNames.map((cn) => <Badge key={cn} variant="info">{cn}</Badge>)}
                </div>
              </div>
              {viewAgent.experienceIntake && (
                <div className="sm:col-span-2"><span className="text-slate-500 block">Experience / Intake</span><strong>{viewAgent.experienceIntake}</strong></div>
              )}
              {viewAgent.notes && (
                <div className="sm:col-span-2"><span className="text-slate-500 block">Notes</span><strong>{viewAgent.notes}</strong></div>
              )}
              {viewAgent.rejectionReason && (
                <div className="sm:col-span-2 text-red-700"><span className="font-bold block">Rejection Reason</span>{viewAgent.rejectionReason}</div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={waUrl(viewAgent.phone, `Hello ${viewAgent.fullName}, regarding your AMKA EduLink partner registration ${viewAgent.referenceNo}.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Agent
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* APPROVE & CREATE AGENT LOGIN MODAL */}
      <Modal
        open={Boolean(approveAgent)}
        onClose={() => !submitting && setApproveAgent(null)}
        title={approvedAgentResult ? "Agent Login Created!" : "Approve & Create Agent Login"}
        description={
          approvedAgentResult
            ? "Save or share these credentials with the agent."
            : "Multi-college Agent Code (AGT-XXXX) is auto-generated uniquely on approval."
        }
      >
        {approvedAgentResult ? (
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs space-y-1.5 text-left">
              <p><strong>Agent Code:</strong> <span className="font-mono font-bold text-emerald-900">{approvedAgentResult.agentCode}</span></p>
              <p><strong>Login Email:</strong> <span className="font-mono">{approvedAgentResult.email}</span></p>
              <p><strong>Temporary Password:</strong> <span className="font-mono">{approvedAgentResult.password}</span></p>
            </div>
            <div className="flex justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `AMKA EduLink Agent Login\nAgent Code: ${approvedAgentResult.agentCode}\nEmail: ${approvedAgentResult.email}\nPassword: ${approvedAgentResult.password}`
                  );
                  toast.success("Credentials copied!");
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy Credentials
              </Button>
              <Button size="sm" onClick={() => setApproveAgent(null)}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submitApproveAgent} autoComplete="off" className="space-y-4">
            {actionError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{actionError}</div>
            )}
            <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
              <strong>Agent Code:</strong> Auto-generated uniquely (<code>AGT-XXXX</code>) · <strong>Scope:</strong> All Affiliated Colleges
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Agent Name *</Label>
                <Input value={agForm.fullName} onChange={(e) => setAgForm({ ...agForm, fullName: e.target.value })} required />
              </div>
              <div>
                <Label>Agency Name *</Label>
                <Input value={agForm.agencyName} onChange={(e) => setAgForm({ ...agForm, agencyName: e.target.value })} required />
              </div>
              <div>
                <Label>Phone *</Label>
                <Input value={agForm.phone} onChange={(e) => setAgForm({ ...agForm, phone: e.target.value })} required />
              </div>
              <div>
                <Label>Login Email *</Label>
                <Input
                  type="email"
                  name="agent_approval_email"
                  autoComplete="off"
                  value={agForm.email}
                  onChange={(e) => setAgForm({ ...agForm, email: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label className="mb-0">Temporary Password *</Label>
                <button
                  type="button"
                  onClick={() => {
                    setAgPwdReady(true);
                    setAgForm((prev) => ({ ...prev, password: generateStrongTempPassword() }));
                    setAgPwdVisible(true);
                  }}
                  className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Auto-Generate
                </button>
              </div>
              <div className="relative">
                <Input
                  name="agent_approval_temp_pwd"
                  type={agPwdVisible ? "text" : "password"}
                  autoComplete="new-password"
                  readOnly={!agPwdReady}
                  onFocus={() => setAgPwdReady(true)}
                  minLength={8}
                  placeholder="Min 8 chars, 1 uppercase, 1 number"
                  value={agForm.password}
                  onChange={(e) => setAgForm({ ...agForm, password: e.target.value })}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setAgPwdVisible((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {agPwdVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setApproveAgent(null)}>Cancel</Button>
              <Button type="submit" disabled={submitting} className="bg-emerald-700 hover:bg-emerald-800 text-white">
                {submitting ? "Creating Login..." : "Approve & Create Agent"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* REJECT AGENT MODAL */}
      <Modal
        open={Boolean(rejectAgent)}
        onClose={() => !submitting && setRejectAgent(null)}
        title="Reject Agent Request"
        description={rejectAgent ? `Reject ${rejectAgent.referenceNo} (${rejectAgent.agencyName})` : ""}
      >
        <form onSubmit={submitRejectAgent} className="space-y-4">
          {actionError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{actionError}</div>
          )}
          <div>
            <Label>Rejection Reason *</Label>
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Region already covered / insufficient details"
              minLength={3}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectAgent(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting} className="bg-red-600 hover:bg-red-700 text-white">
              <XCircle className="h-3.5 w-3.5" /> {submitting ? "Rejecting..." : "Confirm Reject"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* SUPER ADMIN SINGLE DELETE STUDENT MODAL */}
      {strictSuperAdmin && (
        <Modal
          open={Boolean(deleteStudent)}
          onClose={() => !submitting && setDeleteStudent(null)}
          title="Delete Student Registration"
          description="Permanently removes this website registration inquiry and logs a snapshot in Audit Logs."
        >
          {deleteStudent && (
            <div className="space-y-4 text-xs">
              {actionError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}
              <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 space-y-1 text-red-950">
                <p className="font-bold text-red-800 uppercase text-[11px]">Confirm Permanent Deletion</p>
                <p><strong>Ref ID:</strong> <span className="font-mono font-semibold">{deleteStudent.referenceNo}</span></p>
                <p><strong>Student Name:</strong> {deleteStudent.fullName}</p>
                <p><strong>Phone:</strong> {deleteStudent.phone}</p>
                <p><strong>Status:</strong> {deleteStudent.approvalStatus}</p>
              </div>
              {deleteStudent.approvalStatus === "APPROVED" && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                  <strong>Note:</strong> Deleting this registration inquiry will{" "}
                  <strong>only remove the inquiry entry</strong> and keep the enrolled Student
                  record in <code>/students</code> intact.
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDeleteStudent(null)} disabled={submitting}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={confirmDeleteStudent}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  {submitting ? (
                    <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting...</>
                  ) : (
                    <><Trash2 className="h-3.5 w-3.5" /> Delete Registration</>
                  )}
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* SUPER ADMIN SINGLE DELETE AGENT MODAL */}
      {strictSuperAdmin && (
        <Modal
          open={Boolean(deleteAgent)}
          onClose={() => !submitting && setDeleteAgent(null)}
          title="Delete Agent Registration"
          description="Permanently removes this agent partner enquiry and logs a snapshot in Audit Logs."
        >
          {deleteAgent && (
            <div className="space-y-4 text-xs">
              {actionError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}
              <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 space-y-1 text-red-950">
                <p className="font-bold text-red-800 uppercase text-[11px]">Confirm Permanent Deletion</p>
                <p><strong>Ref ID:</strong> <span className="font-mono font-semibold">{deleteAgent.referenceNo}</span></p>
                <p><strong>Agent Name:</strong> {deleteAgent.fullName} ({deleteAgent.agencyName})</p>
                <p><strong>Phone:</strong> {deleteAgent.phone}</p>
                <p><strong>Status:</strong> {deleteAgent.status}</p>
              </div>
              {deleteAgent.status === "APPROVED" && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                  <strong>Note:</strong> Deleting this registration inquiry will{" "}
                  <strong>only remove the inquiry entry</strong> and keep the active Agent login
                  in <code>/agents</code> intact.
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDeleteAgent(null)} disabled={submitting}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={confirmDeleteAgent}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  {submitting ? (
                    <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting...</>
                  ) : (
                    <><Trash2 className="h-3.5 w-3.5" /> Delete Registration</>
                  )}
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* SUPER ADMIN BULK DELETE MODAL */}
      {strictSuperAdmin && (
        <Modal
          open={bulkDeleteOpen}
          onClose={() => !submitting && setBulkDeleteOpen(false)}
          title={`Delete Selected ${tab === "students" ? "Student" : "Agent"} Registrations`}
          description="Removes all selected unwanted/test entries in one atomic transaction and records them in Audit Logs."
        >
          <div className="space-y-4 text-xs">
            {actionError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}
            <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-red-950">
              Are you sure you want to permanently delete{" "}
              <strong>{activeSelectedIds.length}</strong> selected{" "}
              {tab === "students" ? "student" : "agent"} registration(s)?
            </div>
            {selectedApprovedCount > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                <strong>Note:</strong> {selectedApprovedCount} selected row(s) are{" "}
                <strong>APPROVED</strong>. Deleting them will only remove the inquiry entry
                and keep the enrolled {tab === "students" ? "Student" : "Agent"} record(s)
                intact.
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setBulkDeleteOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={confirmBulkDelete}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {submitting ? (
                  <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting...</>
                ) : (
                  <><Trash2 className="h-3.5 w-3.5" /> Confirm Delete ({activeSelectedIds.length})</>
                )}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function rowToSafe(s: StudentRegRow): StudentRegRow {
  return s;
}
