"use client";

import * as React from "react";
import {
  Check,
  CheckSquare,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Power,
  Search,
  Settings2,
  Trash2,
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
import {
  ASSIGNABLE_MODULES,
  getDefaultModulesForRole,
  MODULE_GROUPS,
  MODULE_MAP,
  MODULE_PRESETS,
  type ModuleActionRights,
} from "@/lib/module-access";
import { cn, formatDateTime } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

interface UserRow {
  id: string;
  fullName: string;
  workTitle: string | null;
  email: string;
  phone: string | null;
  role: UserRole;
  department: string | null;
  assignedModules: string[];
  hasExplicitModules?: boolean;
  moduleActions: Record<string, ModuleActionRights> | null;
  showInLoginDropdown: boolean;
  assignedCollegeIds: string[];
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
    const k = d.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(d);
    }
  }
  for (const row of courseDepts) {
    const colId = row.collegeId ?? row.college?.id ?? "";
    if (selectedCollegeId && colId && colId !== selectedCollegeId) continue;
    const trimmed = row.department?.trim();
    if (!trimmed) continue;
    const k = trimmed.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(trimmed);
    }
  }
  if (extraExisting?.trim()) {
    const k = extraExisting.trim().toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(extraExisting.trim());
    }
  }
  return out;
}

function buildDefaultActionsMap(modules: string[]): Record<string, ModuleActionRights> {
  const map: Record<string, ModuleActionRights> = {};
  for (const key of modules) {
    map[key] = { view: true, create: true, edit: true };
  }
  return map;
}

