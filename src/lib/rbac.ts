import type { UserRole } from "@prisma/client";

export type Permission =
  // Phase 1
  | "universities:read"
  | "universities:write"
  | "colleges:read"
  | "colleges:write"
  | "sessions:read"
  | "sessions:write"
  | "courses:read"
  | "courses:write"
  | "fees_structure:read"
  | "fees_structure:write"
  | "users:read"
  | "users:write"
  | "users:create"
  | "users:update"
  | "users:delete"
  | "users:manage"
  | "users:reveal_password"
  | "users:reset_password"
  | "audit:read"
  | "reports:export"
  // Phase 2
  | "leads:read"
  | "leads:write"
  | "leads:convert"
  | "admissions:read"
  | "admissions:write"
  | "admissions:verify"
  | "admissions:confirm"
  | "documents:read"
  | "documents:upload"
  | "documents:verify"
  | "students:read"
  | "agents:read"
  | "agents:manage"
  | "commissions:read"
  | "commissions:manage"
  | "commissions:payout"
  // Phase 3
  | "fees:read"
  | "fees:manage"
  | "fees:pay"
  | "receipts:read"
  | "daybook:read"
  | "daybook:write"
  | "daybook:verify"
  | "accounts:read"
  | "accounts:write"
  // Phase 4
  | "attendance:read"
  | "attendance:mark"
  | "idcards:read"
  | "idcards:manage"
  | "timetable:read"
  | "timetable:write"
  | "lms:read"
  | "lms:manage"
  | "lms:submit"
  // Phase 5
  | "exams:read"
  | "exams:manage"
  | "exams:marks"
  | "exams:publish"
  | "library:read"
  | "library:manage"
  // Phase 6
  | "payroll:read"
  | "payroll:manage"
  | "payroll:approve"
  | "leaves:apply"
  | "leaves:approve"
  | "hostel:read"
  | "hostel:manage"
  // Phase 7
  | "whatsapp:read"
  | "whatsapp:manage"
  // Website Gallery & Branding
  | "gallery:read"
  | "gallery:manage"
  | "settings:manage";

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: "Super Admin",
  COLLEGE_ADMIN: "College Admin",
  ADMISSION_STAFF: "Admission Handler",
  ACCOUNTANT: "Accountant",
  AGENT: "Agent",
  TEACHER_STAFF: "Teacher / Staff",
  LIBRARIAN: "Librarian",
  HOSTEL_TRANSPORT_MANAGER: "Hostel & Transport Manager",
  STUDENT: "Student",
};

