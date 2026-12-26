"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  CalendarCheck2,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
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
  StatCard,
  TableSkeleton,
} from "@/components/states/states";

type SessionStatusValue = "CURRENT" | "UPCOMING" | "COMPLETED" | "ARCHIVED";

interface SessionItem {
  id: string;
  collegeId: string | null;
  label: string;
  startDate: string;
  endDate: string;
  status: SessionStatusValue;
  isCurrent: boolean;
  admissionsOpen: boolean;
  admissionStartDate: string | null;
  admissionEndDate: string | null;
  notes: string | null;
  isActive: boolean;
  college: { id: string; name: string; code: string } | null;
  _count?: {
    students: number;
    feeStructures: number;
    applications: number;
    exams: number;
  };
}

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

interface SessionSummary {
  currentLabel: string;
  currentLabels: string[];
  admissionsOpenLabels: string[];
  totalSessions: number;
  studentsInCurrentSession: number;
}

function formatIndianDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

function toInputDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

const STATUS_BADGE: Record<
  SessionStatusValue,
  { label: string; variant: "success" | "info" | "muted" | "default" }
> = {
  CURRENT: { label: "Current", variant: "success" },
  UPCOMING: { label: "Upcoming", variant: "info" },
  COMPLETED: { label: "Completed", variant: "muted" },
  ARCHIVED: { label: "Archived", variant: "muted" },
};

