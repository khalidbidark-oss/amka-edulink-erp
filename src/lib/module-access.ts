import type { UserRole } from "@prisma/client";

export type ModuleGroup =
  | "core"
  | "academic"
  | "admissions"
  | "finance"
  | "operations"
  | "admin";

export interface ModuleActionRights {
  view: boolean;
  create: boolean;
  edit: boolean;
}

export interface ModuleDefinition {
  key: string;
  label: string;
  href: string;
  group: ModuleGroup;
  superAdminOnly?: boolean;
  aliases?: string[];
}

export const MODULE_GROUPS: Array<{ key: ModuleGroup; label: string }> = [
  { key: "core", label: "Overview" },
  { key: "academic", label: "Academic Setup" },
  { key: "admissions", label: "Admissions & People" },
  { key: "finance", label: "Finance & Accounts" },
  { key: "operations", label: "Campus & Operations" },
  { key: "admin", label: "System & Admin" },
];

export const ALL_MODULE_DEFINITIONS: ModuleDefinition[] = [
  // Overview
  { key: "dashboard", label: "Dashboard", href: "/dashboard", group: "core" },
  // Academic Setup
  { key: "universities", label: "Universities", href: "/universities", group: "academic" },
  { key: "colleges", label: "Colleges", href: "/colleges", group: "academic" },
  { key: "sessions", label: "Academic Sessions", href: "/sessions", group: "academic" },
  { key: "courses", label: "Courses", href: "/courses", group: "academic" },
  // Admissions & People
  { key: "approvals", label: "Registrations & Approvals", href: "/approvals", group: "admissions" },
  { key: "leads", label: "Lead CRM", href: "/leads", group: "admissions" },
  { key: "admissions", label: "Online Admissions", href: "/admissions", group: "admissions" },
  { key: "students", label: "Students", href: "/students", group: "admissions" },
  { key: "student_promote", label: "Student Promotion", href: "/students/promote", group: "admissions" },
  { key: "faculty", label: "Faculty & Staff", href: "/faculty", group: "admissions" },
  { key: "agents", label: "Agents", href: "/agents", group: "admissions" },
  // Finance & Accounts
  { key: "fee_structure", label: "Fee Structure", href: "/fee-structure", group: "finance" },
  {
    key: "fee_collection",
    label: "Fee Collection",
    href: "/fee-collection",
    group: "finance",
    aliases: ["/fees", "/receipts"],
  },
  { key: "day_book", label: "Day Book & Petty Cash", href: "/day-book", group: "finance" },
  { key: "accounts", label: "Accounts", href: "/accounts", group: "finance" },
  { key: "payroll", label: "Payroll & Leave", href: "/payroll", group: "finance" },
  // Campus & Operations
  { key: "attendance", label: "Attendance", href: "/attendance", group: "operations" },
  { key: "id_cards", label: "ID Cards", href: "/id-cards", group: "operations" },
  { key: "timetable", label: "Timetable", href: "/timetable", group: "operations" },
  { key: "lms", label: "LMS & Assignments", href: "/lms", group: "operations" },
  { key: "exams", label: "Exams & Results", href: "/exams", group: "operations" },
  { key: "library", label: "Library", href: "/library", group: "operations" },
  {
    key: "hostel_transport",
    label: "Hostel & Transport",
    href: "/hostel-transport",
    group: "operations",
    aliases: ["/hostel"],
  },
  { key: "whatsapp", label: "WhatsApp Alerts", href: "/whatsapp", group: "operations" },
  { key: "reports", label: "Reports & Exports", href: "/reports", group: "operations" },
  { key: "gallery", label: "Gallery / Photos", href: "/gallery", group: "operations" },
  // System & Admin (SUPER_ADMIN only — never assignable to regular workers)
  { key: "settings", label: "Website Settings", href: "/settings", group: "admin", superAdminOnly: true },
  { key: "master_control", label: "Master Control", href: "/master-control", group: "admin", superAdminOnly: true },
  { key: "organizations", label: "Organizations", href: "/organizations", group: "admin", superAdminOnly: true },
  { key: "subscriptions", label: "College Subscriptions", href: "/subscriptions", group: "admin", superAdminOnly: true },
  { key: "users", label: "Users & Roles", href: "/users", group: "admin", superAdminOnly: true },
  { key: "audit_logs", label: "Audit Logs", href: "/audit-logs", group: "admin", superAdminOnly: true },
];

export const ASSIGNABLE_MODULES: ModuleDefinition[] = ALL_MODULE_DEFINITIONS.filter(
  (m) => !m.superAdminOnly
);

export const ASSIGNABLE_MODULE_KEYS = new Set(ASSIGNABLE_MODULES.map((m) => m.key));
export const ALL_MODULE_KEYS = ALL_MODULE_DEFINITIONS.map((m) => m.key);

export const MODULE_MAP: Record<string, ModuleDefinition> = Object.fromEntries(
  ALL_MODULE_DEFINITIONS.map((m) => [m.key, m])
);