export const ROLE_BADGE_COLORS: Record<UserRole, string> = {
  SUPER_ADMIN: "bg-indigo-50 text-indigo-700 border-indigo-200",
  COLLEGE_ADMIN: "bg-blue-50 text-blue-700 border-blue-200",
  ADMISSION_STAFF: "bg-cyan-50 text-cyan-700 border-cyan-200",
  ACCOUNTANT: "bg-emerald-50 text-emerald-700 border-emerald-200",
  AGENT: "bg-amber-50 text-amber-700 border-amber-200",
  TEACHER_STAFF: "bg-violet-50 text-violet-700 border-violet-200",
  LIBRARIAN: "bg-teal-50 text-teal-700 border-teal-200",
  HOSTEL_TRANSPORT_MANAGER: "bg-orange-50 text-orange-700 border-orange-200",
  STUDENT: "bg-slate-100 text-slate-700 border-slate-200",
};

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    "universities:read",
    "universities:write",
    "colleges:read",
    "colleges:write",
    "sessions:read",
    "sessions:write",
    "courses:read",
    "courses:write",
    "fees_structure:read",
    "fees_structure:write",
    "users:read",
    "users:write",
    "users:create",
    "users:update",
    "users:delete",
    "users:manage",
    "users:reveal_password",
    "users:reset_password",
    "audit:read",
    "reports:export",
    "leads:read",
    "leads:write",
    "leads:convert",
    "admissions:read",
    "admissions:write",
    "admissions:verify",
    "admissions:confirm",
    "documents:read",
    "documents:upload",
    "documents:verify",
    "students:read",
    "agents:read",
    "agents:manage",
    "commissions:read",
    "commissions:manage",
    "commissions:payout",
    "fees:read",
    "fees:manage",
    "fees:pay",
    "receipts:read",
    "daybook:read",
    "daybook:write",
    "daybook:verify",
    "accounts:read",
    "accounts:write",
    "attendance:read",
    "attendance:mark",
    "idcards:read",
    "idcards:manage",
    "timetable:read",
    "timetable:write",
    "lms:read",
    "lms:manage",
    "exams:read",
    "exams:manage",
    "exams:marks",
    "exams:publish",
    "library:read",
    "library:manage",
    "payroll:read",
    "payroll:manage",
    "payroll:approve",
    "leaves:apply",
    "leaves:approve",
    "hostel:read",
    "hostel:manage",
    "whatsapp:read",
    "whatsapp:manage",
    "gallery:read",
    "gallery:manage",
    "settings:manage",
  ],
  COLLEGE_ADMIN: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "sessions:write",
    "courses:read",
    "courses:write",
    "fees_structure:read",
    "fees_structure:write",
    "audit:read",
    "reports:export",
    "leads:read",
    "leads:write",
    "leads:convert",
    "admissions:read",
    "admissions:write",
    "admissions:verify",
    "admissions:confirm",
    "documents:read",
    "documents:upload",
    "documents:verify",
    "students:read",
    "agents:read",
    "agents:manage",
    "commissions:read",
    "commissions:manage",
    "commissions:payout",
    "fees:read",
    "fees:manage",
    "fees:pay",
    "receipts:read",
    "daybook:read",
    "daybook:write",
    "daybook:verify",
    "accounts:read",
    "accounts:write",
    "attendance:read",
    "attendance:mark",
    "idcards:read",
    "idcards:manage",
    "timetable:read",
    "timetable:write",
    "lms:read",
    "lms:manage",
    "exams:read",
    "exams:manage",
    "exams:marks",
    "exams:publish",
    "library:read",
    "library:manage",
    "payroll:read",
    "payroll:manage",
    "payroll:approve",
    "leaves:apply",
    "leaves:approve",
    "hostel:read",
    "hostel:manage",
    "whatsapp:read",
    "whatsapp:manage",
    "gallery:read",
    "gallery:manage",
  ],
  ADMISSION_STAFF: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "fees_structure:read",
    "reports:export",
    "leads:read",
    "leads:write",
    "leads:convert",
    "admissions:read",
    "admissions:write",
    "admissions:verify",
    "admissions:confirm",
    "documents:read",
    "documents:upload",
    "documents:verify",
    "students:read",
    "agents:read",
    "idcards:read",
    "idcards:manage",
    "daybook:read",
    "daybook:write",
    "whatsapp:read",
    "gallery:read",
    "gallery:manage",
  ],
  ACCOUNTANT: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "fees_structure:read",
    "fees_structure:write",
    "reports:export",
    "admissions:read",
    "students:read",
    "agents:read",
    "commissions:read",
    "commissions:payout",
    "fees:read",
    "fees:manage",
    "receipts:read",
    "daybook:read",
    "daybook:verify",
    "accounts:read",
    "accounts:write",
    "payroll:read",
    "payroll:manage",
    "hostel:read",
    "whatsapp:read",
  ],
  AGENT: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "fees_structure:read",
    "commissions:read",
  ],
  TEACHER_STAFF: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "students:read",
    "attendance:read",
    "attendance:mark",
    "idcards:read",
    "timetable:read",
    "lms:read",
    "lms:manage",
    "exams:read",
    "exams:marks",
    "library:read",
    "payroll:read",
    "leaves:apply",
    "gallery:read",
    "gallery:manage",
  ],
  LIBRARIAN: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "reports:export",
    "library:read",
    "library:manage",
    "payroll:read",
    "leaves:apply",
    "gallery:read",
    "gallery:manage",
  ],
  HOSTEL_TRANSPORT_MANAGER: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "students:read",
    "payroll:read",
    "leaves:apply",
    "hostel:read",
    "hostel:manage",
    "gallery:read",
    "gallery:manage",
  ],
  STUDENT: [
    "universities:read",
    "colleges:read",
    "sessions:read",
    "courses:read",
    "fees_structure:read",
    "admissions:read",
    "admissions:write",
    "documents:read",
    "documents:upload",
    "students:read",
    "fees:read",
    "fees:pay",
    "receipts:read",
    "attendance:read",
    "idcards:read",
    "timetable:read",
    "lms:read",
    "lms:submit",
    "exams:read",
    "library:read",
    "hostel:read",
  ],
};

