"use client";

import * as React from "react";
import { KeyRound, Plus, Search, Power } from "lucide-react";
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

const ALL_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "COLLEGE_ADMIN",
  ...COLLEGE_ADMIN_MANAGEABLE_ROLES,
];

export function UsersClient({
  isSuperAdmin,
  canWrite,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
}) {
  const [items, setItems] = React.useState<UserRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [roleFilter, setRoleFilter] = React.useState("");
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [resetTarget, setResetTarget] = React.useState<UserRow | null>(null);
  const [resetPwd, setResetPwd] = React.useState("");
  const [resetConfirm, setResetConfirm] = React.useState("");
  const [resetting, setResetting] = React.useState(false);
  const assignableRoles = isSuperAdmin ? ALL_ROLES : COLLEGE_ADMIN_MANAGEABLE_ROLES;
  const [form, setForm] = React.useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    role: "ADMISSION_STAFF" as UserRole,
    collegeId: "",
    department: "",
    agentCode: "",
  });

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
      const res = await fetch(`/api/users?${qs}`);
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
    if (!isSuperAdmin) return;
    fetch("/api/colleges?all=true")
      .then((r) => r.json())
      .then((j) => setColleges(j.data ?? []))
      .catch(() => undefined);
  }, [isSuperAdmin]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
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
          <Button
            onClick={() => {
              setForm({
                fullName: "",
                email: "",
                phone: "",
                password: "",
                role: "ADMISSION_STAFF",
                collegeId: colleges[0]?.id ?? "",
                department: "",
                agentCode: "",
              });
              setModalOpen(true);
            }}
          >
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
                  <th className="px-5 py-3 font-medium">Role</th>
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
                    <td className="px-5 py-3.5">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                          ROLE_BADGE_COLORS[u.role]
                        )}
                      >
                        {ROLE_LABELS[u.role]}
                      </span>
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
                            onClick={() => {
                              setResetTarget(u);
                              setResetPwd("");
                              setResetConfirm("");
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create User Login"
        description="Assign a role and college boundary. Passwords are hashed securely."
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="usr-name">Full Name *</Label>
              <Input
                id="usr-name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="usr-email">Email *</Label>
              <Input
                id="usr-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="usr-phone">Phone</Label>
              <Input
                id="usr-phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="usr-pwd">Temporary Password *</Label>
              <Input
                id="usr-pwd"
                type="password"
                minLength={8}
                placeholder="Min 8 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="usr-role">Role *</Label>
              <Select
                id="usr-role"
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
              <Label htmlFor="usr-dept">Department</Label>
              <Input
                id="usr-dept"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </div>
            {isSuperAdmin && form.role !== "SUPER_ADMIN" && form.role !== "AGENT" && (
              <div className="sm:col-span-2">
                <Label htmlFor="usr-col">Assigned College *</Label>
                <Select
                  id="usr-col"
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
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <Label htmlFor="rst-pwd">New Password *</Label>
            <Input
              id="rst-pwd"
              type="password"
              minLength={8}
              placeholder="Min 8 characters"
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="rst-confirm">Confirm New Password *</Label>
            <Input
              id="rst-confirm"
              type="password"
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