export const HREF_TO_MODULE_KEY: Record<string, string> = {
  "/dashboard": "dashboard",
  "/universities": "universities",
  "/colleges": "colleges",
  "/sessions": "sessions",
  "/courses": "courses",
  "/approvals": "approvals",
  "/leads": "leads",
  "/admissions": "admissions",
  "/students": "students",
  "/students/promote": "student_promote",
  "/faculty": "faculty",
  "/agents": "agents",
  "/fee-structure": "fee_structure",
  "/fee-collection": "fee_collection",
  "/fees": "fee_collection",
  "/receipts": "fee_collection",
  "/day-book": "day_book",
  "/accounts": "accounts",
  "/payroll": "payroll",
  "/attendance": "attendance",
  "/id-cards": "id_cards",
  "/timetable": "timetable",
  "/lms": "lms",
  "/exams": "exams",
  "/library": "library",
  "/hostel-transport": "hostel_transport",
  "/hostel": "hostel_transport",
  "/whatsapp": "whatsapp",
  "/reports": "reports",
  "/gallery": "gallery",
  "/settings": "settings",
  "/master-control": "master_control",
  "/organizations": "organizations",
  "/subscriptions": "subscriptions",
  "/users": "users",
  "/audit-logs": "audit_logs",
};

export interface ModulePreset {
  id: string;
  label: string;
  description: string;
  modules: string[];
}

export const MODULE_PRESETS: ModulePreset[] = [
  {
    id: "admission_desk",
    label: "Admission Desk Preset",
    description: "Registrations, Leads, Admissions, Students, Day Book",
    modules: ["approvals", "leads", "admissions", "students", "day_book"],
  },
  {
    id: "fee_accounts",
    label: "Fee & Accounts Preset",
    description: "Fee Structure, Fee Collection, Day Book, Accounts, Reports",
    modules: ["fee_structure", "fee_collection", "day_book", "accounts", "reports"],
  },
  {
    id: "college_admin",
    label: "College Admin Preset",
    description: "All operational & academic modules",
    modules: ASSIGNABLE_MODULES.map((m) => m.key),
  },
  {
    id: "day_book_only",
    label: "Day Book Only",
    description: "Strictly Day Book & Petty Cash entry",
    modules: ["day_book"],
  },
];

export function getDefaultModulesForRole(role: UserRole | string): string[] {
  const r = String(role ?? "").trim().toUpperCase();
  switch (r) {
    case "SUPER_ADMIN":
      return ALL_MODULE_KEYS;
    case "ORG_ADMIN":
      return ASSIGNABLE_MODULES.filter((m) => m.key !== "agents").map((m) => m.key);
    case "COLLEGE_ADMIN":
      return ASSIGNABLE_MODULES.map((m) => m.key);
    case "ADMISSION_STAFF":
      return [
        "dashboard",
        "colleges",
        "sessions",
        "courses",
        "approvals",
        "leads",
        "admissions",
        "students",
        "faculty",
        "agents",
        "fee_structure",
        "day_book",
        "id_cards",
        "whatsapp",
        "reports",
        "gallery",
      ];
    case "ACCOUNTANT":
      return [
        "dashboard",
        "colleges",
        "sessions",
        "courses",
        "admissions",
        "students",
        "faculty",
        "agents",
        "fee_structure",
        "fee_collection",
        "day_book",
        "accounts",
        "payroll",
        "hostel_transport",
        "whatsapp",
        "reports",
      ];
    case "AGENT":
      return ["dashboard", "courses", "leads", "admissions", "students", "agents"];
    case "TEACHER_STAFF":
      return [
        "dashboard",
        "courses",
        "students",
        "faculty",
        "payroll",
        "attendance",
        "id_cards",
        "timetable",
        "lms",
        "exams",
        "library",
        "gallery",
      ];
    case "LIBRARIAN":
      return ["dashboard", "faculty", "payroll", "library", "reports", "gallery"];
    case "HOSTEL_TRANSPORT_MANAGER":
      return ["dashboard", "students", "faculty", "payroll", "hostel_transport", "gallery"];
    case "STUDENT":
      return [
        "dashboard",
        "courses",
        "admissions",
        "students",
        "fee_collection",
        "attendance",
        "id_cards",
        "timetable",
        "lms",
        "exams",
        "library",
        "hostel_transport",
      ];
    default:
      return ["dashboard"];
  }
}

export function sanitizeAssignedModules(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const key = String(item ?? "").trim();
    if (ASSIGNABLE_MODULE_KEYS.has(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function sanitizeModuleActions(
  raw: unknown
): Record<string, ModuleActionRights> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, ModuleActionRights> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ASSIGNABLE_MODULE_KEYS.has(k) || !v || typeof v !== "object") continue;
    const obj = v as Record<string, unknown>;
    out[k] = {
      view: obj.view !== false,
      create: Boolean(obj.create),
      edit: Boolean(obj.edit),
    };
  }
  return out;
}

export function sanitizeAssignedCollegeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = String(item ?? "").trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function resolveEffectiveModules(
  role: UserRole | string,
  assignedModules: unknown
): string[] {
  if (String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN") {
    return ALL_MODULE_KEYS;
  }
  const parsed = sanitizeAssignedModules(assignedModules);
  if (parsed !== null) {
    return parsed;
  }
  return getDefaultModulesForRole(role);
}

