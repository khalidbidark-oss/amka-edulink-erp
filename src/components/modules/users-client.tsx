"use client";

import * as React from "react";
import { Eye, EyeOff, KeyRound, Pencil, Plus, Power, Search } from "lucide-react";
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

export function UsersClient({
  isSuperAdmin,
  canWrite,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
}) {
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

  // Create User modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [modalKey, setModalKey] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);
  const [emailUnlocked, setEmailUnlocked] = React.useState(false);
  const [pwdUnlocked, setPwdUnlocked] = React.useState(false);
  const [showTempPassword, setShowTempPassword] = React.useState(false);
  const [deptChoice, setDeptChoice] = React.useState("");
  const [customDept, setCustomDept] = React.useState("");

  // Edit User modal state
  const [editTarget, setEditTarget] = React.useState<UserRow | null>(null);
  const [editForm, setEditForm] = React.useState({
    fullName: "",
    phone: "",
    role: "ADMISSION_STAFF" as UserRole,
  });
  const [editDeptChoice, setEditDeptChoice] = React.useState("");
  const [editCustomDept, setEditCustomDept] = React.useState("");
  const [editSaving, setEditSaving] = React.useState(false);

  // Reset Password modal state
  const [resetTarget, setResetTarget] = React.useState<UserRow | null>(null);
  const [resetPwd, setResetPwd] = React.useState("");
  const [resetConfirm, setResetConfirm] = React.useState("");
  const [showResetPwd, setShowResetPwd] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  const assignableRoles = isSuperAdmin ? ALL_ROLES : COLLEGE_ADMIN_MANAGEABLE_ROLES;
  const [form, setForm] = React.useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    role: "ADMISSION_STAFF" as UserRole,
    collegeId: "",
  });

  const collegesRef = React.useRef<CollegeOption[]>(colleges);
  React.useEffect(() => {
    collegesRef.current = colleges;
  }, [colleges]);

  // Always reset all credential/autofill-guard states cleanly whenever Create modal opens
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
    if (isSuperAdmin) {
      fetch("/api/colleges?all=true", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setColleges(j.data ?? []))
        .catch(() => undefined);
    }
    fetch("/api/courses?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setCourseDepts((j.data ?? []) as CourseDeptRow[]))
      .catch(() => undefined);
  }, [isSuperAdmin]);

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
        editTarget?.college?.id ?? "",
        editTarget?.department
      ),
    [courseDepts, editTarget]
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const resolvedDepartment =
      deptChoice === OTHER_DEPT_VALUE ? customDept.trim() : deptChoice;

    if (deptChoice === OTHER_DEPT_VALUE && !resolvedDepartment) {
      toast.error("Please enter a custom department name or pick from the list.");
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
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit(u: UserRow) {
    setEditTarget(u);
    setEditForm({
      fullName: u.fullName,
      phone: u.phone ?? "",
      role: u.role,
    });
    const opts = buildDepartmentOptions(courseDepts, u.college?.id ?? "", u.department);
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

    setEditSaving(true);
    try {
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          phone: editForm.phone.trim(),
          role: editForm.role,
          department: resolvedDepartment,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not update user");
        return;
      }
      toast.success(`Updated ${editTarget.fullName}`);
      setEditTarget(null);
      load();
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
    load();
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPwd.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (resetPwd !== resetConfirm) {
      toast.error("Passwords do not match.");
      return;
    }
    setResetting(true);
    try {
      const res = await fetch(`/api/users/${resetTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: resetPwd }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not reset password");
        return;
      }
      toast.success(`Password updated for ${resetTarget.email}. Old sessions revoked.`);
      setResetTarget(null);
      setResetPwd("");
      setResetConfirm("");
      setShowResetPwd(false);
    } catch {
      toast.error("Network error while resetting password");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users &amp; Role Permissions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isSuperAdmin
              ? "Manage logins across all affiliated colleges and consultancy staff."
              : "Manage staff, agent, and student logins scoped strictly to your college."}
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" /> Add User
          </Button>
        )}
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
          {isSuperAdmin && (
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
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={5} />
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
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Last Login</th>
                  {canWrite && (
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{u.fullName}</p>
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
                      ) : (
                        <Badge variant="muted">Global HQ</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={u.isActive ? "success" : "danger"}>
                        {u.isActive ? "Active" : "Disabled"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDateTime(u.lastLoginAt)}
                    </td>
                    {canWrite && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEdit(u)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPwd("");
                              setResetConfirm("");
                              setShowResetPwd(false);
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset Password
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleStatus(u)}
                          >
                            <Power className="h-3.5 w-3.5" />
                            {u.isActive ? "Disable" : "Enable"}
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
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
        description="Assign a role and college boundary. Passwords are hashed securely."
        size="lg"
      >
        <form
          key={modalKey}
          onSubmit={handleCreate}
          autoComplete="off"
          className="space-y-4"
        >
          {/* Decoy inputs capture aggressive browser credential autofill */}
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
                {assignableRoles.map((r) => (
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

            {isSuperAdmin && form.role !== "SUPER_ADMIN" && form.role !== "AGENT" && (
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
                <Label htmlFor="usr-agt">Agent Code</Label>
                <Input
                  id="usr-agt"
                  value="Auto-generated on save (e.g. AGT-0001)"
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

      {/* Edit User Modal (Department Dropdown + Role/Profile Updates) */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit User Details"
        description={editTarget ? `Update profile, role, and department for ${editTarget.email}.` : ""}
        size="md"
      >
        <form onSubmit={handleEditSave} autoComplete="off" className="space-y-4">
          <div>
            <Label htmlFor="edit_user_name">Full Name *</Label>
            <Input
              id="edit_user_name"
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              required
            />
          </div>
          <div>
            <Label htmlFor="edit_user_phone">Phone</Label>
            <Input
              id="edit_user_phone"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="edit_user_role">Role *</Label>
            <Select
              id="edit_user_role"
              value={editForm.role}
              onChange={(e) =>
                setEditForm({ ...editForm, role: e.target.value as UserRole })
              }
            >
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="edit_user_dept">Department</Label>
            <Select
              id="edit_user_dept"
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
                id="edit_user_custom_dept"
                placeholder="Enter custom department name..."
                value={editCustomDept}
                onChange={(e) => setEditCustomDept(e.target.value)}
                className="mt-2"
                required
              />
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={editSaving}>
              {editSaving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset User Password"
        description={
          resetTarget
            ? `Set a new password for ${resetTarget.fullName} (${resetTarget.email}). All existing sessions for this user will be signed out.`
            : ""
        }
        size="md"
      >
        <form onSubmit={handleResetPassword} autoComplete="off" className="space-y-4">
          <div>
            <Label htmlFor="rst_new_pwd">New Password *</Label>
            <div className="relative">
              <Input
                id="rst_new_pwd"
                name="rst_new_pwd"
                type={showResetPwd ? "text" : "password"}
                autoComplete="new-password"
                minLength={8}
                placeholder="Min 8 characters"
                value={resetPwd}
                onChange={(e) => setResetPwd(e.target.value)}
                required
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowResetPwd((prev) => !prev)}
                aria-label={showResetPwd ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showResetPwd ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          <div>
            <Label htmlFor="rst_confirm_pwd">Confirm New Password *</Label>
            <Input
              id="rst_confirm_pwd"
              name="rst_confirm_pwd"
              type={showResetPwd ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              placeholder="Re-enter new password"
              value={resetConfirm}
              onChange={(e) => setResetConfirm(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={resetting}>
              {resetting ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