function ModuleAssignmentChecklist({
  role,
  selectedModules,
  moduleActions,
  onChangeModules,
  onChangeActions,
}: {
  role: UserRole;
  selectedModules: string[];
  moduleActions: Record<string, ModuleActionRights>;
  onChangeModules: (next: string[]) => void;
  onChangeActions: (next: Record<string, ModuleActionRights>) => void;
}) {
  if (role === "SUPER_ADMIN") {
    return (
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-900 flex items-start gap-2.5">
        <Lock className="h-4 w-4 shrink-0 mt-0.5 text-indigo-700" />
        <p>
          <strong>Super Admin</strong> automatically has unrestricted access to ALL modules, Website Settings, Users &amp; Roles, Audit Logs, and Delete actions.
        </p>
      </div>
    );
  }

  const selectedSet = new Set(selectedModules);

  function toggleModule(key: string) {
    if (selectedSet.has(key)) {
      onChangeModules(selectedModules.filter((k) => k !== key));
      const nextActions = { ...moduleActions };
      delete nextActions[key];
      onChangeActions(nextActions);
    } else {
      onChangeModules([...selectedModules, key]);
      onChangeActions({
        ...moduleActions,
        [key]: moduleActions[key] ?? { view: true, create: true, edit: true },
      });
    }
  }

  function applyPreset(keys: string[]) {
    const clean = keys.filter((k) => ASSIGNABLE_MODULES.some((m) => m.key === k));
    onChangeModules(clean);
    const nextActions: Record<string, ModuleActionRights> = {};
    for (const k of clean) {
      nextActions[k] = moduleActions[k] ?? { view: true, create: true, edit: true };
    }
    onChangeActions(nextActions);
  }

  function setAccessMode(key: string, mode: "VIEW_ONLY" | "VIEW_WORK") {
    onChangeActions({
      ...moduleActions,
      [key]:
        mode === "VIEW_ONLY"
          ? { view: true, create: false, edit: false }
          : { view: true, create: true, edit: true },
    });
  }

  const assignableGroups = MODULE_GROUPS.filter((g) => g.key !== "admin");

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <CheckSquare className="h-4 w-4 text-blue-700" />
            Section 2: Assign Work / Left Sidebar Modules ({selectedModules.length} selected)
          </p>
          <p className="text-[11px] text-slate-500">
            Tick only the exact pages this worker should see in their left panel. Delete actions remain Super Admin only.
          </p>
        </div>
      </div>

      {/* 1-Click Presets */}
      <div className="flex flex-wrap gap-1.5">
        {MODULE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.description}
            onClick={() => applyPreset(p.modules)}
            className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-50 cursor-pointer"
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => applyPreset(ASSIGNABLE_MODULES.map((m) => m.key))}
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
        >
          Select All
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeModules([]);
            onChangeActions({});
          }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          Clear All
        </button>
      </div>

      {/* Grouped Checkboxes */}
      <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
        {assignableGroups.map((grp) => {
          const mods = ASSIGNABLE_MODULES.filter((m) => m.group === grp.key);
          if (mods.length === 0) return null;
          return (
            <div key={grp.key} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {grp.label}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {mods.map((mod) => {
                  const checked = selectedSet.has(mod.key);
                  const rights = moduleActions[mod.key] ?? { view: true, create: true, edit: true };
                  const isViewOnly = checked && !rights.create && !rights.edit;
                  return (
                    <div
                      key={mod.key}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors",
                        checked
                          ? "border-blue-300 bg-blue-50/50"
                          : "border-slate-200 bg-slate-50/40"
                      )}
                    >
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleModule(mod.key)}
                          className="h-4 w-4 rounded text-blue-700 shrink-0"
                        />
                        <span className="truncate">{mod.label}</span>
                      </label>
                      {checked && (
                        <button
                          type="button"
                          onClick={() =>
                            setAccessMode(mod.key, isViewOnly ? "VIEW_WORK" : "VIEW_ONLY")
                          }
                          title={
                            isViewOnly
                              ? "Click to allow Add/Edit work"
                              : "Click to restrict to View Only"
                          }
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer border",
                            isViewOnly
                              ? "border-amber-300 bg-amber-50 text-amber-800"
                              : "border-emerald-300 bg-emerald-50 text-emerald-800"
                          )}
                        >
                          {isViewOnly ? "View" : "Work"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[10px] text-slate-500 flex items-center gap-1.5">
        <Lock className="h-3 w-3 shrink-0" />
        Restricted strictly to Super Admin: <strong>Website Settings</strong>, <strong>Users &amp; Roles</strong>, <strong>Audit Logs</strong>, and all <strong>Delete</strong> actions.
      </p>
    </div>
  );
}

function CollegeScopeSelector({
  role,
  colleges,
  allColleges,
  selectedIds,
  onToggleAll,
  onToggleCollege,
}: {
  role: UserRole;
  colleges: CollegeOption[];
  allColleges: boolean;
  selectedIds: string[];
  onToggleAll: (next: boolean) => void;
  onToggleCollege: (id: string) => void;
}) {
  if (role === "SUPER_ADMIN" || role === "AGENT") {
    return (
      <div className="sm:col-span-2">
        <Label>College Scope</Label>
        <Input
          value={
            role === "AGENT"
              ? "Auto-generated Agent Code — All Colleges & Courses"
              : "Global HQ (All Affiliated Colleges)"
          }
          readOnly
          disabled
          className="bg-slate-100 text-slate-500 cursor-not-allowed text-xs"
        />
      </div>
    );
  }

  return (
    <div className="sm:col-span-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="mb-0">College Scope *</Label>
        <label className="flex items-center gap-2 text-xs font-semibold text-blue-800 cursor-pointer">
          <input
            type="checkbox"
            checked={allColleges}
            onChange={(e) => onToggleAll(e.target.checked)}
            className="h-4 w-4 rounded text-blue-700"
          />
          All Affiliated Colleges
        </label>
      </div>
      {!allColleges && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
          {colleges.map((c) => {
            const checked = selectedIds.includes(c.id);
            return (
              <label
                key={c.id}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer",
                  checked
                    ? "border-blue-400 bg-blue-50 text-blue-950 font-semibold"
                    : "border-slate-200 bg-white text-slate-700"
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleCollege(c.id)}
                  className="h-3.5 w-3.5 rounded text-blue-700"
                />
                <span className="truncate">
                  {c.name} ({c.code})
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UsersClient({ currentUserId }: { currentUserId: string }) {
  const [items, setItems] = React.useState<UserRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [courseDepts, setCourseDepts] = React.useState<CourseDeptRow[]>([]);
  const [loginMode, setLoginMode] = React.useState<"WORKERS" | "ROLES">("WORKERS");
  const [savingMode, setSavingMode] = React.useState(false);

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
  const [createAllColleges, setCreateAllColleges] = React.useState(false);
  const [createCollegeIds, setCreateCollegeIds] = React.useState<string[]>([]);
  const [createModules, setCreateModules] = React.useState<string[]>(
    getDefaultModulesForRole("ADMISSION_STAFF").filter((m) => MODULE_MAP[m] && !MODULE_MAP[m].superAdminOnly)
  );
  const [createActions, setCreateActions] = React.useState<Record<string, ModuleActionRights>>({});
  const [form, setForm] = React.useState({
    fullName: "",
    workTitle: "",
    email: "",
    phone: "",
    password: "",
    role: "ADMISSION_STAFF" as UserRole,
    showInLoginDropdown: true,
  });

  // Full Edit User modal state
  const [editTarget, setEditTarget] = React.useState<UserRow | null>(null);
  const [editKey, setEditKey] = React.useState(0);
  const [editForm, setEditForm] = React.useState({
    fullName: "",
    workTitle: "",
    email: "",
    phone: "",
    role: "ADMISSION_STAFF" as UserRole,
    isActive: true,
    showInLoginDropdown: true,
    newPassword: "",
  });
  const [editAllColleges, setEditAllColleges] = React.useState(false);
  const [editCollegeIds, setEditCollegeIds] = React.useState<string[]>([]);
  const [editModules, setEditModules] = React.useState<string[]>([]);
  const [editActions, setEditActions] = React.useState<Record<string, ModuleActionRights>>({});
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
      const defaultMods = getDefaultModulesForRole("ADMISSION_STAFF").filter(
        (m) => MODULE_MAP[m] && !MODULE_MAP[m].superAdminOnly
      );
      setCreateModules(defaultMods);
      setCreateActions(buildDefaultActionsMap(defaultMods));
      setCreateAllColleges(false);
      setCreateCollegeIds(collegesRef.current[0]?.id ? [collegesRef.current[0].id] : []);
      setForm({
        fullName: "",
        workTitle: "",
        email: "",
        phone: "",
        password: "",
        role: "ADMISSION_STAFF",
        showInLoginDropdown: true,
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
        limit: "20",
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
    fetch("/api/users/login-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.mode === "ROLES" || j?.mode === "WORKERS") setLoginMode(j.mode);
      })
      .catch(() => undefined);
  }, []);

  async function handleLoginModeChange(next: "WORKERS" | "ROLES") {
    setSavingMode(true);
    try {
      const res = await fetch("/api/users/login-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not update login dropdown mode");
        return;
      }
      setLoginMode(next);
      toast.success(json.message || "Login dropdown setting updated!");
    } catch {
      toast.error("Network error updating login dropdown setting.");
    } finally {
      setSavingMode(false);
    }
  }

  const createDeptOptions = React.useMemo(
    () => buildDepartmentOptions(courseDepts, createAllColleges ? "" : createCollegeIds[0] ?? ""),
    [courseDepts, createAllColleges, createCollegeIds]
  );

  const editDeptOptions = React.useMemo(
    () =>
      buildDepartmentOptions(
        courseDepts,
        editAllColleges ? "" : editCollegeIds[0] ?? "",
        editTarget?.department
      ),
    [courseDepts, editAllColleges, editCollegeIds, editTarget]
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
    const resolvedDepartment = deptChoice === OTHER_DEPT_VALUE ? customDept.trim() : deptChoice;
    if (deptChoice === OTHER_DEPT_VALUE && !resolvedDepartment) {
      toast.error("Please enter a custom department name or select from the list.");
      return;
    }
    if (
      form.role !== "SUPER_ADMIN" &&
      form.role !== "AGENT" &&
      !createAllColleges &&
      createCollegeIds.length === 0
    ) {
      toast.error("Select All Affiliated Colleges or tick at least one college.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          workTitle: form.workTitle.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
          role: form.role,
          department: resolvedDepartment,
          showInLoginDropdown: form.showInLoginDropdown,
          assignedCollegeIds:
            form.role === "SUPER_ADMIN" || form.role === "AGENT" || createAllColleges
              ? ["ALL"]
              : createCollegeIds,
          ...(form.role !== "SUPER_ADMIN"
            ? {
                assignedModules: createModules,
                moduleActions: createActions,
              }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create user");
        return;
      }
      toast.success("Worker account created with assigned modules!");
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
      workTitle: u.workTitle ?? "",
      email: u.email,
      phone: u.phone ?? "",
      role: u.role,
      isActive: u.isActive,
      showInLoginDropdown: u.showInLoginDropdown,
      newPassword: "",
    });
    const hasAll =
      u.role === "SUPER_ADMIN" ||
      u.role === "AGENT" ||
      u.assignedCollegeIds?.includes("ALL") ||
      (!u.collegeId && (u.assignedCollegeIds?.length ?? 0) === 0);
    setEditAllColleges(hasAll);
    setEditCollegeIds(
      hasAll
        ? []
        : u.assignedCollegeIds && u.assignedCollegeIds.length > 0
          ? u.assignedCollegeIds
          : u.collegeId
            ? [u.collegeId]
            : []
    );
    const assignableMods = (u.assignedModules ?? []).filter(
      (k) => MODULE_MAP[k] && !MODULE_MAP[k].superAdminOnly
    );
    setEditModules(assignableMods);
    setEditActions(u.moduleActions ?? buildDefaultActionsMap(assignableMods));

    const opts = buildDepartmentOptions(courseDepts, u.collegeId ?? "", u.department);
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
    if (
      editForm.role !== "SUPER_ADMIN" &&
      editForm.role !== "AGENT" &&
      !editAllColleges &&
      editCollegeIds.length === 0
    ) {
      toast.error("Select All Affiliated Colleges or tick at least one college.");
      return;
    }

    setEditSaving(true);
    try {
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          workTitle: editForm.workTitle.trim(),
          email: editForm.email.trim(),
          phone: editForm.phone.trim(),
          role: editForm.role,
          department: resolvedDepartment,
          isActive: editForm.isActive,
          showInLoginDropdown: editForm.showInLoginDropdown,
          assignedCollegeIds:
            editForm.role === "SUPER_ADMIN" || editForm.role === "AGENT" || editAllColleges
              ? ["ALL"]
              : editCollegeIds,
          ...(editForm.role !== "SUPER_ADMIN"
            ? {
                assignedModules: editModules,
                moduleActions: editActions,
              }
            : {}),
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
          : `Updated ${editForm.fullName}'s profile & assigned work!`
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
    toast.success(u.isActive ? "User deactivated & removed from login dropdown" : "User reactivated");
    await load();
  }

  async function toggleDropdownVisibility(u: UserRow) {
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showInLoginDropdown: !u.showInLoginDropdown }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Could not update visibility");
      return;
    }
    toast.success(
      u.showInLoginDropdown
        ? `${u.fullName} hidden from Login dropdown.`
        : `${u.fullName} is now visible in Login dropdown.`
    );
    await load();
  }

  async function handleDeleteUser(u: UserRow) {
    if (!confirm(`Permanently delete ${u.fullName} (${u.email})? They will lose access immediately and disappear from the login dropdown.`)) {
      return;
    }
    const res = await fetch(`/api/users/${u.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Could not delete user");
      return;
    }
    toast.success(`Deleted ${u.fullName}`);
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
            Super Admin only — assign exact sidebar modules via tick-marks, control the dynamic Login dropdown, and manage the AES-256-GCM password vault.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> Add Worker / User
        </Button>
      </div>

      {/* Login Dropdown Display Mode Control */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-blue-50/70 to-white border-blue-100">
        <div className="flex items-start gap-2.5">
          <Settings2 className="h-5 w-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-slate-900">Login Dropdown Display Mode</p>
            <p className="text-xs text-slate-600">
              Controls what active entries appear inside the single dropdown on <code className="font-mono text-blue-800">/login</code> (emails are never shown).
            </p>
          </div>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shrink-0">
          <button
            type="button"
            disabled={savingMode}
            onClick={() => handleLoginModeChange("WORKERS")}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
              loginMode === "WORKERS"
                ? "bg-blue-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            Assigned Workers (Name + Role)
          </button>
          <button
            type="button"
            disabled={savingMode}
            onClick={() => handleLoginModeChange("ROLES")}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
              loginMode === "ROLES"
                ? "bg-blue-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            Active Assigned Roles Only
          </button>
        </div>
      </Card>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search name, work title, email..."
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
          <TableSkeleton rows={5} cols={8} />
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
                  <th className="px-4 py-3 font-medium">User &amp; Work Title</th>
                  <th className="px-4 py-3 font-medium">College Scope</th>
                  <th className="px-4 py-3 font-medium">Assigned Work</th>
                  <th className="px-4 py-3 font-medium">Login Dropdown</th>
                  <th className="px-4 py-3 font-medium">Password</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Last Login</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((u) => {
                  const revealed = revealedPasswords[u.id];
                  const isBusy = revealingId === u.id;
                  const isCopied = copiedId === u.id;
                  const isSelf = u.id === currentUserId;
                  const modLabels = (u.assignedModules ?? []).map(
                    (k) => MODULE_MAP[k]?.label ?? k
                  );
                  const previewTitle =
                    u.role === "SUPER_ADMIN"
                      ? "All Modules (Unrestricted)"
                      : modLabels.length > 0
                        ? modLabels.join(", ")
                        : "No modules assigned";
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {u.fullName}
                          {isSelf && (
                            <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              You
                            </span>
                          )}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              ROLE_BADGE_COLORS[u.role]
                            )}
                          >
                            {u.workTitle?.trim() || ROLE_LABELS[u.role]}
                          </span>
                          <span className="text-[11px] text-slate-500">{u.email}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {u.role === "SUPER_ADMIN" ||
                        u.role === "AGENT" ||
                        u.assignedCollegeIds?.includes("ALL") ? (
                          <Badge variant="success">All Colleges</Badge>
                        ) : u.assignedCollegeIds && u.assignedCollegeIds.length > 1 ? (
                          <Badge variant="info">{u.assignedCollegeIds.length} Colleges</Badge>
                        ) : u.college ? (
                          <Badge variant="info">{u.college.code}</Badge>
                        ) : (
                          <Badge variant="muted">Global HQ</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs" title={previewTitle}>
                        {u.role === "SUPER_ADMIN" ? (
                          <Badge variant="info">All Modules</Badge>
                        ) : (
                          <div>
                            <span className="inline-flex rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                              {modLabels.length} {modLabels.length === 1 ? "Module" : "Modules"}
                            </span>
                            {modLabels.length > 0 && (
                              <p className="mt-1 text-[10px] text-slate-500 max-w-[190px] truncate">
                                {modLabels.slice(0, 3).join(", ")}
                                {modLabels.length > 3 ? ` +${modLabels.length - 3}` : ""}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => toggleDropdownVisibility(u)}
                          disabled={!u.isActive}
                          title={
                            !u.isActive
                              ? "Inactive users are automatically hidden"
                              : u.showInLoginDropdown
                                ? "Click to hide from Login dropdown"
                                : "Click to show in Login dropdown"
                          }
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50",
                            u.isActive && u.showInLoginDropdown
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-slate-300 bg-slate-100 text-slate-600"
                          )}
                        >
                          {u.isActive && u.showInLoginDropdown ? "Visible" : "Hidden"}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {u.hasStoredPassword ? (
                          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                            <span className="font-mono text-[11px] text-slate-800 max-w-[110px] truncate">
                              {revealed ?? "••••••••"}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleRevealPassword(u)}
                              disabled={isBusy}
                              title={revealed ? "Hide password" : "Show password (audited)"}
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
                          <span className="inline-flex rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            Set via Edit
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={u.isActive ? "success" : "danger"}>
                          {u.isActive ? "Active" : "Suspended"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-slate-500 whitespace-nowrap">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button variant="outline" size="sm" onClick={() => openEdit(u)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit Work
                          </Button>
                          {!isSelf && (
                            <>
                              <Button variant="outline" size="sm" onClick={() => toggleStatus(u)} title={u.isActive ? "Suspend" : "Activate"}>
                                <Power className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-red-600 hover:bg-red-50"
                                onClick={() => handleDeleteUser(u)}
                                title="Delete worker"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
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

      {/* Create User Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Worker / User Login"
        description="Section 1: Worker details & Login dropdown visibility · Section 2: Tick-mark assigned sidebar modules."
        size="xl"
      >
        <form key={modalKey} onSubmit={handleCreate} autoComplete="off" className="space-y-5">
          <input type="text" name="prevent_autofill_username" autoComplete="username" tabIndex={-1} aria-hidden="true" className="sr-only" />
          <input type="password" name="prevent_autofill_password" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className="sr-only" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="new_staff_full_name">Full Name *</Label>
              <Input
                id="new_staff_full_name"
                name="new_staff_full_name"
                autoComplete="off"
                placeholder="e.g. Rahul Sharma"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="new_staff_work_title">Work Title / Label (shown on Login)</Label>
              <Input
                id="new_staff_work_title"
                name="new_staff_work_title"
                autoComplete="off"
                placeholder="e.g. Bidar Admission Desk / Fee Counter"
                value={form.workTitle}
                onChange={(e) => setForm({ ...form, workTitle: e.target.value })}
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
                placeholder="worker@amkaedulink.in"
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
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showTempPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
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
              <Label htmlFor="new_staff_role">Base Role *</Label>
              <Select
                id="new_staff_role"
                name="new_staff_role"
                value={form.role}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setForm({ ...form, role: nextRole });
                  const nextMods = getDefaultModulesForRole(nextRole).filter(
                    (k) => MODULE_MAP[k] && !MODULE_MAP[k].superAdminOnly
                  );
                  setCreateModules(nextMods);
                  setCreateActions(buildDefaultActionsMap(nextMods));
                }}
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
                  placeholder="Enter custom department name..."
                  value={customDept}
                  onChange={(e) => setCustomDept(e.target.value)}
                  className="mt-2"
                  required
                />
              )}
            </div>

            <div className="flex items-end">
              <label className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800">Show in Login Dropdown</span>
                <input
                  type="checkbox"
                  checked={form.showInLoginDropdown}
                  onChange={(e) =>
                    setForm({ ...form, showInLoginDropdown: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-emerald-700"
                />
              </label>
            </div>

            <CollegeScopeSelector
              role={form.role}
              colleges={colleges}
              allColleges={createAllColleges}
              selectedIds={createCollegeIds}
              onToggleAll={(next) => setCreateAllColleges(next)}
              onToggleCollege={(id) =>
                setCreateCollegeIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
            />
          </div>

          <ModuleAssignmentChecklist
            role={form.role}
            selectedModules={createModules}
            moduleActions={createActions}
            onChangeModules={setCreateModules}
            onChangeActions={setCreateActions}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create Worker Login"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => !editSaving && setEditTarget(null)}
        title="Edit Worker Profile & Assigned Work"
        description={editTarget ? `Update profile, Login dropdown visibility, password & tick-mark modules for ${editTarget.email}.` : ""}
        size="xl"
      >
        <form key={editKey} onSubmit={handleEditSave} autoComplete="off" className="space-y-5">
          <input type="text" name="prevent_edit_autofill_user" autoComplete="username" tabIndex={-1} aria-hidden="true" className="sr-only" />
          <input type="password" name="prevent_edit_autofill_pass" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className="sr-only" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="edit_staff_name">Full Name *</Label>
              <Input
                id="edit_staff_name"
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_work_title">Work Title / Label</Label>
              <Input
                id="edit_staff_work_title"
                placeholder="e.g. Fee Counter Cashier"
                value={editForm.workTitle}
                onChange={(e) => setEditForm({ ...editForm, workTitle: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_email">Email *</Label>
              <Input
                id="edit_staff_email"
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_phone">Phone</Label>
              <Input
                id="edit_staff_phone"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="edit_staff_role">Base Role *</Label>
              <Select
                id="edit_staff_role"
                value={editForm.role}
                disabled={editTarget?.id === currentUserId}
                onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="edit_staff_status">Account Status *</Label>
              <Select
                id="edit_staff_status"
                value={editForm.isActive ? "ACTIVE" : "DISABLED"}
                disabled={editTarget?.id === currentUserId}
                onChange={(e) =>
                  setEditForm({ ...editForm, isActive: e.target.value === "ACTIVE" })
                }
              >
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Suspended / Disabled</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="edit_staff_dept">Department</Label>
              <Select
                id="edit_staff_dept"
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
                  placeholder="Enter custom department name..."
                  value={editCustomDept}
                  onChange={(e) => setEditCustomDept(e.target.value)}
                  className="mt-2"
                  required
                />
              )}
            </div>

            <div className="flex items-end">
              <label className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800">Show in Login Dropdown</span>
                <input
                  type="checkbox"
                  checked={editForm.showInLoginDropdown}
                  onChange={(e) =>
                    setEditForm({ ...editForm, showInLoginDropdown: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-emerald-700"
                />
              </label>
            </div>

            <CollegeScopeSelector
              role={editForm.role}
              colleges={colleges}
              allColleges={editAllColleges}
              selectedIds={editCollegeIds}
              onToggleAll={(next) => setEditAllColleges(next)}
              onToggleCollege={(id) =>
                setEditCollegeIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
            />

            <div className="sm:col-span-2">
              <Label htmlFor="edit_staff_new_password">
                New Password <span className="text-slate-400 font-normal">(optional — leave blank to keep current password)</span>
              </Label>
              <div className="relative">
                <Input
                  id="edit_staff_new_password"
                  type={showEditPwd ? "text" : "password"}
                  autoComplete="new-password"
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
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showEditPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <ModuleAssignmentChecklist
            role={editForm.role}
            selectedModules={editModules}
            moduleActions={editActions}
            onChangeModules={setEditModules}
            onChangeActions={setEditActions}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={editSaving} onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={editSaving}>
              {editSaving ? "Saving..." : "Save Profile & Work"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
