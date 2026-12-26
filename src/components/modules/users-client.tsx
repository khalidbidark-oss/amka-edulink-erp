"use client";

import * as React from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Power,
  Search,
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
import {
  COLLEGE_ADMIN_MANAGEABLE_ROLES,
  ROLE_BADGE_COLORS,
  ROLE_LABELS,
} from "@/lib/rbac";
import { cn, formatDateTime } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

interface UserRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  department: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  collegeId: string | null;
  hasStoredPassword: boolean;
  college: { id: string; name: string; code: string } | null;
}

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

interface CourseDeptRow {
  department: string;
  collegeId?: string;
  college?: { id: string };
}

const ALL_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "COLLEGE_ADMIN",
  ...COLLEGE_ADMIN_MANAGEABLE_ROLES,
];

const DEFAULT_DEPARTMENTS = [
  "Administration",
  "Admissions & Counselling",
  "Accounts & Finance",
  "Academics / Faculty",
  "Nursing",
  "Physiotherapy",
  "Allied Health Sciences",
  "Pharmacy",
  "Examination Cell",
  "Library",
  "Hostel & Transport",
  "Front Office / Reception",
  "IT & Media / Gallery",
  "HR & Payroll",
] as const;

const OTHER_DEPT_VALUE = "__OTHER_CUSTOM__";

function buildDepartmentOptions(
  courseDepts: CourseDeptRow[],
  selectedCollegeId: string,
  extraExisting?: string | null
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const d of DEFAULT_DEPARTMENTS) {
    const key = d.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(d);
    }
  }

  for (const row of courseDepts) {
    const colId = row.collegeId ?? row.college?.id ?? "";
    if (selectedCollegeId && colId && colId !== selectedCollegeId) continue;
    const trimmed = row.department?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }

  if (extraExisting?.trim()) {
    const key = extraExisting.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(extraExisting.trim());
    }
  }

  return out;
}

