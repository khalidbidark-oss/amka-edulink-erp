"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Eye,
  FileWarning,
  GraduationCap,
  Loader2,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";
import { StudentFormModal } from "@/components/modules/students/student-form-modal";
import { Student360Modal } from "@/components/modules/students/student-360-modal";
import {
  AcademicCascadeSelector,
  type AcademicCascadeValue,
} from "@/components/shared/AcademicCascadeSelector";
import { formatDate } from "@/lib/utils";
import type { StudentStatus, UserRole } from "@prisma/client";

interface StudentRow {
  id: string;
  collegeId: string;
  courseId: string;
  sessionId: string;
  agentId: string | null;
  enrollmentNo: string;
  rollNo: string | null;
  fullName: string;
  email: string;
  phone: string;
  aadhaarMasked: string;
  whatsappOptIn: boolean;
  currentYear?: number;
  currentSemester?: string | null;
  status: StudentStatus;
  admittedAt: string;
  photoUrl: string | null;
  docsSummary: {
    submittedOriginalCount: number;
    requiredOriginalCount: number;
    verifiedScansCount: number;
    totalScansCount: number;
  };
  college: { id: string; code: string; name: string };
  course: { id: string; code: string; name: string };
  session: { id: string; label: string };
  agent: { id: string; agentCode: string; agencyName: string } | null;
}

interface StudentSummaryKpis {
  totalEnrolled: number;
  activeStudents: number;
  pendingOriginalDocs: number;
  graduatedWithdrawn: number;
}

interface LinkedCounts {
  paidPayments: number;
  totalFeePlans: number;
  activeHostel: number;
  activeTransport: number;
  documents: number;
  hasApplication: boolean;
}

const STATUS_BADGE_MAP: Record<
  StudentStatus,
  "success" | "warning" | "danger" | "info" | "muted"
> = {
  ACTIVE: "success",
  INACTIVE: "muted",
  ON_HOLD: "warning",
  WITHDRAWN: "danger",
  GRADUATED: "info",
  SUSPENDED: "danger",
  DROPPED: "danger",
};

const STATUS_LABELS: Record<StudentStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  ON_HOLD: "On Hold",
  WITHDRAWN: "Withdrawn / TC",
  GRADUATED: "Graduated",
  SUSPENDED: "Suspended",
  DROPPED: "Dropped",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "ST";
}

function StudentAvatar({ name, url }: { name: string; url: string | null }) {
  const [imgErr, setImgErr] = React.useState(false);
  if (url && !imgErr) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={name}
        onError={() => setImgErr(true)}
        className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100"
      />
    );
  }
  return (
    <div className="h-9 w-9 rounded-full bg-blue-50 border border-blue-200 text-blue-800 font-bold text-xs flex items-center justify-center shrink-0">
      {initials(name)}
    </div>
  );
}

