"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  FileText,
  GitBranch,
  History,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  AcademicCascadeSelector,
  fetchMasterOptions,
  type AcademicCascadeValue,
} from "@/components/shared/AcademicCascadeSelector";
import { STANDARD_15_ACTIONS, type StandardAction } from "@/lib/permission-engine";
import { cn } from "@/lib/utils";

interface ModuleVersionRow {
  id: string;
  version: string;
  status: string;
  changelog: string | null;
  publishedAt: string | null;
}

interface ModuleRow {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  route: string;
  currentVersion: string;
  status: string;
  isCore: boolean;
  isRentableToColleges: boolean;
  versions: ModuleVersionRow[];
  features: Array<{ id: string; featureCode: string; name: string; isEnabled: boolean }>;
  _count: { assignments: number };
}

interface AssignmentRow {
  id: string;
  moduleId: string;
  scopeLevel: string;
  organizationId: string | null;
  collegeId: string | null;
  courseId: string | null;
  targetRole: string | null;
  targetUserId: string | null;
  allowedActionsJson: string[];
  deniedActionsJson: string[];
  status: string;
  startsAt: string | null;
  expiresAt: string | null;
  module: { id: string; code: string; name: string; route: string };
}

interface HistoryRow {
  id: string;
  action: string;
  reason: string | null;
  createdAt: string;
  module: { code: string; name: string };
}

