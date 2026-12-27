"use client";

import * as React from "react";
import {
  AlertTriangle,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Globe,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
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
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import {
  FACULTY_CATEGORY_LABELS,
  FACULTY_DEPARTMENTS,
  FACULTY_STATUS_LABELS,
  formatFacultyFullName,
} from "@/lib/faculty-constants";
import { FacultyFormModal } from "./faculty/faculty-form-modal";
import { Faculty360Modal } from "./faculty/faculty-360-modal";
import type { FacultyCategory, FacultyStatus, UserRole } from "@prisma/client";

interface FacultyRow {
  id: string;
  employeeCode: string;
  salutation: string | null;
  fullName: string;
  facultyCategory: FacultyCategory;
  designation: string;
  department: string;
  qualification: string | null;
  specialization: string | null;
  experienceYears: number | null;
  phone: string | null;
  email: string;
  showOnWebsite: boolean;
  displayOrder: number;
  status: FacultyStatus;
  photoUrl: string | null;
  hasLogin: boolean;
  college: { id: string; name: string; code: string } | null;
  user: { id: string; email: string; role: string } | null;
  facultyCourses: Array<{
    id: string;
    course: { id: string; name: string; code: string } | null;
    masterCourse: { id: string; name: string; code: string } | null;
  }>;
}

type CategoryTab = "ALL" | "TEACHING" | "EXTERNAL_VISITING" | "NON_TEACHING" | "WEBSITE";

function FacultyAvatar({ name, url }: { name: string; url: string | null }) {
  const [err, setErr] = React.useState(false);
  if (url && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={name}
        onError={() => setErr(true)}
        className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
      />
    );
  }
  const init = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "FC";
  return (
    <div className="h-9 w-9 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold text-xs flex items-center justify-center shrink-0">
      {init}
    </div>
  );
}