export function getFirstAccessibleRoute(
  role: UserRole | string,
  effectiveModules: string[]
): string {
  const normalizedRole = String(role ?? "").trim().toUpperCase();
  if (normalizedRole === "SUPER_ADMIN") {
    return "/dashboard";
  }
  if (normalizedRole === "AGENT") {
    return "/agent-portal";
  }
  if (normalizedRole === "STUDENT") {
    return "/student-portal";
  }
  if (effectiveModules.includes("dashboard")) {
    return "/dashboard";
  }
  for (const def of ALL_MODULE_DEFINITIONS) {
    if (effectiveModules.includes(def.key)) {
      return def.href;
    }
  }
  return "/security";
}

export function getModuleKeyForPath(pathname: string): string | null {
  const clean = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/students/promote" || clean.startsWith("/students/promote/")) {
    return "student_promote";
  }
  if (HREF_TO_MODULE_KEY[clean]) return HREF_TO_MODULE_KEY[clean];
  for (const def of ALL_MODULE_DEFINITIONS) {
    if (clean === def.href || clean.startsWith(`${def.href}/`)) {
      return def.key;
    }
    if (def.aliases) {
      for (const alias of def.aliases) {
        if (clean === alias || clean.startsWith(`${alias}/`)) {
          return def.key;
        }
      }
    }
  }
  return null;
}

/**
 * Maps fine-grained ERP permission strings to the canonical ModuleKey.
 * Pure reference-lookup reads (`universities:read`, `colleges:read`, `sessions:read`,
 * `courses:read`) are intentionally kept available as dropdown lookups so assigned
 * workers can pick a college/course/session inside Admission or Fee forms.
 */
export function permissionToModuleKey(
  permission: string
): { moduleKey: string; action: "view" | "create" | "edit" | "delete" } | null {
  const [prefix, verb] = permission.split(":");
  const action: "view" | "create" | "edit" | "delete" =
    verb === "delete"
      ? "delete"
      : verb === "create" || verb === "upload"
        ? "create"
        : verb === "read" || verb === "export"
          ? "view"
          : "edit";

  // Keep master dropdown reads open for assigned operational workers
  if (
    action === "view" &&
    ["universities", "colleges", "sessions", "courses"].includes(prefix)
  ) {
    return null;
  }

  switch (prefix) {
    case "universities":
      return { moduleKey: "universities", action };
    case "colleges":
      return { moduleKey: "colleges", action };
    case "sessions":
      return { moduleKey: "sessions", action };
    case "courses":
      return { moduleKey: "courses", action };
    case "leads":
      return { moduleKey: "leads", action };
    case "admissions":
    case "documents":
      return { moduleKey: "admissions", action };
    case "students":
      return { moduleKey: "students", action };
    case "agents":
    case "commissions":
      return { moduleKey: "agents", action };
    case "fees_structure":
      return { moduleKey: "fee_structure", action };
    case "fees":
    case "receipts":
      return { moduleKey: "fee_collection", action };
    case "daybook":
      return { moduleKey: "day_book", action };
    case "accounts":
      return { moduleKey: "accounts", action };
    case "payroll":
    case "leaves":
      return { moduleKey: "payroll", action };
    case "attendance":
      return { moduleKey: "attendance", action };
    case "idcards":
      return { moduleKey: "id_cards", action };
    case "timetable":
      return { moduleKey: "timetable", action };
    case "lms":
      return { moduleKey: "lms", action };
    case "exams":
      return { moduleKey: "exams", action };
    case "library":
      return { moduleKey: "library", action };
    case "hostel":
      return { moduleKey: "hostel_transport", action };
    case "whatsapp":
      return { moduleKey: "whatsapp", action };
    case "reports":
      return { moduleKey: "reports", action };
    case "gallery":
      return { moduleKey: "gallery", action };
    case "settings":
      return { moduleKey: "settings", action };
    case "users":
      return { moduleKey: "users", action };
    case "audit":
      return { moduleKey: "audit_logs", action };
    default:
      return null;
  }
}

export function checkModuleActionAllowed(params: {
  role: UserRole | string;
  effectiveModules: string[];
  moduleActions: Record<string, ModuleActionRights> | null;
  moduleKey: string;
  action?: "view" | "create" | "edit" | "delete";
}): boolean {
  const roleUpper = String(params.role ?? "").trim().toUpperCase();
  if (roleUpper === "SUPER_ADMIN") return true;

  const action = params.action ?? "view";
  if (action === "delete") return false;
  if (["settings", "users", "audit_logs"].includes(params.moduleKey)) {
    return false;
  }
  if (!params.effectiveModules.includes(params.moduleKey)) {
    return false;
  }
  if (action === "view") return true;

  // If explicit per-module action flags exist for this module, honor them strictly
  const rights = params.moduleActions?.[params.moduleKey];
  if (rights) {
    return action === "create" ? Boolean(rights.create) : Boolean(rights.edit);
  }
  // Backward compat: if no granular action map saved, allow normal role work inside assigned modules
  return true;
}
