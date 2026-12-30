import type { UserRole } from "@prisma/client";

export type PortalRoleKey =
  | "super_admin"
  | "admin"
  | "accountant"
  | "admission_handler"
  | "agent";

export interface PortalRoleConfig {
  key: PortalRoleKey;
  dbRole: UserRole;
  label: string;
  description: string;
  allowedDbRoles: UserRole[];
  badgeClass: string;
}

export const PORTAL_ROLES: PortalRoleConfig[] = [
  {
    key: "super_admin",
    dbRole: "SUPER_ADMIN",
    label: "Super Admin",
    description: "Full multi-college consultancy control, settings & reports",
    allowedDbRoles: ["SUPER_ADMIN"],
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  {
    key: "admin",
    dbRole: "COLLEGE_ADMIN",
    label: "Admin",
    description: "College administration, academics, users & admissions oversight",
    allowedDbRoles: ["COLLEGE_ADMIN", "SUPER_ADMIN"],
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  {
    key: "accountant",
    dbRole: "ACCOUNTANT",
    label: "Accountant",
    description: "Fee collection, receipts, ledgers, expenses & payroll",
    allowedDbRoles: ["ACCOUNTANT"],
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    key: "admission_handler",
    dbRole: "ADMISSION_STAFF",
    label: "Admission Handler",
    description: "Website registrations, lead follow-ups, verification & admissions",
    allowedDbRoles: ["ADMISSION_STAFF"],
    badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200",
  },
  {
    key: "agent",
    dbRole: "AGENT",
    label: "Agent Partner",
    description: "Submit students to AMKA EduLink, track college assignment & view own student accounts",
    allowedDbRoles: ["AGENT"],
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
];

export const PORTAL_ROLE_MAP: Record<PortalRoleKey, PortalRoleConfig> =
  Object.fromEntries(PORTAL_ROLES.map((r) => [r.key, r])) as Record<
    PortalRoleKey,
    PortalRoleConfig
  >;

export function parsePortalRole(raw: string | null | undefined): PortalRoleKey | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "super_admin" ||
    normalized === "admin" ||
    normalized === "college_admin" ||
    normalized === "accountant" ||
    normalized === "admission_handler" ||
    normalized === "admission_staff" ||
    normalized === "agent" ||
    normalized === "agent_partner"
  ) {
    if (normalized === "college_admin") return "admin";
    if (normalized === "admission_staff") return "admission_handler";
    if (normalized === "agent_partner") return "agent";
    return normalized as PortalRoleKey;
  }
  return null;
}

export function isRoleAllowedForPortal(
  dbRole: UserRole,
  portalRole: PortalRoleKey
): boolean {
  return PORTAL_ROLE_MAP[portalRole].allowedDbRoles.includes(dbRole);
}