export function FacultyClient({
  isSuperAdmin,
  canManage,
  canExport,
  colleges,
  courses,
  masterCourses,
}: {
  isSuperAdmin: boolean;
  canManage: boolean;
  canExport: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{ id: string; name: string; code: string; collegeId: string; masterCourseId: string | null }>;
  masterCourses: Array<{ id: string; name: string; code: string }>;
}) {
  const [tab, setTab] = React.useState<CategoryTab>("ALL");
  const [items, setItems] = React.useState<FacultyRow[]>([]);
  const [summary, setSummary] = React.useState({
    total: 0,
    teaching: 0,
    visiting: 0,
    nonTeaching: 0,
    published: 0,
  });
  const [search, setSearch] = React.useState("");
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [departmentFilter, setDepartmentFilter] = React.useState("");
  const [courseFilter, setCourseFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [viewId, setViewId] = React.useState<string | null>(null);
  const [formState, setFormState] = React.useState<{
    open: boolean;
    mode: "create" | "edit";
    facultyId: string | null;
  }>({ open: false, mode: "create", facultyId: null });

  // Login modal (Super Admin only)
  const [loginTarget, setLoginTarget] = React.useState<FacultyRow | null>(null);
  const [loginEmail, setLoginEmail] = React.useState("");
  const [loginPassword, setLoginPassword] = React.useState("");
  const [loginRole, setLoginRole] = React.useState<UserRole>("TEACHER_STAFF");
  const [showPwd, setShowPwd] = React.useState(false);
  const [savingLogin, setSavingLogin] = React.useState(false);

  // Delete modals (Super Admin only)
  const [deleteTarget, setDeleteTarget] = React.useState<FacultyRow | null>(null);
  const [deleteMode, setDeleteMode] = React.useState<"permanent" | "deactivate" | "force_delete">("permanent");
  const [deleteReason, setDeleteReason] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkDeleting, setBulkDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        ...(tab === "TEACHING" || tab === "EXTERNAL_VISITING" || tab === "NON_TEACHING"
          ? { category: tab }
          : {}),
        ...(tab === "WEBSITE" ? { websiteOnly: "true" } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
        ...(departmentFilter ? { department: departmentFilter } : {}),
        ...(courseFilter ? { courseId: courseFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search ? { search } : {}),
      });
      const res = await fetch(`/api/faculty?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load faculty records.");
        return;
      }
      setItems(json.data ?? []);
      if (json.summary) setSummary(json.summary);
      setSelectedIds(new Set());
    } catch {
      setError("Network error while loading faculty.");
    } finally {
      setLoading(false);
    }
  }, [tab, collegeFilter, departmentFilter, courseFilter, statusFilter, search]);

  React.useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [load]);

  async function toggleWebsite(row: FacultyRow) {
    const next = !row.showOnWebsite;
    const res = await fetch(`/api/faculty/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showOnWebsite: next }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Could not update website visibility.");
      return;
    }
    toast.success(
      next
        ? `${row.fullName} is now VISIBLE on the public website!`
        : `${row.fullName} hidden from the public website.`
    );
    await load();
  }

  async function saveLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginTarget) return;
    setSavingLogin(true);
    try {
      const res = await fetch(`/api/faculty/${loginTarget.id}/create-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          role: loginRole,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save login.");
        return;
      }
      toast.success(json.message || "ERP Login saved!");
      setLoginTarget(null);
      setLoginPassword("");
      await load();
    } finally {
      setSavingLogin(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/faculty/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: deleteMode, reason: deleteReason.trim() || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.requiresForce) {
          setDeleteMode("deactivate");
        }
        toast.error(json.error || "Delete failed.");
        return;
      }
      toast.success(json.message || "Done.");
      setDeleteTarget(null);
      setDeleteReason("");
      await load();
    } finally {
      setDeleting(false);
    }
  }

  async function confirmBulkDelete() {
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/faculty/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Bulk delete failed.");
        return;
      }
      toast.success(json.message || "Bulk deleted.");
      setBulkOpen(false);
      await load();
    } finally {
      setBulkDeleting(false);
    }
  }

  const allChecked = items.length > 0 && items.every((r) => selectedIds.has(r.id));
  const exportQuery = collegeFilter && collegeFilter !== "COMMON" ? `?collegeId=${collegeFilter}` : "";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Faculty &amp; Staff Directory
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage teaching, visiting &amp; non-teaching staff — auto-synced with Timetable, Attendance, ID Cards, Payroll &amp; Public Website.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <a href={`/api/exports/faculty${exportQuery}`}>
                <Button variant="outline">
                  <FileSpreadsheet className="h-4 w-4" /> Roster Excel
                </Button>
              </a>
              <a href={`/api/pdf/faculty-roster${exportQuery}`} target="_blank" rel="noopener noreferrer">
                <Button variant="outline">
                  <FileText className="h-4 w-4" /> Roster PDF
                </Button>
              </a>
            </>
          )}
          {canManage && (
            <Button onClick={() => setFormState({ open: true, mode: "create", facultyId: null })}>
              <Plus className="h-4 w-4" /> Add Faculty / Staff
            </Button>
          )}
        </div>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card className="p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Total Staff</p><p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] font-semibold uppercase text-blue-700">Teaching</p><p className="mt-1 text-2xl font-bold text-blue-800">{summary.teaching}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] font-semibold uppercase text-indigo-700">External / Visiting</p><p className="mt-1 text-2xl font-bold text-indigo-800">{summary.visiting}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-600">Non-Teaching</p><p className="mt-1 text-2xl font-bold text-slate-800">{summary.nonTeaching}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] font-semibold uppercase text-emerald-700">On Website</p><p className="mt-1 text-2xl font-bold text-emerald-700">{summary.published}</p></Card>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { k: "ALL", label: `All (${summary.total})`, icon: Users },
            { k: "TEACHING", label: `Teaching (${summary.teaching})`, icon: UserCheck },
            { k: "EXTERNAL_VISITING", label: `Visiting (${summary.visiting})`, icon: Users },
            { k: "NON_TEACHING", label: `Non-Teaching (${summary.nonTeaching})`, icon: Users },
            { k: "WEBSITE", label: `Website Directory (${summary.published})`, icon: Globe },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.k;
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                active ? "bg-blue-900 text-white border-blue-900" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      <Card>
        {/* Filter Toolbar */}
        <div className="border-b border-slate-100 p-4 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search name, code, phone, qualification..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="w-52">
            <option value="">All Colleges</option>
            <option value="COMMON">Common / All Colleges</option>
            {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          </Select>
          <Select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} className="w-44">
            <option value="">All Departments</option>
            {FACULTY_DEPARTMENTS.filter((d) => d !== "Other (Custom)").map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </Select>
          <Select value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} className="w-44">
            <option value="">All Courses</option>
            {masterCourses.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36">
            <option value="">All Status</option>
            {(Object.keys(FACULTY_STATUS_LABELS) as FacultyStatus[]).map((s) => (
              <option key={s} value={s}>{FACULTY_STATUS_LABELS[s]}</option>
            ))}
          </Select>
          {isSuperAdmin && selectedIds.size > 0 && (
            <Button variant="destructive" size="sm" className="ml-auto" onClick={() => setBulkOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({selectedIds.size})
            </Button>
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={isSuperAdmin ? 8 : 7} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No faculty or staff found"
            description="Click '+ Add Faculty / Staff' to add teaching, visiting, or non-teaching staff."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  {isSuperAdmin && (
                    <th className="pl-4 pr-2 py-3 w-9">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={() =>
                          setSelectedIds(allChecked ? new Set() : new Set(items.map((r) => r.id)))
                        }
                        className="h-4 w-4 rounded cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="px-3 py-3">Faculty / Staff</th>
                  <th className="px-3 py-3">Category &amp; Role</th>
                  <th className="px-3 py-3">College &amp; Dept</th>
                  <th className="px-3 py-3">Qualification &amp; Exp</th>
                  <th className="px-3 py-3">Website</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    {isSuperAdmin && (
                      <td className="pl-4 pr-2 py-3 align-top">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(row.id)}
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(row.id)) next.delete(row.id);
                              else next.add(row.id);
                              return next;
                            })
                          }
                          className="h-4 w-4 rounded cursor-pointer mt-2"
                        />
                      </td>
                    )}
                    <td className="px-3 py-3">
                      <div className="flex items-start gap-2.5">
                        <FacultyAvatar name={row.fullName} url={row.photoUrl} />
                        <div>
                          <p className="font-semibold text-slate-900 text-sm">
                            {formatFacultyFullName(row.salutation, row.fullName)}
                          </p>
                          <p className="font-mono text-[11px] text-blue-700">{row.employeeCode}</p>
                          <p className="text-[11px] text-slate-500">{row.phone || row.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-800">{row.designation}</p>
                      <Badge variant={row.facultyCategory === "TEACHING" ? "info" : row.facultyCategory === "EXTERNAL_VISITING" ? "warning" : "muted"} className="mt-1">
                        {FACULTY_CATEGORY_LABELS[row.facultyCategory]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-800">{row.college ? row.college.name : "All Colleges (Common)"}</p>
                      <p className="text-[11px] text-slate-500">{row.department}</p>
                      {row.facultyCourses.length > 0 && (
                        <p className="text-[10px] text-blue-700 mt-0.5 line-clamp-1">
                          {row.facultyCourses.map((fc) => fc.course?.name ?? fc.masterCourse?.name).filter(Boolean).join(", ")}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-800">{row.qualification || "—"}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.experienceYears !== null ? `${row.experienceYears} yrs exp` : "—"}
                        {row.specialization ? ` · ${row.specialization}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {isSuperAdmin ? (
                        <button
                          type="button"
                          onClick={() => toggleWebsite(row)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border cursor-pointer ${
                            row.showOnWebsite
                              ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                              : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                          }`}
                        >
                          {row.showOnWebsite ? "Visible" : "Hidden"}
                        </button>
                      ) : (
                        <Badge variant={row.showOnWebsite ? "success" : "muted"}>
                          {row.showOnWebsite ? "Visible" : "Hidden"}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={row.status === "ACTIVE" ? "success" : row.status === "ON_LEAVE" ? "warning" : "danger"}>
                        {FACULTY_STATUS_LABELS[row.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button size="sm" variant="outline" onClick={() => setViewId(row.id)}>
                          <Eye className="h-3.5 w-3.5" /> 360°
                        </Button>
                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setFormState({ open: true, mode: "edit", facultyId: row.id })}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                        )}
                        {isSuperAdmin && (
                          <>
                            <Button
                              size="icon"
                              variant="ghost"
                              title={row.hasLogin ? "Manage ERP Login" : "Create ERP Login"}
                              onClick={() => {
                                setLoginTarget(row);
                                setLoginEmail(row.user?.email ?? row.email ?? "");
                                setLoginPassword("");
                                setLoginRole((row.user?.role as UserRole) || "TEACHER_STAFF");
                                setShowPwd(false);
                              }}
                            >
                              <KeyRound className={`h-4 w-4 ${row.hasLogin ? "text-emerald-600" : "text-slate-500"}`} />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50"
                              title="Delete Faculty"
                              onClick={() => {
                                setDeleteTarget(row);
                                setDeleteMode("permanent");
                                setDeleteReason("");
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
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
      </Card>

      {/* Add / Edit Faculty Modal */}
      <FacultyFormModal
        open={formState.open}
        mode={formState.mode}
        facultyId={formState.facultyId}
        isSuperAdmin={isSuperAdmin}
        colleges={colleges}
        courses={courses}
        masterCourses={masterCourses}
        onClose={() => setFormState({ open: false, mode: "create", facultyId: null })}
        onSuccess={load}
      />

      {/* 360° Profile Modal */}
      <Faculty360Modal
        facultyId={viewId}
        isSuperAdmin={isSuperAdmin}
        canManage={canManage}
        onClose={() => setViewId(null)}
        onUpdated={load}
      />

      {/* Super Admin Create / Reset ERP Login Modal */}
      <Modal
        open={Boolean(loginTarget)}
        onClose={() => !savingLogin && setLoginTarget(null)}
        title={loginTarget?.hasLogin ? "Reset / Manage ERP Login" : "Create ERP Login for Faculty"}
        description="Password is encrypted with AES-256-GCM and viewable anytime in Users & Roles."
        size="md"
      >
        <form onSubmit={saveLogin} autoComplete="off" className="space-y-4">
          <div>
            <Label>Login Email *</Label>
            <Input name="new_fac_login_email" autoComplete="off" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} required />
          </div>
          <div>
            <Label>Role *</Label>
            <Select value={loginRole} onChange={(e) => setLoginRole(e.target.value as UserRole)}>
              <option value="TEACHER_STAFF">Teacher / Faculty Staff</option>
              <option value="LIBRARIAN">Librarian</option>
              <option value="HOSTEL_TRANSPORT_MANAGER">Hostel &amp; Transport Manager</option>
              <option value="ACCOUNTANT">Accountant</option>
              <option value="ADMISSION_STAFF">Admission Handler</option>
              <option value="COLLEGE_ADMIN">College Admin</option>
            </Select>
          </div>
          <div>
            <Label>{loginTarget?.hasLogin ? "New Password *" : "Temporary Password *"}</Label>
            <div className="relative">
              <Input
                name="new_fac_login_pwd"
                autoComplete="new-password"
                type={showPwd ? "text" : "password"}
                minLength={6}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={savingLogin} onClick={() => setLoginTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={savingLogin}>
              {savingLogin ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...</> : "Save Login"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Modal (Super Admin only) */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete / Deactivate Faculty"
        size="md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                {formatFacultyFullName(deleteTarget.salutation, deleteTarget.fullName)} ({deleteTarget.employeeCode})
              </p>
              <p className="mt-1">{deleteTarget.designation} · {deleteTarget.department}</p>
            </div>
            <div className="space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" checked={deleteMode === "deactivate"} onChange={() => setDeleteMode("deactivate")} className="mt-0.5" />
                <span><strong>Deactivate / Mark Inactive (Recommended)</strong> — hides from website &amp; keeps payroll/timetable history safe.</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" checked={deleteMode === "permanent"} onChange={() => setDeleteMode("permanent")} className="mt-0.5" />
                <span><strong>Permanent Delete</strong> (if no payroll/timetable history exists).</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer text-red-700">
                <input type="radio" checked={deleteMode === "force_delete"} onChange={() => setDeleteMode("force_delete")} className="mt-0.5" />
                <span><strong>Force Permanent Delete</strong> (requires reason below).</span>
              </label>
            </div>
            <div>
              <Label>Reason {deleteMode === "force_delete" ? "* (Mandatory)" : "(optional)"}</Label>
              <Input value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g., Duplicate / test entry" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button>
              <Button variant={deleteMode === "deactivate" ? "secondary" : "destructive"} disabled={deleting} onClick={confirmDelete}>
                {deleting ? "Processing..." : deleteMode === "deactivate" ? "Deactivate" : "Confirm Delete"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Delete Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => !bulkDeleting && setBulkOpen(false)}
        title={`Bulk Delete ${selectedIds.size} Faculty Record(s)`}
        size="md"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600">Records with payroll, timetable, or attendance history are automatically skipped safely.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={bulkDeleting} onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={bulkDeleting} onClick={confirmBulkDelete}>
              {bulkDeleting ? "Deleting..." : `Delete ${selectedIds.size}`}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