interface UserOption {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

interface OrgOption {
  id: string;
  code: string;
  name: string;
}

interface SearchResult {
  type: string;
  label: string;
  href: string;
}

interface MatrixRow {
  action: StandardAction;
  allowed: boolean;
  reason: string;
  trace: string[];
}

type TabKey =
  | "overview"
  | "registry"
  | "assignments"
  | "simulator"
  | "workflows"
  | "forms"
  | "notifications";

const QUICK_LAUNCH_LINKS = [
  { title: "Organizations", desc: "Multi-org tenants & ORG_ADMIN", href: "/organizations" },
  { title: "Accounting Master", desc: "CoA, Voucher Types, FY Locks & Cost Centres", href: "/accounting-master" },
  { title: "College Subscriptions", desc: "Rented colleges, plans & branding", href: "/subscriptions" },
  { title: "Colleges & Campuses", desc: "Affiliated colleges, campuses, sections", href: "/colleges" },
  { title: "Courses & Subjects", desc: "Master courses & academic subjects", href: "/courses" },
  { title: "Academic Sessions", desc: "Global & college-wise sessions", href: "/sessions" },
  { title: "Users & Roles", desc: "Staff credentials & module rights", href: "/users" },
  { title: "Audit Logs", desc: "Correlation ID & entity audit trail", href: "/audit-logs" },
  { title: "Website Settings", desc: "Global branding, logo & Cloudinary", href: "/settings" },
];

export function MasterControlClient() {
  const [activeTab, setActiveTab] = React.useState<TabKey>("overview");
  const [loading, setLoading] = React.useState(true);
  const [modules, setModules] = React.useState<ModuleRow[]>([]);
  const [counts, setCounts] = React.useState({
    organizations: 0,
    colleges: 0,
    campuses: 0,
    courses: 0,
    users: 0,
    modules: 0,
  });

  // Search
  const [searchQ, setSearchQ] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<SearchResult[]>([]);

  // Assignments & History
  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [history, setHistory] = React.useState<HistoryRow[]>([]);
  const [users, setUsers] = React.useState<UserOption[]>([]);
  const [roles, setRoles] = React.useState<string[]>([]);
  const [orgs, setOrgs] = React.useState<OrgOption[]>([]);

  // Version Publish Modal
  const [verTarget, setVerTarget] = React.useState<ModuleRow | null>(null);
  const [newVer, setNewVer] = React.useState("1.1.0");
  const [verChangelog, setVerChangelog] = React.useState("");

  // Create Assignment Modal
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [assignModuleId, setAssignModuleId] = React.useState("");
  const [scopeLevel, setScopeLevel] = React.useState<
    "PLATFORM" | "ORGANIZATION" | "COLLEGE" | "COURSE" | "ROLE" | "USER"
  >("ROLE");
  const [assignOrgId, setAssignOrgId] = React.useState("");
  const [cascade, setCascade] = React.useState<AcademicCascadeValue>({
    collegeId: "",
    sessionId: "",
    courseId: "",
    department: "",
    year: "",
    subjectId: "",
  });
  const [targetRole, setTargetRole] = React.useState("COLLEGE_ADMIN");
  const [targetUserId, setTargetUserId] = React.useState("");
  const [allowedActions, setAllowedActions] = React.useState<StandardAction[]>(["view"]);
  const [deniedActions, setDeniedActions] = React.useState<StandardAction[]>([]);
  const [startsAt, setStartsAt] = React.useState("");
  const [expiresAt, setExpiresAt] = React.useState("");
  const [assignReason, setAssignReason] = React.useState("");

  // Permission Simulator
  const [simUserId, setSimUserId] = React.useState("");
  const [simModuleCode, setSimModuleCode] = React.useState("students");
  const [simMatrix, setSimMatrix] = React.useState<MatrixRow[]>([]);
  const [simLoading, setSimLoading] = React.useState(false);
  const [defaultNewTab, setDefaultNewTab] = React.useState(true);

  // Phase 5: Workflows, Form Builder & Notification Templates
  const [workflows, setWorkflows] = React.useState<
    Array<{
      id: string;
      code: string;
      name: string;
      entityType: string;
      version: number;
      steps: Array<{ id: string; stepOrder: number; stepName: string; assignedRole: string; slaHours: number | null }>;
    }>
  >([]);
  const [wfInstances, setWfInstances] = React.useState<
    Array<{
      id: string;
      entityType: string;
      entityId: string;
      status: string;
      currentStepOrder: number;
      workflow: { code: string; name: string };
    }>
  >([]);
  const [dynForms, setDynForms] = React.useState<
    Array<{ id: string; code: string; name: string; targetForm: string; version: number; fieldsSchemaJson: unknown[] }>
  >([]);
  const [notifTemplates, setNotifTemplates] = React.useState<
    Array<{ id: string; code: string; name: string; channel: string; subject: string | null; bodyTemplate: string; isActive: boolean }>
  >([]);
  const [formCode, setFormCode] = React.useState("STUDENT_ADMISSION_EXTRA");
  const [formName, setFormName] = React.useState("Additional Admission Fields");
  const [formCascade, setFormCascade] = React.useState<AcademicCascadeValue>({
    collegeId: "",
    sessionId: "",
    courseId: "",
    department: "",
    year: "",
    subjectId: "",
  });
  const [newFieldKey, setNewFieldKey] = React.useState("");
  const [newFieldLabel, setNewFieldLabel] = React.useState("");
  const [newFieldType, setNewFieldType] = React.useState("text");
  const [newFieldRequired, setNewFieldRequired] = React.useState(false);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [modRes, assignRes, histRes, masterOpts, navRes, wfRes, formRes, tplRes] = await Promise.all([
        fetch("/api/v1/master/modules", { cache: "no-store" }),
        fetch("/api/v1/master/assignments", { cache: "no-store" }),
        fetch("/api/v1/master/assignments/history", { cache: "no-store" }),
        fetchMasterOptions(true),
        fetch("/api/v1/navigation", { cache: "no-store" }),
        fetch("/api/v1/master/workflows", { cache: "no-store" }),
        fetch("/api/v1/master/forms", { cache: "no-store" }),
        fetch("/api/v1/master/notification-templates", { cache: "no-store" }),
      ]);
      const modJson = await modRes.json();
      const assignJson = await assignRes.json();
      const histJson = await histRes.json();
      if (navRes.ok) {
        const navJson = await navRes.json();
        if (typeof navJson.defaultOpenInNewTab === "boolean") {
          setDefaultNewTab(navJson.defaultOpenInNewTab);
        }
      }
      if (wfRes.ok) {
        const wfJson = await wfRes.json();
        setWorkflows(wfJson.workflows ?? []);
        setWfInstances(wfJson.instances ?? []);
      }
      if (formRes.ok) {
        const formJson = await formRes.json();
        setDynForms(formJson.forms ?? []);
      }
      if (tplRes.ok) {
        const tplJson = await tplRes.json();
        setNotifTemplates(tplJson.templates ?? []);
      }

      if (modRes.ok) {
        setModules(modJson.modules ?? []);
        if (modJson.counts) setCounts(modJson.counts);
      }
      if (assignRes.ok) {
        setAssignments(assignJson.assignments ?? []);
        setUsers(assignJson.users ?? []);
        setRoles(assignJson.roles ?? []);
        if (!simUserId && assignJson.users?.[0]) setSimUserId(assignJson.users[0].id);
      }
      if (histRes.ok) {
        setHistory(histJson.history ?? []);
      }
      const orgList = (masterOpts as unknown as { organizations?: OrgOption[] })?.organizations;
      if (Array.isArray(orgList)) setOrgs(orgList);
    } catch {
      toast.error("Failed to load Master Control data");
    } finally {
      setLoading(false);
    }
  }, [simUserId]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Debounced Global Search
  React.useEffect(() => {
    if (searchQ.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/v1/master/search?q=${encodeURIComponent(searchQ.trim())}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results ?? []);
        }
      } catch {
        // Ignore search error
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQ]);

  async function handleUpdateModuleStatus(mod: ModuleRow, status: string) {
    try {
      const res = await fetch("/api/v1/master/modules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: mod.id, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success(`${mod.name} status set to ${status}`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handlePublishVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!verTarget) return;
    try {
      const res = await fetch(`/api/v1/master/modules/${verTarget.id}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: newVer,
          changelog: verChangelog || null,
          status: "PUBLISHED",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success(`Published ${verTarget.name} v${newVer}`);
      setVerTarget(null);
      setVerChangelog("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Publish failed");
    }
  }

  async function handleRollback(mod: ModuleRow, version: string) {
    try {
      const res = await fetch(`/api/v1/master/modules/${mod.id}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version, reason: "Master Control 1-click rollback" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Rollback failed");
      toast.success(`Rolled back ${mod.name} to v${version}`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rollback failed");
    }
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/v1/master/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: assignModuleId || modules[0]?.id,
          scopeLevel,
          organizationId: scopeLevel === "ORGANIZATION" ? assignOrgId || null : null,
          collegeId:
            scopeLevel === "COLLEGE" || scopeLevel === "COURSE"
              ? cascade.collegeId || null
              : null,
          courseId: scopeLevel === "COURSE" ? cascade.courseId || null : null,
          targetRole: scopeLevel === "ROLE" ? targetRole : null,
          targetUserId: scopeLevel === "USER" ? targetUserId || null : null,
          allowedActions,
          deniedActions,
          startsAt: startsAt || null,
          expiresAt: expiresAt || null,
          reason: assignReason || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Assignment failed");
      toast.success("Module assignment saved & logged");
      setAssignOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Assignment failed");
    }
  }

  async function handleAssignmentStatus(row: AssignmentRow, status: "ACTIVE" | "SUSPENDED" | "REVOKED") {
    try {
      const res = await fetch(`/api/v1/master/assignments/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      toast.success(`Assignment ${status}`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function runSimulator() {
    if (!simUserId || !simModuleCode) return;
    setSimLoading(true);
    try {
      const res = await fetch("/api/v1/master/permissions/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: simUserId, moduleCode: simModuleCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Evaluation failed");
      setSimMatrix(data.matrix ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Simulator failed");
    } finally {
      setSimLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Global Cross-Master Search */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-blue-800" />
            Master Control Center
          </h1>
          <p className="text-sm text-slate-500">
            Platform Governance: Module Registry, Versioning, 15-Action Assignments &amp; RBAC/ABAC Simulator.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
          <Input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Global search (orgs, colleges, courses, modules, users)..."
            className="pl-9"
          />
          {searchResults.length > 0 && (
            <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg max-h-72 overflow-y-auto divide-y divide-slate-100">
              {searchResults.map((r, i) => (
                <Link
                  key={`${r.type}-${i}`}
                  href={r.href}
                  onClick={() => setSearchQ("")}
                  className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <span className="font-medium text-slate-800 truncate">{r.label}</span>
                  <Badge variant="default">{r.type}</Badge>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { key: "overview", label: "Overview & Quick Launch", icon: Layers },
            { key: "registry", label: "Module Registry & Versions", icon: GitBranch },
            { key: "assignments", label: "Master Assignment Engine", icon: Sliders },
            { key: "simulator", label: "Permission Simulator (15 Actions)", icon: Lock },
            { key: "workflows", label: "Workflows", icon: Workflow },
            { key: "forms", label: "Form Builder", icon: FileText },
            { key: "notifications", label: "Notifications & Templates", icon: Bell },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                activeTab === tab.key
                  ? "bg-blue-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
        <Button variant="outline" size="sm" onClick={loadAll} disabled={loading} className="ml-auto">
          <RefreshCw className="h-3.5 w-3.5 mr-1" />
          Refresh
        </Button>
      </div>

      {/* TAB 1: Overview & Quick Launch */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Platform Navigation Preference — Default Open Modules in New Browser Tab
              </p>
              <p className="text-[11px] text-slate-500">
                Keeps the Dashboard open while users work across modules in separate refresh-safe tabs.
              </p>
            </div>
            <Button
              size="sm"
              variant={defaultNewTab ? "default" : "outline"}
              onClick={async () => {
                const next = !defaultNewTab;
                const res = await fetch("/api/v1/navigation", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ defaultOpenInNewTab: next }),
                });
                if (res.ok) {
                  setDefaultNewTab(next);
                  toast.success(`Default New Tab mode set to ${next ? "ON" : "OFF"}`);
                }
              }}
            >
              Default New Tab: {defaultNewTab ? "ON" : "OFF"}
            </Button>
          </Card>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: "Organizations", val: counts.organizations },
              { label: "Colleges", val: counts.colleges },
              { label: "Campuses", val: counts.campuses },
              { label: "Master Courses", val: counts.courses },
              { label: "Registered Modules", val: counts.modules },
              { label: "Active Users", val: counts.users },
            ].map((k) => (
              <Card key={k.label} className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">{k.label}</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{k.val}</p>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {QUICK_LAUNCH_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                target={defaultNewTab ? "_blank" : undefined}
                rel={defaultNewTab ? "noopener noreferrer" : undefined}
              >
                <Card className="p-4 h-full hover:border-blue-300 hover:shadow-sm transition-all flex flex-col justify-between">
                  <div>
                    <p className="font-bold text-sm text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-1">{item.desc}</p>
                  </div>
                  <span className="mt-3 inline-flex items-center text-xs font-semibold text-blue-700">
                    Open Module <ArrowRight className="h-3.5 w-3.5 ml-1" />
                  </span>
                </Card>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: Module Registry & Versions */}
      {activeTab === "registry" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Module</th>
                  <th className="px-4 py-3 font-semibold">Category &amp; Scope</th>
                  <th className="px-4 py-3 font-semibold">Version</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modules.map((mod) => (
                  <tr key={mod.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{mod.name}</p>
                      <p className="text-xs text-slate-500">
                        {mod.code} · {mod.route}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="text-slate-700 font-medium">{mod.category}</p>
                      <Badge variant={mod.isRentableToColleges ? "info" : "warning"}>
                        {mod.isRentableToColleges ? "Rentable to Colleges" : "AMKA HQ Only"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-bold text-slate-900">v{mod.currentVersion}</p>
                      {mod.versions.length > 1 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {mod.versions
                            .filter((v) => v.version !== mod.currentVersion)
                            .slice(0, 2)
                            .map((v) => (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => handleRollback(mod, v.version)}
                                className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-amber-100 cursor-pointer"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                v{v.version}
                              </button>
                            ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Select
                        value={mod.status}
                        onChange={(e) => handleUpdateModuleStatus(mod, e.target.value)}
                        className="w-36 text-xs"
                      >
                        <option value="PUBLISHED">PUBLISHED</option>
                        <option value="DRAFT">DRAFT</option>
                        <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                        <option value="UNPUBLISHED">UNPUBLISHED</option>
                        <option value="DEPRECATED">DEPRECATED</option>
                        <option value="ARCHIVED">ARCHIVED</option>
                      </Select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setVerTarget(mod);
                          setNewVer("1.1.0");
                        }}
                      >
                        <GitBranch className="h-3.5 w-3.5 mr-1" />
                        Publish Version
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: Master Assignment Engine */}
      {activeTab === "assignments" && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <p className="text-sm text-slate-600">
              Hierarchical RBAC + ABAC overrides (`Organization → College → Course → Role → User`).
            </p>
            <Button
              size="sm"
              onClick={() => {
                setAssignModuleId(modules[0]?.id ?? "");
                setAssignOpen(true);
              }}
            >
              <Plus className="h-4 w-4 mr-1" />
              New Module Assignment
            </Button>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Module</th>
                    <th className="px-4 py-3 font-semibold">Scope &amp; Target</th>
                    <th className="px-4 py-3 font-semibold">Allowed / Denied Actions</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assignments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No explicit override assignments yet — baseline role &amp; subscription rules apply.
                      </td>
                    </tr>
                  ) : (
                    assignments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {a.module.name}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <Badge variant="info">{a.scopeLevel}</Badge>
                          <p className="mt-1">
                            {a.targetRole || a.targetUserId || a.collegeId || a.organizationId || "Global"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="text-emerald-700 font-medium">
                            Allow: {(a.allowedActionsJson ?? []).join(", ")}
                          </p>
                          {(a.deniedActionsJson ?? []).length > 0 && (
                            <p className="text-rose-600">
                              Deny: {a.deniedActionsJson.join(", ")}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={a.status === "ACTIVE" ? "success" : "danger"}>
                            {a.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1">
                            {a.status === "ACTIVE" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleAssignmentStatus(a, "SUSPENDED")}
                              >
                                Suspend
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleAssignmentStatus(a, "ACTIVE")}
                              >
                                Reactivate
                              </Button>
                            )}
                            {a.status !== "REVOKED" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleAssignmentStatus(a, "REVOKED")}
                                className="text-red-600"
                              >
                                Revoke
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Recent Assignment &amp; Version History
            </h3>
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
              {history.map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900">{h.action}</span> ·{" "}
                    <span className="text-blue-700 font-medium">{h.module.name}</span>
                    {h.reason && <span className="text-slate-500"> — {h.reason}</span>}
                  </div>
                  <span className="text-slate-400 shrink-0">
                    {new Date(h.createdAt).toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: Permission Simulator */}
      {activeTab === "simulator" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-72">
              <Label>Select User</Label>
              <Select value={simUserId} onChange={(e) => setSimUserId(e.target.value)}>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role})
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-64">
              <Label>Select Module</Label>
              <Select value={simModuleCode} onChange={(e) => setSimModuleCode(e.target.value)}>
                {modules.map((m) => (
                  <option key={m.id} value={m.code}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </Select>
            </div>
            <Button onClick={runSimulator} disabled={simLoading}>
              {simLoading ? "Evaluating..." : "Evaluate 15 Actions"}
            </Button>
          </div>

          {simMatrix.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
              {simMatrix.map((row) => (
                <div
                  key={row.action}
                  className={cn(
                    "rounded-lg border p-3 text-xs space-y-1",
                    row.allowed
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-rose-200 bg-rose-50/60"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase text-slate-900">{row.action}</span>
                    {row.allowed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Lock className="h-4 w-4 text-rose-600" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">{row.reason}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* TAB 5: Workflows */}
      {activeTab === "workflows" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {workflows.map((wf) => (
              <Card key={wf.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900 text-sm">{wf.name}</p>
                    <p className="text-xs text-slate-500">
                      {wf.code} · {wf.entityType} · v{wf.version}
                    </p>
                  </div>
                  <Badge variant="info">{wf.steps.length} Steps</Badge>
                </div>
                <div className="space-y-1.5">
                  {wf.steps.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span>
                        <strong>#{s.stepOrder}</strong> {s.stepName}
                      </span>
                      <span className="text-slate-500">
                        {s.assignedRole} {s.slaHours ? `· ${s.slaHours}h SLA` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Card className="p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Active Workflow Instances ({wfInstances.length})
            </h3>
            {wfInstances.length === 0 ? (
              <p className="text-xs text-slate-500">No active workflow instances yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {wfInstances.map((inst) => (
                  <div key={inst.id} className="py-2 flex items-center justify-between">
                    <span>
                      <strong>{inst.workflow.name}</strong> · {inst.entityType} ({inst.entityId})
                    </span>
                    <Badge variant={inst.status === "APPROVED" ? "success" : "warning"}>
                      {inst.status} · Step {inst.currentStepOrder}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 6: Dynamic Form Builder */}
      {activeTab === "forms" && (
        <div className="space-y-4">
          <Card className="p-4 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Add Custom Field to Student Admission Form (SSOT)
            </h3>
            <AcademicCascadeSelector
              value={formCascade}
              onChange={setFormCascade}
              showCollege={true}
              showCourse={true}
              allowAllOption={true}
            />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const existing = dynForms.find((f) => f.code === formCode);
                const prevFields = Array.isArray(existing?.fieldsSchemaJson)
                  ? existing.fieldsSchemaJson
                  : [];
                const nextFields = [
                  ...prevFields,
                  {
                    key: newFieldKey.trim().toLowerCase().replace(/\s+/g, "_"),
                    label: newFieldLabel.trim(),
                    type: newFieldType,
                    required: newFieldRequired,
                    order: prevFields.length + 1,
                  },
                ];
                const res = await fetch("/api/v1/master/forms", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    code: formCode,
                    name: formName,
                    targetForm: "STUDENT_ADMISSION",
                    collegeId: formCascade.collegeId || null,
                    fields: nextFields,
                  }),
                });
                if (res.ok) {
                  toast.success("Custom field added & form version incremented");
                  setNewFieldKey("");
                  setNewFieldLabel("");
                  await loadAll();
                } else {
                  toast.error("Failed to save form field");
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
            >
              <div>
                <Label>Form Code</Label>
                <Input value={formCode} onChange={(e) => setFormCode(e.target.value)} required />
              </div>
              <div>
                <Label>Field Key</Label>
                <Input
                  value={newFieldKey}
                  onChange={(e) => setNewFieldKey(e.target.value)}
                  placeholder="e.g. hostel_needed"
                  required
                />
              </div>
              <div>
                <Label>Field Label</Label>
                <Input
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="Hostel Required?"
                  required
                />
              </div>
              <div>
                <Label>Type</Label>
                <Select value={newFieldType} onChange={(e) => setNewFieldType(e.target.value)}>
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                  <option value="email">Email</option>
                  <option value="phone">Phone</option>
                  <option value="checkbox">Checkbox</option>
                  <option value="textarea">Textarea</option>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={newFieldRequired}
                    onChange={(e) => setNewFieldRequired(e.target.checked)}
                  />
                  Req
                </label>
                <Button type="submit" size="sm">
                  Add Field
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Configured Dynamic Forms ({dynForms.length})
            </h3>
            {dynForms.map((f) => (
              <div key={f.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>{f.name} ({f.code})</span>
                  <Badge variant="info">
                    v{f.version} · {Array.isArray(f.fieldsSchemaJson) ? f.fieldsSchemaJson.length : 0} fields
                  </Badge>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* TAB 7: Notification Templates */}
      {activeTab === "notifications" && (
        <Card className="p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Central Notification Templates ({notifTemplates.length})
          </h3>
          <div className="divide-y divide-slate-100">
            {notifTemplates.map((t) => (
              <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 max-w-2xl">
                  <p className="font-bold text-slate-900">
                    {t.name} ({t.code}) <Badge variant="info" className="ml-1">{t.channel}</Badge>
                  </p>
                  <p className="text-slate-600">{t.bodyTemplate}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const res = await fetch("/api/v1/master/notification-templates", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: t.id, isActive: !t.isActive }),
                    });
                    if (res.ok) {
                      toast.success("Template updated");
                      await loadAll();
                    }
                  }}
                >
                  {t.isActive ? "Active" : "Disabled"}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Publish Version Modal */}
      <Modal
        open={Boolean(verTarget)}
        onClose={() => setVerTarget(null)}
        title={`Publish Version — ${verTarget?.name ?? ""}`}
      >
        <form onSubmit={handlePublishVersion} className="space-y-4">
          <div>
            <Label>Version Tag *</Label>
            <Input value={newVer} onChange={(e) => setNewVer(e.target.value)} required />
          </div>
          <div>
            <Label>Changelog</Label>
            <Input
              value={verChangelog}
              onChange={(e) => setVerChangelog(e.target.value)}
              placeholder="Summary of changes..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVerTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">Publish Version</Button>
          </div>
        </form>
      </Modal>

      {/* New Assignment Modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Module & 15-Action Permissions"
        size="xl"
      >
        <form onSubmit={handleCreateAssignment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Module *</Label>
              <Select
                value={assignModuleId}
                onChange={(e) => setAssignModuleId(e.target.value)}
                required
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Scope Level *</Label>
              <Select
                value={scopeLevel}
                onChange={(e) =>
                  setScopeLevel(
                    e.target.value as
                      | "PLATFORM"
                      | "ORGANIZATION"
                      | "COLLEGE"
                      | "COURSE"
                      | "ROLE"
                      | "USER"
                  )
                }
              >
                <option value="PLATFORM">PLATFORM</option>
                <option value="ORGANIZATION">ORGANIZATION</option>
                <option value="COLLEGE">COLLEGE</option>
                <option value="COURSE">COURSE</option>
                <option value="ROLE">ROLE</option>
                <option value="USER">USER</option>
              </Select>
            </div>
          </div>

          {scopeLevel === "ORGANIZATION" && (
            <div>
              <Label>Organization *</Label>
              <Select value={assignOrgId} onChange={(e) => setAssignOrgId(e.target.value)} required>
                <option value="">Select Organization...</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </Select>
            </div>
          )}

          {(scopeLevel === "COLLEGE" || scopeLevel === "COURSE") && (
            <AcademicCascadeSelector
              value={cascade}
              onChange={setCascade}
              showCollege={true}
              showCourse={scopeLevel === "COURSE"}
              allowAllOption={false}
            />
          )}

          {scopeLevel === "ROLE" && (
            <div>
              <Label>Target Role *</Label>
              <Select value={targetRole} onChange={(e) => setTargetRole(e.target.value)}>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {scopeLevel === "USER" && (
            <div>
              <Label>Target User *</Label>
              <Select value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)} required>
                <option value="">Select User...</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label className="mb-1.5 block">Allowed Actions (15-Action Standard)</Label>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {STANDARD_15_ACTIONS.map((act) => {
                const checked = allowedActions.includes(act);
                return (
                  <label
                    key={act}
                    className="flex items-center gap-1.5 rounded border border-slate-200 px-2 py-1 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAllowedActions((prev) =>
                          checked ? prev.filter((x) => x !== act) : [...prev, act]
                        )
                      }
                    />
                    <span className="capitalize">{act}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <Label className="mb-1.5 block text-rose-700">Explicitly Denied Actions (Override)</Label>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {STANDARD_15_ACTIONS.map((act) => {
                const checked = deniedActions.includes(act);
                return (
                  <label
                    key={act}
                    className="flex items-center gap-1.5 rounded border border-rose-200 px-2 py-1 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setDeniedActions((prev) =>
                          checked ? prev.filter((x) => x !== act) : [...prev, act]
                        )
                      }
                    />
                    <span className="capitalize">{act}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Starts At (Optional)</Label>
              <Input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div>
              <Label>Expires At (Optional)</Label>
              <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </div>
            <div>
              <Label>Reason</Label>
              <Input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="Audit reason..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Assignment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