export const COLLEGE_ADMIN_MANAGEABLE_ROLES: UserRole[] = [
  "ADMISSION_STAFF",
  "ACCOUNTANT",
  "AGENT",
  "TEACHER_STAFF",
  "LIBRARIAN",
  "HOSTEL_TRANSPORT_MANAGER",
  "STUDENT",
];

export function hasPermission(role: UserRole | string, permission: Permission | string): boolean {
  const normalized = String(role ?? "").trim().toUpperCase();
  if (normalized === "SUPER_ADMIN") return true;
  return ROLE_PERMISSIONS[normalized as UserRole]?.includes(permission as Permission) ?? false;
}

export function canAssignRole(actorRole: UserRole | string, targetRole: UserRole): boolean {
  const normalized = String(actorRole ?? "").trim().toUpperCase();
  if (normalized === "SUPER_ADMIN") return true;
  if (normalized === "COLLEGE_ADMIN") {
    return COLLEGE_ADMIN_MANAGEABLE_ROLES.includes(targetRole);
  }
  return false;
}

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  roles: UserRole[];
  group: "core" | "academic" | "admissions" | "finance" | "operations" | "admin";
}

export const SIDEBAR_GROUP_ORDER: Array<{
  key: NavItem["group"];
  label: string;
}> = [
  { key: "core", label: "Overview" },
  { key: "academic", label: "Academic Setup" },
  { key: "admissions", label: "Admissions & People" },
  { key: "finance", label: "Finance & Accounts" },
  { key: "operations", label: "Campus & Operations" },
  { key: "admin", label: "System & Admin" },
];