export function StudentsClient({
  role,
  isSuperAdmin,
  canEdit,
  canExport,
  colleges,
  courses,
  sessions,
  agents,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canEdit: boolean;
  canExport: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{ id: string; name: string; code: string; collegeId: string }>;
  sessions: Array<{ id: string; label: string; collegeId: string | null }>;
  agents: Array<{ id: string; agentCode: string; agencyName: string }>;
}) {
  const [items, setItems] = React.useState<StudentRow[]>([]);
  const [summary, setSummary] = React.useState<StudentSummaryKpis>({
    totalEnrolled: 0,
    activeStudents: 0,
    pendingOriginalDocs: 0,
    graduatedWithdrawn: 0,
  });

  // Filters
  const [search, setSearch] = React.useState("");
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [courseFilter, setCourseFilter] = React.useState("");
  const [sessionFilter, setSessionFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [agentFilter, setAgentFilter] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Selection for Super Admin bulk delete
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  // Modals
  const [viewStudentId, setViewStudentId] = React.useState<string | null>(null);
  const [formState, setFormState] = React.useState<{
    open: boolean;
    mode: "create" | "edit";
    studentId: string | null;
  }>({ open: false, mode: "create", studentId: null });

  // Safe Delete Modal (Super Admin only)
  const [deleteTarget, setDeleteTarget] = React.useState<StudentRow | null>(null);
  const [deleteCounts, setDeleteCounts] = React.useState<LinkedCounts | null>(null);
  const [loadingDeleteCounts, setLoadingDeleteCounts] = React.useState(false);
  const [deleteMode, setDeleteMode] = React.useState<
    "permanent" | "deactivate" | "force_delete"
  >("permanent");
  const [deleteReason, setDeleteReason] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);

  // Bulk Delete Modal (Super Admin only)
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkForce, setBulkForce] = React.useState(false);
  const [bulkReason, setBulkReason] = React.useState("");
  const [bulkDeleting, setBulkDeleting] = React.useState(false);

  // Assign / Transfer College Modal (Super Admin only)
  const [assignTarget, setAssignTarget] = React.useState<StudentRow | null>(null);
  const [assignCascade, setAssignCascade] = React.useState<AcademicCascadeValue>({
    collegeId: "",
    sessionId: "",
    courseId: "",
    department: "",
    year: "1",
    subjectId: "",
  });
  const [assignRemarks, setAssignRemarks] = React.useState("");
  const [assignSaving, setAssignSaving] = React.useState(false);

  async function submitAssignCollege(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTarget || !assignCascade.collegeId || !assignCascade.courseId) {
      return void toast.error("Please select target College and Course.");
    }
    setAssignSaving(true);
    try {
      const res = await fetch(`/api/students/${assignTarget.id}/assign-college`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: assignCascade.collegeId,
          courseId: assignCascade.courseId,
          sessionId: assignCascade.sessionId || undefined,
          remarks: assignRemarks.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "College assignment failed.");
      toast.success(json.message || "College assigned!");
      setAssignTarget(null);
      await load();
    } finally {
      setAssignSaving(false);
    }
  }

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "12",
        ...(search ? { search } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
        ...(courseFilter ? { courseId: courseFilter } : {}),
        ...(sessionFilter ? { sessionId: sessionFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(agentFilter ? { agentId: agentFilter } : {}),
      });
      const res = await fetch(`/api/students?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load students");
        setLoading(false);
        return;
      }
      setItems(json.data ?? []);
      if (json.summary) setSummary(json.summary);
      setTotal(json.pagination?.total ?? 0);
      setTotalPages(json.pagination?.totalPages ?? 1);
      setSelectedIds(new Set());
    } catch {
      setError("Network error while loading students.");
    } finally {
      setLoading(false);
    }
  }, [page, search, collegeFilter, courseFilter, sessionFilter, statusFilter, agentFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const filterCourses = React.useMemo(() => {
    const list = courses.filter((c) => !collegeFilter || c.collegeId === collegeFilter);
    const seen = new Set<string>();
    return list.filter((c) => {
      const key = (c.code || c.name).trim().toUpperCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [courses, collegeFilter]);

  const filterSessions = React.useMemo(
    () =>
      sessions.filter(
        (s) => !collegeFilter || !s.collegeId || s.collegeId === collegeFilter
      ),
    [sessions, collegeFilter]
  );

  const exportUrl = React.useMemo(() => {
    const qs = new URLSearchParams({
      ...(search ? { search } : {}),
      ...(collegeFilter ? { collegeId: collegeFilter } : {}),
      ...(courseFilter ? { courseId: courseFilter } : {}),
      ...(sessionFilter ? { sessionId: sessionFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(agentFilter ? { agentId: agentFilter } : {}),
    });
    const str = qs.toString();
    return `/api/exports/students${str ? `?${str}` : ""}`;
  }, [search, collegeFilter, courseFilter, sessionFilter, statusFilter, agentFilter]);

  const hasActiveFilters = Boolean(
    search ||
      collegeFilter ||
      courseFilter ||
      sessionFilter ||
      statusFilter ||
      agentFilter
  );

  function resetFilters() {
    setSearch("");
    setCollegeFilter("");
    setCourseFilter("");
    setSessionFilter("");
    setStatusFilter("");
    setAgentFilter("");
    setPage(1);
  }

  const allSelectedOnPage =
    items.length > 0 && items.every((row) => selectedIds.has(row.id));

  function toggleSelectAll() {
    if (allSelectedOnPage) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((r) => r.id)));
    }
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function openDeleteModal(student: StudentRow) {
    setDeleteTarget(student);
    setDeleteCounts(null);
    setDeleteReason("");
    setDeleteMode("permanent");
    setLoadingDeleteCounts(true);
    try {
      const res = await fetch(`/api/students/${student.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && json.data?.linkedCounts) {
        const lc: LinkedCounts = json.data.linkedCounts;
        setDeleteCounts(lc);
        setDeleteMode(lc.paidPayments > 0 ? "deactivate" : "permanent");
      }
    } catch {
      // Fallback to showing modal without counts
    } finally {
      setLoadingDeleteCounts(false);
    }
  }

  async function confirmSingleDelete() {
    if (!deleteTarget) return;
    if (deleteMode === "force_delete" && deleteReason.trim().length < 3) {
      toast.error("Please enter a mandatory reason (min 3 characters) for Force Permanent Delete.");
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch(`/api/students/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: deleteMode,
          reason: deleteReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not delete student.");
        return;
      }
      toast.success(json.message || "Action completed.");
      setDeleteTarget(null);
      setDeleteCounts(null);
      setDeleteReason("");
      await load();
    } catch {
      toast.error("Network error while processing delete.");
    } finally {
      setDeleting(false);
    }
  }

  async function confirmBulkDelete() {
    if (selectedIds.size === 0) return;
    if (bulkForce && bulkReason.trim().length < 3) {
      toast.error("Please enter a mandatory reason for Force Bulk Delete.");
      return;
    }
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/students/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: Array.from(selectedIds),
          force: bulkForce,
          reason: bulkReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Bulk delete failed.");
        return;
      }
      toast.success(json.message || "Bulk delete completed.");
      setBulkOpen(false);
      setBulkForce(false);
      setBulkReason("");
      setSelectedIds(new Set());
      await load();
    } catch {
      toast.error("Network error during bulk delete.");
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Enrolled Students
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "AGENT"
              ? "Students enrolled strictly through your own referrals."
              : role === "STUDENT"
                ? "Your official enrollment profile and document status."
                : "360° student profiles, passport photos, original document verification, edits & direct enrollment."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href={exportUrl}>
              <Button variant="outline">
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          )}
          {(isSuperAdmin || role === "COLLEGE_ADMIN") && (
            <Link href="/students/promote">
              <Button variant="outline" className="border-emerald-300 text-emerald-800 hover:bg-emerald-50">
                <ArrowUpRight className="h-4 w-4" /> Promote Students
              </Button>
            </Link>
          )}
          {canEdit && role !== "STUDENT" && (
            <Button
              onClick={() =>
                setFormState({ open: true, mode: "create", studentId: null })
              }
            >
              <Plus className="h-4 w-4" /> Direct Enroll Student
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      {role !== "STUDENT" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card className="p-4 flex items-center justify-between border-slate-200/80">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Enrolled
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {summary.totalEnrolled}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <Users className="h-5 w-5" />
            </div>
          </Card>
          <Card className="p-4 flex items-center justify-between border-slate-200/80">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                Active Students
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                {summary.activeStudents}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <UserCheck className="h-5 w-5" />
            </div>
          </Card>
          <Card className="p-4 flex items-center justify-between border-slate-200/80">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                Pending Original Docs
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
                {summary.pendingOriginalDocs}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <FileWarning className="h-5 w-5" />
            </div>
          </Card>
          <Card className="p-4 flex items-center justify-between border-slate-200/80">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                Graduated / Withdrawn
              </p>
              <p className="mt-1 text-2xl font-bold text-indigo-700 tabular-nums">
                {summary.graduatedWithdrawn}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <GraduationCap className="h-5 w-5" />
            </div>
          </Card>
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        {role !== "STUDENT" && (
          <div className="border-b border-slate-100 p-4 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search enrollment no, name, phone, Aadhaar last 4..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>

            {colleges.length > 1 && (
              <Select
                value={collegeFilter}
                onChange={(e) => {
                  setCollegeFilter(e.target.value);
                  setCourseFilter("");
                  setSessionFilter("");
                  setPage(1);
                }}
                className="w-full sm:w-52"
              >
                <option value="">All Colleges</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            )}

            <Select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-48"
            >
              <option value="">All Courses</option>
              {filterCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>

            <Select
              value={sessionFilter}
              onChange={(e) => {
                setSessionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-44"
            >
              <option value="">All Sessions</option>
              {filterSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {!s.collegeId ? " (Global)" : ""}
                </option>
              ))}
            </Select>

            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-40"
            >
              <option value="">All Status</option>
              {(Object.keys(STATUS_LABELS) as StudentStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </Select>

            {agents.length > 0 && (
              <Select
                value={agentFilter}
                onChange={(e) => {
                  setAgentFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full sm:w-44"
              >
                <option value="">All Agents</option>
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.agentCode} — {ag.agencyName}
                  </option>
                ))}
              </Select>
            )}

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            )}

            {isSuperAdmin && selectedIds.size > 0 && (
              <Button
                variant="destructive"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  setBulkForce(false);
                  setBulkReason("");
                  setBulkOpen(true);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Selected (
                {selectedIds.size})
              </Button>
            )}
          </div>
        )}

        {loading ? (
          <TableSkeleton rows={6} cols={isSuperAdmin ? 8 : 7} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No enrolled students found"
            description="Confirm an approved admission or use Direct Enroll Student to add a student record."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  {isSuperAdmin && (
                    <th className="pl-4 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={allSelectedOnPage}
                        onChange={toggleSelectAll}
                        aria-label="Select all students on page"
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">
                    College / Course / Session
                  </th>
                  <th className="px-4 py-3 font-medium">Aadhaar</th>
                  <th className="px-4 py-3 font-medium">Agent / Docs</th>
                  <th className="px-4 py-3 font-medium">Admitted</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((s) => {
                  const allDocsDone =
                    s.docsSummary.submittedOriginalCount >=
                      s.docsSummary.requiredOriginalCount &&
                    s.docsSummary.requiredOriginalCount > 0;
                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        selectedIds.has(s.id) ? "bg-red-50/30" : ""
                      }`}
                    >
                      {isSuperAdmin && (
                        <td className="pl-4 pr-2 py-3.5 align-top">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(s.id)}
                            onChange={() => toggleRow(s.id)}
                            aria-label={`Select ${s.fullName}`}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 cursor-pointer mt-2"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3.5">
                        <div className="flex items-start gap-2.5">
                          <StudentAvatar name={s.fullName} url={s.photoUrl} />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {s.fullName}
                            </p>
                            <p className="text-[11px] font-mono text-blue-700 font-semibold">
                              {s.enrollmentNo}
                            </p>
                            <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                              <Phone className="h-3 w-3 text-slate-400" />{" "}
                              {s.phone}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-slate-800">
                            {s.college.name}
                          </span>
                          <Badge variant="info">{s.college.code}</Badge>
                        </div>
                        <p className="text-xs font-semibold text-blue-900 mt-0.5">
                          {s.course.name}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {s.currentYear
                            ? `${s.currentYear === 1 ? "1st" : s.currentYear === 2 ? "2nd" : s.currentYear === 3 ? "3rd" : `${s.currentYear}th`} Year · `
                            : ""}
                          Session: {s.session.label}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {s.aadhaarMasked}
                      </td>
                      <td className="px-4 py-3.5 text-xs space-y-1">
                        <div>
                          <Badge variant={allDocsDone ? "success" : "warning"}>
                            {s.docsSummary.submittedOriginalCount}/
                            {s.docsSummary.requiredOriginalCount} Orig Docs
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {s.docsSummary.totalScansCount} scan(s) ·{" "}
                          {s.agent ? (
                            <span className="text-amber-700 font-medium">
                              {s.agent.agentCode}
                            </span>
                          ) : (
                            "Direct"
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDate(s.admittedAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={STATUS_BADGE_MAP[s.status] ?? "muted"}>
                          {STATUS_LABELS[s.status] ?? s.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setViewStudentId(s.id)}
                          >
                            <Eye className="h-3.5 w-3.5" /> View 360°
                          </Button>
                          {canEdit && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setFormState({
                                  open: true,
                                  mode: "edit",
                                  studentId: s.id,
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                          )}
                          {isSuperAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setAssignTarget(s);
                                setAssignCascade({
                                  collegeId: "",
                                  sessionId: s.sessionId || "",
                                  courseId: "",
                                  department: "",
                                  year: "1",
                                  subjectId: "",
                                });
                                setAssignRemarks("");
                              }}
                              title="Assign or transfer student college (Super Admin)"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" /> Assign College
                            </Button>
                          )}
                          {isSuperAdmin && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Delete / Withdraw Student (Super Admin)"
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => openDeleteModal(s)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          onPageChange={setPage}
        />
      </Card>

      {/* Student 360° Profile Modal */}
      <Student360Modal
        studentId={viewStudentId}
        canEdit={canEdit}
        onClose={() => setViewStudentId(null)}
        onUpdated={load}
      />

      {/* Direct Enroll / Edit Student Modal */}
      <StudentFormModal
        open={formState.open}
        mode={formState.mode}
        studentId={formState.studentId}
        isSuperAdmin={isSuperAdmin}
        colleges={colleges}
        courses={courses}
        sessions={sessions}
        agents={agents}
        onClose={() =>
          setFormState({ open: false, mode: "create", studentId: null })
        }
        onSuccess={load}
      />

      {/* Super Admin Assign / Transfer College Modal */}
      <Modal
        open={Boolean(assignTarget)}
        onClose={() => !assignSaving && setAssignTarget(null)}
        title="Assign / Transfer Student College"
        description={
          assignTarget
            ? `Allocate ${assignTarget.fullName} (${assignTarget.enrollmentNo}) from ${assignTarget.college.name} to an Affiliated College.`
            : ""
        }
        size="md"
      >
        {assignTarget && (
          <form onSubmit={submitAssignCollege} className="space-y-4">
            <AcademicCascadeSelector
              value={assignCascade}
              onChange={setAssignCascade}
              showCollege={true}
              showSession={true}
              showCourse={true}
              requiredCollege={true}
              requiredCourse={true}
              gridClassName="grid grid-cols-1 gap-3"
            />
            <div>
              <Label>Allocation / Transfer Remarks (Optional)</Label>
              <Input
                value={assignRemarks}
                onChange={(e) => setAssignRemarks(e.target.value)}
                placeholder="e.g. Allocated by AMKA HQ"
                className="mt-1"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAssignTarget(null)}
                disabled={assignSaving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={assignSaving}>
                {assignSaving ? "Assigning..." : "Confirm College Assignment"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Super Admin Safe Delete / Withdraw Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete / Withdraw Enrolled Student"
        description="Checks linked fee receipts, hostel beds, and transport seats before deleting."
        size="md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                {deleteTarget.fullName} ({deleteTarget.enrollmentNo})
              </p>
              <p>
                {deleteTarget.college.name} · {deleteTarget.course.name}
              </p>
              <p>
                Phone: {deleteTarget.phone} · Status: {deleteTarget.status}
              </p>
            </div>

            {loadingDeleteCounts ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking linked fee,
                hostel &amp; transport records...
              </div>
            ) : deleteCounts ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                    <p className="text-slate-500">Paid Receipts</p>
                    <p
                      className={`font-bold text-sm mt-0.5 ${
                        deleteCounts.paidPayments > 0
                          ? "text-amber-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {deleteCounts.paidPayments}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                    <p className="text-slate-500">Fee Plans</p>
                    <p className="font-bold text-sm text-slate-800 mt-0.5">
                      {deleteCounts.totalFeePlans}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                    <p className="text-slate-500">Active Hostel</p>
                    <p className="font-bold text-sm text-slate-800 mt-0.5">
                      {deleteCounts.activeHostel}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                    <p className="text-slate-500">Active Bus</p>
                    <p className="font-bold text-sm text-slate-800 mt-0.5">
                      {deleteCounts.activeTransport}
                    </p>
                  </div>
                </div>

                {deleteCounts.paidPayments === 0 ? (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                    No paid fee receipts exist for this student. Safe to{" "}
                    <strong>permanently delete</strong> — any active hostel bed,
                    transport seat, and unpaid fee plans will be freed
                    automatically.
                  </p>
                ) : (
                  <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs">
                    <p className="font-semibold text-amber-900">
                      This student has {deleteCounts.paidPayments} paid fee
                      receipt(s). Choose how to proceed:
                    </p>
                    <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                      <input
                        type="radio"
                        name="delStudentMode"
                        checked={deleteMode === "deactivate"}
                        onChange={() => setDeleteMode("deactivate")}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>
                          Deactivate / Mark Withdrawn (Recommended)
                        </strong>{" "}
                        — Keeps paid receipts &amp; accounting ledger intact
                        while freeing hostel bed and transport seat.
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer text-red-800">
                      <input
                        type="radio"
                        name="delStudentMode"
                        checked={deleteMode === "force_delete"}
                        onChange={() => setDeleteMode("force_delete")}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>Force Permanent Delete</strong> — Permanently
                        removes this student, fee records, and linked receipts
                        (for test entries only). Mandatory reason required.
                      </span>
                    </label>
                  </div>
                )}
              </div>
            ) : null}

            <div>
              <Label>
                Reason{" "}
                {deleteMode === "force_delete"
                  ? "* (Required, min 3 chars)"
                  : "(optional, saved to Audit Logs)"}
              </Label>
              <Input
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder={
                  deleteMode === "force_delete"
                    ? "e.g., Test student cleanup"
                    : "e.g., Student withdrawn / Duplicate entry"
                }
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant={deleteMode === "deactivate" ? "secondary" : "destructive"}
                disabled={deleting || loadingDeleteCounts}
                onClick={confirmSingleDelete}
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Processing...
                  </>
                ) : deleteMode === "deactivate" ? (
                  "Mark Withdrawn"
                ) : deleteMode === "force_delete" ? (
                  "Force Permanent Delete"
                ) : (
                  "Delete Permanently"
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Delete Modal (Super Admin only) */}
      <Modal
        open={bulkOpen}
        onClose={() => !bulkDeleting && setBulkOpen(false)}
        title={`Bulk Delete ${selectedIds.size} Student(s)`}
        description="Removes unpaid/test students and cleans up hostel beds & transport seats."
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            By default, students who have <strong>paid fee receipts</strong>{" "}
            are safely skipped so live financial books remain intact.
          </p>
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 cursor-pointer">
            <input
              type="checkbox"
              checked={bulkForce}
              onChange={(e) => setBulkForce(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <span>
              <strong>Force delete including students with paid receipts</strong>{" "}
              (use strictly for test/dummy entries). Requires a mandatory reason
              below.
            </span>
          </label>
          <div>
            <Label>Reason {bulkForce ? "* (Mandatory)" : "(optional)"}</Label>
            <Input
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              placeholder="e.g., Cleaning duplicate test student records"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={bulkDeleting}
              onClick={() => setBulkOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={bulkDeleting}
              onClick={confirmBulkDelete}
            >
              {bulkDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Deleting...
                </>
              ) : (
                `Delete ${selectedIds.size} Student(s)`
              )}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