export function SessionsClient({
  isSuperAdmin,
  canWrite,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
}) {
  const [items, setItems] = React.useState<SessionItem[]>([]);
  const [summary, setSummary] = React.useState<SessionSummary>({
    currentLabel: "—",
    currentLabels: [],
    admissionsOpenLabels: [],
    totalSessions: 0,
    studentsInCurrentSession: 0,
  });
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [scopeFilter, setScopeFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Add / Edit Modal
  const [modalMode, setModalMode] = React.useState<"create" | "edit" | null>(null);
  const [editingSession, setEditingSession] = React.useState<SessionItem | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [modalError, setModalError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    scope: "GLOBAL",
    label: "",
    startDate: "",
    endDate: "",
    status: "UPCOMING" as SessionStatusValue,
    admissionsOpen: false,
    admissionStartDate: "",
    admissionEndDate: "",
    notes: "",
  });

  // Delete / Archive Modal
  const [deleteTarget, setDeleteTarget] = React.useState<SessionItem | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(scopeFilter === "GLOBAL"
          ? { scope: "GLOBAL" }
          : scopeFilter
            ? { collegeId: scopeFilter }
            : {}),
      });
      const res = await fetch(`/api/sessions?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load academic sessions.");
        return;
      }
      setItems(json.data ?? []);
      if (json.summary) setSummary(json.summary);
    } catch {
      setError("Network error while loading academic sessions.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, scopeFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 160);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (!isSuperAdmin) return;
    fetch("/api/colleges?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setColleges(j.data ?? []))
      .catch(() => undefined);
  }, [isSuperAdmin]);

  function openCreateModal() {
    setModalError(null);
    setEditingSession(null);
    setForm({
      scope: "GLOBAL",
      label: "2027-28",
      startDate: "2027-07-01",
      endDate: "2028-06-30",
      status: "UPCOMING",
      admissionsOpen: true,
      admissionStartDate: "",
      admissionEndDate: "",
      notes: "",
    });
    setModalMode("create");
  }

  function openEditModal(s: SessionItem) {
    setModalError(null);
    setEditingSession(s);
    setForm({
      scope: s.collegeId ?? "GLOBAL",
      label: s.label,
      startDate: toInputDate(s.startDate),
      endDate: toInputDate(s.endDate),
      status: s.status,
      admissionsOpen: s.admissionsOpen,
      admissionStartDate: toInputDate(s.admissionStartDate),
      admissionEndDate: toInputDate(s.admissionEndDate),
      notes: s.notes ?? "",
    });
    setModalMode("edit");
  }

  async function handleSaveSession(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);
    if (form.endDate <= form.startDate) {
      setModalError("End date must be after start date.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        collegeId: isSuperAdmin
          ? form.scope === "GLOBAL"
            ? null
            : form.scope
          : undefined,
        label: form.label.trim(),
        startDate: form.startDate,
        endDate: form.endDate,
        status: form.status,
        isCurrent: form.status === "CURRENT",
        admissionsOpen: form.admissionsOpen,
        admissionStartDate: form.admissionStartDate || null,
        admissionEndDate: form.admissionEndDate || null,
        notes: form.notes.trim() || null,
      };
      const url =
        modalMode === "edit" && editingSession
          ? `/api/sessions/${editingSession.id}`
          : "/api/sessions";
      const method = modalMode === "edit" ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not save academic session.";
        setModalError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        modalMode === "edit"
          ? `Updated session "${form.label.trim()}".`
          : `Created session "${form.label.trim()}".`
      );
      setModalMode(null);
      setEditingSession(null);
      await load();
    } catch {
      setModalError("Network error while saving session.");
      toast.error("Network error while saving session.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetCurrent(s: SessionItem) {
    setTogglingId(s.id);
    try {
      const res = await fetch(`/api/sessions/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CURRENT", isCurrent: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to set current session.");
        return;
      }
      toast.success(
        `${s.label} is now the Current running session${
          s.college ? ` (${s.college.name})` : " (All Affiliated Colleges)"
        }.`
      );
      await load();
    } catch {
      toast.error("Network error.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleToggleAdmissions(s: SessionItem) {
    const nextVal = !s.admissionsOpen;
    setTogglingId(s.id);
    try {
      const res = await fetch(`/api/sessions/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admissionsOpen: nextVal }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to update admission status.");
        return;
      }
      toast.success(
        `Admissions ${nextVal ? "OPENED" : "CLOSED"} for ${s.label}.`
      );
      await load();
    } catch {
      toast.error("Network error.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleArchiveSession(s: SessionItem) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/sessions/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ARCHIVED", isCurrent: false, admissionsOpen: false }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not archive session.");
        return;
      }
      toast.success(`Session "${s.label}" archived safely.`);
      setDeleteTarget(null);
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/sessions/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not delete session.";
        setDeleteError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Deleted session "${deleteTarget.label}".`);
      setDeleteTarget(null);
      await load();
    } catch {
      setDeleteError("Network error while deleting session.");
    } finally {
      setSubmitting(false);
    }
  }

  const deleteLinkedTotal = deleteTarget
    ? (deleteTarget._count?.students ?? 0) +
      (deleteTarget._count?.feeStructures ?? 0) +
      (deleteTarget._count?.applications ?? 0) +
      (deleteTarget._count?.exams ?? 0)
    : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Academic Sessions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage global multi-college academic years, lifecycle status, and independent admission windows.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/students/promote">
            <Button variant="outline" className="border-emerald-300 text-emerald-800 hover:bg-emerald-50">
              <ArrowUpRight className="h-4 w-4" /> Promote Students
            </Button>
          </Link>
          {canWrite && (
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" /> Add Session
            </Button>
          )}
        </div>
      </div>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Current Running Session"
          value={summary.currentLabels.length > 0 ? summary.currentLabels.join(", ") : "Not Set"}
          hint="Active academic year"
          icon={<CalendarCheck2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Admissions Open For"
          value={
            summary.admissionsOpenLabels.length > 0
              ? summary.admissionsOpenLabels.join(", ")
              : "None"
          }
          hint="Accepting new admissions"
          icon={<CalendarClock className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Total Sessions"
          value={summary.totalSessions}
          hint="Global & college-specific"
          icon={<CalendarRange className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          label="Students in Current Session"
          value={summary.studentsInCurrentSession}
          hint="Enrolled in running session(s)"
          icon={<Users className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* Main Sessions Card */}
      <Card>
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search session label (e.g. 2026-27)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="lg:w-44"
          >
            <option value="">All Statuses</option>
            <option value="CURRENT">Current</option>
            <option value="UPCOMING">Upcoming</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          {isSuperAdmin && (
            <Select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="lg:w-64"
            >
              <option value="">All Scopes (Global + Overrides)</option>
              <option value="GLOBAL">Global Only (All Colleges)</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={7} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No academic sessions found"
            description="Create a Global academic session so all affiliated colleges share the same admission cycle."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Session</th>
                  <th className="px-5 py-3 font-medium">Applies To / Scope</th>
                  <th className="px-5 py-3 font-medium">Duration</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Admissions</th>
                  <th className="px-5 py-3 font-medium text-center">Usage Summary</th>
                  {isSuperAdmin && (
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {items.map((s) => {
                  const statusMeta = STATUS_BADGE[s.status] ?? STATUS_BADGE.UPCOMING;
                  const studentCount = s._count?.students ?? 0;
                  const feeCount = s._count?.feeStructures ?? 0;
                  const isBusy = togglingId === s.id;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-sm font-bold text-slate-900">{s.label}</p>
                        {s.notes && (
                          <p className="mt-0.5 max-w-[180px] truncate text-[11px] text-slate-400">
                            {s.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        {s.college ? (
                          <div>
                            <p className="font-semibold text-slate-900">{s.college.name}</p>
                            <Badge variant="info" className="mt-0.5">
                              {s.college.code}
                            </Badge>
                          </div>
                        ) : (
                          <Badge variant="success" className="gap-1">
                            <Globe className="h-3 w-3" /> All Affiliated Colleges (Global)
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-slate-700">
                        <p className="font-medium">
                          {formatIndianDate(s.startDate)} – {formatIndianDate(s.endDate)}
                        </p>
                        {(s.admissionStartDate || s.admissionEndDate) && (
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            Adm Window: {formatIndianDate(s.admissionStartDate)} –{" "}
                            {formatIndianDate(s.admissionEndDate)}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={statusMeta.variant}
                          className={
                            s.status === "ARCHIVED"
                              ? "bg-slate-200 text-slate-700 border-slate-300"
                              : undefined
                          }
                        >
                          {statusMeta.label}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        {isSuperAdmin ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleAdmissions(s)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                              s.admissionsOpen
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                            }`}
                            title="Click to toggle Admissions Open / Closed"
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                s.admissionsOpen ? "bg-emerald-600" : "bg-slate-400"
                              }`}
                            />
                            {isBusy ? "..." : s.admissionsOpen ? "Open" : "Closed"}
                          </button>
                        ) : (
                          <Badge variant={s.admissionsOpen ? "success" : "muted"}>
                            {s.admissionsOpen ? "Open" : "Closed"}
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 text-[11px]">
                          <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">
                            {studentCount} {studentCount === 1 ? "Student" : "Students"}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            {feeCount} {feeCount === 1 ? "Fee Plan" : "Fee Plans"}
                          </span>
                        </div>
                      </td>
                      {isSuperAdmin && (
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditModal(s)}
                              title="Edit Session / Scope / Status"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                            {s.status !== "CURRENT" && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => handleSetCurrent(s)}
                                className="border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Set Current
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(s);
                              }}
                              className="border-red-200 text-red-700 hover:bg-red-50"
                              title="Delete or Archive Session"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </Button>
                          </div>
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

      {/* Add / Edit Academic Session Modal */}
      <Modal
        open={modalMode !== null}
        onClose={() => !submitting && setModalMode(null)}
        title={
          modalMode === "edit"
            ? `Edit Academic Session — ${editingSession?.label ?? ""}`
            : "Add Academic Session"
        }
        description="Global sessions automatically apply to all affiliated colleges across Admissions, Students, Fees & Exams."
        size="lg"
      >
        <form onSubmit={handleSaveSession} className="space-y-4">
          {modalError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{modalError}</span>
            </div>
          )}

          {isSuperAdmin && (
            <div>
              <Label htmlFor="s-scope">Applies To (Scope)</Label>
              <Select
                id="s-scope"
                value={form.scope}
                onChange={(e) => setForm({ ...form, scope: e.target.value })}
              >
                <option value="GLOBAL">
                  All Affiliated Colleges (Global — Recommended)
                </option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    College Override: {c.name} ({c.code})
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-[11px] text-slate-500">
                Choose Global so you don&apos;t need to recreate the same academic year for every college.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="s-label">Session Label *</Label>
              <Input
                id="s-label"
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="e.g. 2026-27"
                required
              />
            </div>
            <div>
              <Label htmlFor="s-status">Lifecycle Status *</Label>
              <Select
                id="s-status"
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as SessionStatusValue })
                }
              >
                <option value="CURRENT">Current (Running Academic Year)</option>
                <option value="UPCOMING">Upcoming (Next Academic Year)</option>
                <option value="COMPLETED">Completed (Past Academic Year)</option>
                <option value="ARCHIVED">Archived (Closed Record)</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="s-start">Start Date *</Label>
              <Input
                id="s-start"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="s-end">End Date *</Label>
              <Input
                id="s-end"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-3">
            <label className="flex items-center gap-2.5 text-xs font-semibold text-blue-950 cursor-pointer">
              <input
                type="checkbox"
                checked={form.admissionsOpen}
                onChange={(e) =>
                  setForm({ ...form, admissionsOpen: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>
                Admissions Open (independent toggle — you can keep 2026-27 Current while opening admissions for 2027-28)
              </span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="s-adm-start" className="text-[11px]">
                  Admission Window Start (optional)
                </Label>
                <Input
                  id="s-adm-start"
                  type="date"
                  value={form.admissionStartDate}
                  onChange={(e) =>
                    setForm({ ...form, admissionStartDate: e.target.value })
                  }
                />
              </div>
              <div>
                <Label htmlFor="s-adm-end" className="text-[11px]">
                  Admission Window End (optional)
                </Label>
                <Input
                  id="s-adm-end"
                  type="date"
                  value={form.admissionEndDate}
                  onChange={(e) =>
                    setForm({ ...form, admissionEndDate: e.target.value })
                  }
                />
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="s-notes">Notes (optional)</Label>
            <Input
              id="s-notes"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="e.g. Applies to Nursing, Physiotherapy & Allied Health batches"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setModalMode(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                </>
              ) : modalMode === "edit" ? (
                "Save Changes"
              ) : (
                "Create Session"
              )}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Safe Delete / Archive Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !submitting && setDeleteTarget(null)}
        title={
          deleteLinkedTotal > 0
            ? "Session Linked to Records — Archive Recommended"
            : "Delete Academic Session"
        }
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            {deleteError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            {deleteLinkedTotal > 0 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 space-y-1.5">
                <p className="font-bold">
                  &ldquo;{deleteTarget.label}&rdquo; cannot be deleted because it has linked ERP records:
                </p>
                <p>
                  Students: <strong>{deleteTarget._count?.students ?? 0}</strong> &middot;
                  Fee Plans: <strong>{deleteTarget._count?.feeStructures ?? 0}</strong> &middot;
                  Applications: <strong>{deleteTarget._count?.applications ?? 0}</strong> &middot;
                  Exams: <strong>{deleteTarget._count?.exams ?? 0}</strong>
                </p>
                <p className="text-[11px] text-amber-800">
                  Archive this session instead to keep all enrolled student and financial records 100% safe.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-red-950">
                Are you sure you want to permanently delete{" "}
                <strong>{deleteTarget.label}</strong> (
                {deleteTarget.college
                  ? `${deleteTarget.college.name} - ${deleteTarget.college.code}`
                  : "All Affiliated Colleges (Global)"}
                )?
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              {deleteLinkedTotal > 0 ? (
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleArchiveSession(deleteTarget)}
                  className="bg-amber-600 hover:bg-amber-700 text-white"
                >
                  <Archive className="h-3.5 w-3.5" />
                  {submitting ? "Archiving..." : "Archive Session"}
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmDelete}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {submitting ? "Deleting..." : "Confirm Delete"}
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