export function UsersClient({ currentUserId }: { currentUserId: string }) {
  const [items, setItems] = React.useState<UserRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [courseDepts, setCourseDepts] = React.useState<CourseDeptRow[]>([]);
  const [roleFilter, setRoleFilter] = React.useState("");
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // On-demand password reveal state (NEVER loaded in list response!)
  const [revealedPasswords, setRevealedPasswords] = React.useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // Create User modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [modalKey, setModalKey] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);
  const [emailUnlocked, setEmailUnlocked] = React.useState(false);
  const [pwdUnlocked, setPwdUnlocked] = React.useState(false);
  const [showTempPassword, setShowTempPassword] = React.useState(false);
  const [deptChoice, setDeptChoice] = React.useState("");
  const [customDept, setCustomDept] = React.useState("");
  const [form, setForm] = React.useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    role: "ADMISSION_STAFF" as UserRole,
    collegeId: "",
  });

  // Full Edit User modal state
  const [editTarget, setEditTarget] = React.useState<UserRow | null>(null);
  const [editKey, setEditKey] = React.useState(0);
  const [editForm, setEditForm] = React.useState({
    fullName: "",
    email: "",
    phone: "",
    role: "ADMISSION_STAFF" as UserRole,
    collegeId: "",
    isActive: true,
    newPassword: "",
  });
  const [editDeptChoice, setEditDeptChoice] = React.useState("");
  const [editCustomDept, setEditCustomDept] = React.useState("");
  const [editPwdUnlocked, setEditPwdUnlocked] = React.useState(false);
  const [showEditPwd, setShowEditPwd] = React.useState(false);
  const [editSaving, setEditSaving] = React.useState(false);

  const collegesRef = React.useRef<CollegeOption[]>(colleges);
  React.useEffect(() => {
    collegesRef.current = colleges;
  }, [colleges]);

  // Reset Create modal cleanly every time it opens (blocks browser autofill)
  React.useEffect(() => {
    if (modalOpen) {
      setEmailUnlocked(false);
      setPwdUnlocked(false);
      setShowTempPassword(false);
      setDeptChoice("");
      setCustomDept("");
      setForm({
        fullName: "",
        email: "",
        phone: "",
        password: "",
        role: "ADMISSION_STAFF",
        collegeId: collegesRef.current[0]?.id ?? "",
      });
      setModalKey((k) => k + 1);
    }
  }, [modalOpen]);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "12",
        ...(search ? { search } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
      });
      const res = await fetch(`/api/users?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load users");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
      setRevealedPasswords({});
    } catch {
      setError("Network error while loading users.");
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, collegeFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    fetch("/api/colleges?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setColleges(j.data ?? []))
      .catch(() => undefined);
    fetch("/api/courses?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setCourseDepts((j.data ?? []) as CourseDeptRow[]))
      .catch(() => undefined);
  }, []);

  const createDeptOptions = React.useMemo(
    () =>
      buildDepartmentOptions(
        courseDepts,
        form.role === "SUPER_ADMIN" || form.role === "AGENT" ? "" : form.collegeId
      ),
    [courseDepts, form.role, form.collegeId]
  );

  const editDeptOptions = React.useMemo(
    () =>
      buildDepartmentOptions(
        courseDepts,
        editForm.role === "SUPER_ADMIN" || editForm.role === "AGENT"
          ? ""
          : editForm.collegeId,
        editTarget?.department
      ),
    [courseDepts, editForm.role, editForm.collegeId, editTarget]
  );

  async function fetchDecryptedPassword(userId: string): Promise<string | null> {
    if (revealedPasswords[userId]) return revealedPasswords[userId];
    setRevealingId(userId);
    try {
      const res = await fetch(`/api/users/${userId}/reveal-password`, {
        method: "POST",
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not reveal password");
        return null;
      }
      return json.password as string;
    } catch {
      toast.error("Network error while fetching password");
      return null;
    } finally {
      setRevealingId(null);
    }
  }

  async function toggleRevealPassword(u: UserRow) {
    if (revealedPasswords[u.id]) {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      return;
    }
    const pwd = await fetchDecryptedPassword(u.id);
    if (pwd !== null) {
      setRevealedPasswords((prev) => ({ ...prev, [u.id]: pwd }));
    }
  }

  async function copyUserPassword(u: UserRow) {
    const pwd = await fetchDecryptedPassword(u.id);
    if (pwd === null) return;
    try {
      await navigator.clipboard.writeText(pwd);
      setCopiedId(u.id);
      toast.success(`Password copied for ${u.email}`);
      setTimeout(() => setCopiedId((prev) => (prev === u.id ? null : prev)), 2000);
    } catch {
      toast.error("Clipboard blocked — click the eye icon to view and copy manually.");
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const resolvedDepartment =
      deptChoice === OTHER_DEPT_VALUE ? customDept.trim() : deptChoice;

    if (deptChoice === OTHER_DEPT_VALUE && !resolvedDepartment) {
      toast.error("Please enter a custom department name or select from the list.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
          role: form.role,
          department: resolvedDepartment,
          collegeId:
            form.role === "SUPER_ADMIN" || form.role === "AGENT"
              ? null
              : form.collegeId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create user");
        setSubmitting(false);
        return;
      }
      toast.success("User account created");
      setModalOpen(false);
      await load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit(u: UserRow) {
    setEditTarget(u);
    setEditPwdUnlocked(false);
    setShowEditPwd(false);
    setEditKey((k) => k + 1);
    setEditForm({
      fullName: u.fullName,
      email: u.email,
      phone: u.phone ?? "",
      role: u.role,
      collegeId: u.collegeId ?? u.college?.id ?? colleges[0]?.id ?? "",
      isActive: u.isActive,
      newPassword: "",
    });
    const opts = buildDepartmentOptions(
      courseDepts,
      u.role === "SUPER_ADMIN" || u.role === "AGENT" ? "" : u.collegeId ?? "",
      u.department
    );
    if (!u.department) {
      setEditDeptChoice("");
      setEditCustomDept("");
    } else if (opts.includes(u.department)) {
      setEditDeptChoice(u.department);
      setEditCustomDept("");
    } else {
      setEditDeptChoice(OTHER_DEPT_VALUE);
      setEditCustomDept(u.department);
    }
  }

  async function handleEditSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const resolvedDepartment =
      editDeptChoice === OTHER_DEPT_VALUE ? editCustomDept.trim() : editDeptChoice;

    if (editDeptChoice === OTHER_DEPT_VALUE && !resolvedDepartment) {
      toast.error("Please enter a custom department name or select from the list.");
      return;
    }

    if (editForm.newPassword && editForm.newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }

    setEditSaving(true);
    try {
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          email: editForm.email.trim(),
          phone: editForm.phone.trim(),
          role: editForm.role,
          collegeId:
            editForm.role === "SUPER_ADMIN" || editForm.role === "AGENT"
              ? null
              : editForm.collegeId || null,
          department: resolvedDepartment,
          isActive: editForm.isActive,
          ...(editForm.newPassword ? { newPassword: editForm.newPassword } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not update user");
        return;
      }
      toast.success(
        editForm.newPassword
          ? `Updated ${editForm.fullName} & saved new password to vault.`
          : `Updated ${editForm.fullName}.`
      );
      setEditTarget(null);
      await load();
    } catch {
      toast.error("Network error while updating user");
    } finally {
      setEditSaving(false);
    }
  }

  async function toggleStatus(u: UserRow) {
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Action denied");
      return;
    }
    toast.success(u.isActive ? "User deactivated & sessions revoked" : "User reactivated");
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users &amp; Role Permissions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Super Admin only — manage logins, roles, departments, status, and audited AES-256-GCM password vault across all colleges.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> Add User
        </Button>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search name, email, department..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-48"
          >
            <option value="">All Roles</option>
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
          <Select
            value={collegeFilter}
            onChange={(e) => {
              setCollegeFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-52"
          >
            <option value="">All Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No users found"
            description="No user accounts matched the selected filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">User</th>
                  <th className="px-5 py-3 font-medium">Role / Dept</th>
                  <th className="px-5 py-3 font-medium">College Scope</th>
                  <th className="px-5 py-3 font-medium">Password</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Last Login</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((u) => {
                  const revealed = revealedPasswords[u.id];
                  const isBusy = revealingId === u.id;
                  const isCopied = copiedId === u.id;
                  const isSelf = u.id === currentUserId;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {u.fullName}
                          {isSelf && (
                            <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              You
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-5 py-3.5 space-y-1">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                            ROLE_BADGE_COLORS[u.role]
                          )}
                        >
                          {ROLE_LABELS[u.role]}
                        </span>
                        {u.department && (
                          <p className="text-[11px] text-slate-500">{u.department}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {u.college ? (
                          <Badge variant="info">{u.college.code}</Badge>
                        ) : u.role === "AGENT" ? (
                          <Badge variant="success">All Colleges</Badge>
                        ) : (
                          <Badge variant="muted">Global HQ</Badge>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        {u.hasStoredPassword ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                            <span className="font-mono text-[11px] text-slate-800 max-w-[140px] truncate">
                              {revealed ?? "••••••••"}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleRevealPassword(u)}
                              disabled={isBusy}
                              title={revealed ? "Hide password" : "Show password (audited)"}
                              aria-label={revealed ? "Hide password" : "Show password"}
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : revealed ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyUserPassword(u)}
                              disabled={isBusy}
                              title="Copy password"
                              aria-label="Copy password"
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-blue-700 cursor-pointer disabled:opacity-50"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                            Set password via Edit
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={u.isActive ? "success" : "danger"}>
                          {u.isActive ? "Active" : "Disabled"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEdit(u)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {!isSelf && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => toggleStatus(u)}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {u.isActive ? "Disable" : "Enable"}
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

      {/* Create User Login Modal (Autofill-Hardened + Department Dropdown) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create User Login"
        description="Assign a role, department, and college boundary. Passwords are stored bcrypt-hashed + AES-256-GCM encrypted in the Super Admin vault."
        size="lg"
      >
        <form
          key={modalKey}
          onSubmit={handleCreate}
          autoComplete="off"
          className="space-y-4"
        >
          <input
            type="text"
            name="prevent_autofill_username"
            autoComplete="username"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          <input
            type="password"
            name="prevent_autofill_password"
            autoComplete="current-password"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="new_staff_full_name">Full Name *</Label>
              <Input
                id="new_staff_full_name"
                name="new_staff_full_name"
                autoComplete="off"
                placeholder="e.g. Ayesha Khan"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="new_staff_email">Email *</Label>
              <Input
                id="new_staff_email"
                name="new_staff_email"
                type="email"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                placeholder="staff@college.edu.in"
                readOnly={!emailUnlocked}
                onFocus={() => setEmailUnlocked(true)}
                onMouseDown={() => setEmailUnlocked(true)}
                onTouchStart={() => setEmailUnlocked(true)}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
                className={!emailUnlocked ? "bg-white cursor-text" : ""}
              />
            </div>

            <div>
              <Label htmlFor="new_staff_phone">Phone</Label>
              <Input
                id="new_staff_phone"
                name="new_staff_phone"
                autoComplete="off"
                placeholder="10-digit mobile number"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="new_staff_temp_password">Temporary Password *</Label>
              <div className="relative">
                <Input
                  id="new_staff_temp_password"
                  name="new_staff_temp_password"
                  type={showTempPassword ? "text" : "password"}
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  minLength={8}
                  placeholder="Min 8 characters"
                  readOnly={!pwdUnlocked}
                  onFocus={() => setPwdUnlocked(true)}
                  onMouseDown={() => setPwdUnlocked(true)}
                  onTouchStart={() => setPwdUnlocked(true)}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                  className={cn("pr-10", !pwdUnlocked && "bg-white cursor-text")}
                />
                <button
                  type="button"
                  onClick={() => {
                    setPwdUnlocked(true);
                    setShowTempPassword((prev) => !prev);
                  }}
                  aria-label={showTempPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showTempPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="new_staff_role">Role *</Label>
              <Select
                id="new_staff_role"
                name="new_staff_role"
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as UserRole })
                }
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="new_staff_department">Department</Label>
              <Select
                id="new_staff_department"
                name="new_staff_department"
                value={deptChoice}
                onChange={(e) => {
                  setDeptChoice(e.target.value);
                  if (e.target.value !== OTHER_DEPT_VALUE) setCustomDept("");
                }}
              >
                <option value="">Select department...</option>
                {createDeptOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
                <option value={OTHER_DEPT_VALUE}>Other (Custom)</option>
              </Select>
              {deptChoice === OTHER_DEPT_VALUE && (
                <Input
                  id="new_staff_custom_department"
                  name="new_staff_custom_department"
                  autoComplete="off"
                  placeholder="Enter custom department name..."
                  value={customDept}
                  onChange={(e) => setCustomDept(e.target.value)}
                  className="mt-2"
                  required
                />
              )}
            </div>

            {form.role !== "SUPER_ADMIN" && form.role !== "AGENT" && (
              <div className="sm:col-span-2">
                <Label htmlFor="new_staff_college">Assigned College *</Label>
                <Select
                  id="new_staff_college"
                  name="new_staff_college"
                  value={form.collegeId}
                  onChange={(e) => setForm({ ...form, collegeId: e.target.value })}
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

            {form.role === "AGENT" && (
              <div className="sm:col-span-2">
                <Label htmlFor="usr-agt">Agent Code &amp; Access</Label>
                <Input
                  id="usr-agt"
                  value="Auto-generated (e.g. AGT-0001) — All Colleges & Courses"
                  readOnly
                  disabled
                  className="bg-slate-100 text-slate-500 cursor-not-allowed font-mono text-xs"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create User"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Full Edit User Modal (Details + Email + College + Status + Optional Password) */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => !editSaving && setEditTarget(null)}
        title="Edit User Account"
        description={
          editTarget
            ? `Update profile, role, college, status, or password for ${editTarget.email}.`
            : ""
        }
        size="lg"
      >
        <form
          key={editKey}
          onSubmit={handleEditSave}
          autoComplete="off"
          className="space-y-4"
        >
          <input
            type="text"
            name="prevent_edit_autofill_user"
            autoComplete="username"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          <input
            type="password"
            name="prevent_edit_autofill_pass"
            autoComplete="current-password"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="edit_staff_name">Full Name *</Label>
              <Input
                id="edit_staff_name"
                name="edit_staff_name"
                autoComplete="off"
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_email">Email *</Label>
              <Input
                id="edit_staff_email"
                name="edit_staff_email"
                type="email"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_phone">Phone</Label>
              <Input
                id="edit_staff_phone"
                name="edit_staff_phone"
                autoComplete="off"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_role">Role *</Label>
              <Select
                id="edit_staff_role"
                name="edit_staff_role"
                value={editForm.role}
                disabled={editTarget?.id === currentUserId}
                onChange={(e) =>
                  setEditForm({ ...editForm, role: e.target.value as UserRole })
                }
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
              {editTarget?.id === currentUserId && (
                <p className="mt-1 text-[10px] text-slate-500">
                  Own Super Admin role is locked for safety.
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="edit_staff_dept">Department</Label>
              <Select
                id="edit_staff_dept"
                name="edit_staff_dept"
                value={editDeptChoice}
                onChange={(e) => {
                  setEditDeptChoice(e.target.value);
                  if (e.target.value !== OTHER_DEPT_VALUE) setEditCustomDept("");
                }}
              >
                <option value="">Select department...</option>
                {editDeptOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
                <option value={OTHER_DEPT_VALUE}>Other (Custom)</option>
              </Select>
              {editDeptChoice === OTHER_DEPT_VALUE && (
                <Input
                  id="edit_staff_custom_dept"
                  name="edit_staff_custom_dept"
                  autoComplete="off"
                  placeholder="Enter custom department name..."
                  value={editCustomDept}
                  onChange={(e) => setEditCustomDept(e.target.value)}
                  className="mt-2"
                  required
                />
              )}
            </div>

            <div>
              <Label htmlFor="edit_staff_status">Account Status *</Label>
              <Select
                id="edit_staff_status"
                name="edit_staff_status"
                value={editForm.isActive ? "ACTIVE" : "DISABLED"}
                disabled={editTarget?.id === currentUserId}
                onChange={(e) =>
                  setEditForm({ ...editForm, isActive: e.target.value === "ACTIVE" })
                }
              >
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Disabled</option>
              </Select>
            </div>

            {editForm.role !== "SUPER_ADMIN" && editForm.role !== "AGENT" ? (
              <div className="sm:col-span-2">
                <Label htmlFor="edit_staff_college">Assigned College *</Label>
                <Select
                  id="edit_staff_college"
                  name="edit_staff_college"
                  value={editForm.collegeId}
                  onChange={(e) =>
                    setEditForm({ ...editForm, collegeId: e.target.value })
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
            ) : (
              <div className="sm:col-span-2">
                <Label>College Scope</Label>
                <Input
                  value={
                    editForm.role === "AGENT"
                      ? "All Colleges & Courses (Partner Network)"
                      : "Global HQ (All Affiliated Colleges)"
                  }
                  readOnly
                  disabled
                  className="bg-slate-100 text-slate-500 cursor-not-allowed text-xs"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <Label htmlFor="edit_staff_new_password">
                New Password <span className="text-slate-400 font-normal">(optional — leave blank to keep current password)</span>
              </Label>
              <div className="relative">
                <Input
                  id="edit_staff_new_password"
                  name="edit_staff_new_password"
                  type={showEditPwd ? "text" : "password"}
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  minLength={8}
                  placeholder="Enter new password (min 8 characters)"
                  readOnly={!editPwdUnlocked}
                  onFocus={() => setEditPwdUnlocked(true)}
                  onMouseDown={() => setEditPwdUnlocked(true)}
                  onTouchStart={() => setEditPwdUnlocked(true)}
                  value={editForm.newPassword}
                  onChange={(e) =>
                    setEditForm({ ...editForm, newPassword: e.target.value })
                  }
                  className={cn("pr-10", !editPwdUnlocked && "bg-white cursor-text")}
                />
                <button
                  type="button"
                  onClick={() => {
                    setEditPwdUnlocked(true);
                    setShowEditPwd((prev) => !prev);
                  }}
                  aria-label={showEditPwd ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showEditPwd ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={editSaving}
              onClick={() => setEditTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={editSaving}>
              {editSaving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