export const SIDEBAR_NAV: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: "LayoutDashboard",
    group: "core",
    roles: [
      "SUPER_ADMIN",
      "COLLEGE_ADMIN",
      "ADMISSION_STAFF",
      "ACCOUNTANT",
      "AGENT",
      "TEACHER_STAFF",
      "LIBRARIAN",
      "HOSTEL_TRANSPORT_MANAGER",
      "STUDENT",
    ],
  },
  // Academic Setup
  {
    label: "Universities",
    href: "/universities",
    icon: "Landmark",
    group: "academic",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN"],
  },
  {
    label: "Colleges",
    href: "/colleges",
    icon: "Building2",
    group: "academic",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT"],
  },
  {
    label: "Academic Sessions",
    href: "/sessions",
    icon: "CalendarRange",
    group: "academic",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT"],
  },
  {
    label: "Courses",
    href: "/courses",
    icon: "GraduationCap",
    group: "academic",
    roles: [
      "SUPER_ADMIN",
      "COLLEGE_ADMIN",
      "ADMISSION_STAFF",
      "ACCOUNTANT",
      "AGENT",
      "TEACHER_STAFF",
      "STUDENT",
    ],
  },
  // Admissions & People
  {
    label: "Registrations & Approvals",
    href: "/approvals",
    icon: "Inbox",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"],
  },
  {
    label: "Lead CRM",
    href: "/leads",
    icon: "UserPlus",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "AGENT"],
  },
  {
    label: "Online Admissions",
    href: "/admissions",
    icon: "FileCheck2",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT", "AGENT", "STUDENT"],
  },
  {
    label: "Students",
    href: "/students",
    icon: "ContactRound",
    group: "admissions",
    roles: [
      "SUPER_ADMIN",
      "COLLEGE_ADMIN",
      "ADMISSION_STAFF",
      "ACCOUNTANT",
      "AGENT",
      "TEACHER_STAFF",
      "HOSTEL_TRANSPORT_MANAGER",
      "STUDENT",
    ],
  },
  {
    label: "Student Promotion",
    href: "/students/promote",
    icon: "GraduationCap",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"],
  },
  {
    label: "Faculty & Staff",
    href: "/faculty",
    icon: "UserCheck",
    group: "admissions",
    roles: [
      "SUPER_ADMIN",
      "COLLEGE_ADMIN",
      "ADMISSION_STAFF",
      "ACCOUNTANT",
      "TEACHER_STAFF",
      "LIBRARIAN",
      "HOSTEL_TRANSPORT_MANAGER",
    ],
  },
  {
    label: "Agents & Approvals",
    href: "/agents",
    icon: "Handshake",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT", "AGENT"],
  },
  {
    label: "Agent Requests",
    href: "/agents/requests",
    icon: "UserCheck",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"],
  },
  {
    label: "Fixed Rates & MoU",
    href: "/agents/fixed-rates",
    icon: "FileCheck2",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT"],
  },
  {
    label: "Agent Paid to AMKA",
    href: "/agents/payments",
    icon: "IndianRupee",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT"],
  },
  {
    label: "College Payments",
    href: "/agents/college-payments",
    icon: "Building2",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT"],
  },
  {
    label: "Consolidated 3-Ledger",
    href: "/agents/consolidated",
    icon: "Layers",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT"],
  },
  {
    label: "Agent Reports",
    href: "/agents/reports",
    icon: "BarChart3",
    group: "admissions",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT"],
  },
  // Finance & Accounts
  {
    label: "Fee Structure",
    href: "/fee-structure",
    icon: "Layers",
    group: "finance",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT", "ADMISSION_STAFF"],
  },
  {
    label: "Fee Collection",
    href: "/fee-collection",
    icon: "IndianRupee",
    group: "finance",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT", "STUDENT"],
  },
  {
    label: "Day Book & Petty Cash",
    href: "/day-book",
    icon: "BookMarked",
    group: "finance",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT", "ADMISSION_STAFF"],
  },
  {
    label: "Accounts",
    href: "/accounts",
    icon: "BookOpenCheck",
    group: "finance",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT"],
  },
  {
    label: "Payroll & Leave",
    href: "/payroll",
    icon: "BadgeIndianRupee",
    group: "finance",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ACCOUNTANT", "TEACHER_STAFF", "LIBRARIAN", "HOSTEL_TRANSPORT_MANAGER"],
  },
  // Campus & Operations
  {
    label: "Attendance",
    href: "/attendance",
    icon: "ClipboardCheck",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "TEACHER_STAFF", "STUDENT"],
  },
  {
    label: "ID Cards",
    href: "/id-cards",
    icon: "IdCard",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "TEACHER_STAFF", "STUDENT"],
  },
  {
    label: "Timetable",
    href: "/timetable",
    icon: "CalendarClock",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "TEACHER_STAFF", "STUDENT"],
  },
  {
    label: "LMS & Assignments",
    href: "/lms",
    icon: "BookOpen",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "TEACHER_STAFF", "STUDENT"],
  },
  {
    label: "Exams & Results",
    href: "/exams",
    icon: "Award",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "TEACHER_STAFF", "STUDENT"],
  },
  {
    label: "Library",
    href: "/library",
    icon: "Library",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "LIBRARIAN", "TEACHER_STAFF", "STUDENT"],
  },
  {
    label: "Hostel & Transport",
    href: "/hostel-transport",
    icon: "Bus",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "HOSTEL_TRANSPORT_MANAGER", "ACCOUNTANT", "STUDENT"],
  },
  {
    label: "WhatsApp Alerts",
    href: "/whatsapp",
    icon: "MessageCircle",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT"],
  },
  {
    label: "Reports & Exports",
    href: "/reports",
    icon: "BarChart3",
    group: "operations",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF", "ACCOUNTANT", "LIBRARIAN"],
  },
  {
    label: "Gallery / Photos",
    href: "/gallery",
    icon: "Images",
    group: "operations",
    roles: [
      "SUPER_ADMIN",
      "COLLEGE_ADMIN",
      "ADMISSION_STAFF",
      "TEACHER_STAFF",
      "LIBRARIAN",
      "HOSTEL_TRANSPORT_MANAGER",
    ],
  },
  // System & Admin
  {
    label: "Website Settings",
    href: "/settings",
    icon: "Settings",
    group: "admin",
    roles: ["SUPER_ADMIN"],
  },
  {
    label: "Users & Roles",
    href: "/users",
    icon: "Users",
    group: "admin",
    roles: ["SUPER_ADMIN"],
  },
  {
    label: "Audit Logs",
    href: "/audit-logs",
    icon: "ShieldCheck",
    group: "admin",
    roles: ["SUPER_ADMIN", "COLLEGE_ADMIN"],
  },
];

export const UPCOMING_PHASE_MODULES: Array<{ label: string; phase: number; roles: UserRole[] }> = [];
