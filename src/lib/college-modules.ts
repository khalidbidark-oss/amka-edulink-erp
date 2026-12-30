export type CollegeModuleCategory =
  | "Admissions & Students"
  | "Academics & Campus"
  | "Finance & Accounts"
  | "Reports & College Admin";

export interface CollegeModuleDefinition {
  key: string;
  label: string;
  description: string;
  category: CollegeModuleCategory;
  routePrefixes: string[];
  erpModuleKeys: string[];
}

export const COLLEGE_MODULE_CATEGORIES: CollegeModuleCategory[] = [
  "Admissions & Students",
  "Academics & Campus",
  "Finance & Accounts",
  "Reports & College Admin",
];

/**
 * Authoritative Click-to-Select Module Registry for rented Client Colleges.
 * HARD SECURITY EXCLUSION: AGENT SYSTEM (/agents*), COLLEGE SUBSCRIPTIONS (/subscriptions*),
 * AMKA Public Website Settings (/settings), and Multi-College Switcher are NEVER assignable here.
 */
export const COLLEGE_MODULES: CollegeModuleDefinition[] = [
  // Admissions & Students
  {
    key: "student_admission_form",
    label: "Student Admission Form",
    description: "Direct & Online student admission forms",
    category: "Admissions & Students",
    routePrefixes: ["/admissions", "/leads"],
    erpModuleKeys: ["admissions", "leads"],
  },
  {
    key: "registrations_approvals",
    label: "Registrations & Approvals",
    description: "Review and approve student applications",
    category: "Admissions & Students",
    routePrefixes: ["/approvals"],
    erpModuleKeys: ["approvals"],
  },
  {
    key: "students",
    label: "Student Directory & Profiles",
    description: "Enrolled students, 360° profiles & documents",
    category: "Admissions & Students",
    routePrefixes: ["/students"],
    erpModuleKeys: ["students"],
  },
  {
    key: "student_promotion",
    label: "Student Year Promotion",
    description: "Batch promotion across academic years",
    category: "Admissions & Students",
    routePrefixes: ["/students/promote"],
    erpModuleKeys: ["student_promote"],
  },
  {
    key: "id_cards",
    label: "Automatic ID Card Generator",
    description: "Printable student & staff ID cards",
    category: "Admissions & Students",
    routePrefixes: ["/id-cards"],
    erpModuleKeys: ["id_cards"],
  },

  // Academics & Campus
  {
    key: "courses_setup",
    label: "Courses, Batches & Subjects",
    description: "College courses, sessions & subject mapping",
    category: "Academics & Campus",
    routePrefixes: ["/courses", "/sessions"],
    erpModuleKeys: ["courses", "sessions"],
  },
  {
    key: "faculty_staff",
    label: "Faculty & Staff Management",
    description: "Faculty profiles, departments & assignments",
    category: "Academics & Campus",
    routePrefixes: ["/faculty"],
    erpModuleKeys: ["faculty"],
  },
  {
    key: "timetable",
    label: "Class Timetable",
    description: "Periods, rooms & weekly schedule",
    category: "Academics & Campus",
    routePrefixes: ["/timetable"],
    erpModuleKeys: ["timetable"],
  },
  {
    key: "attendance",
    label: "Student & Staff Attendance",
    description: "Daily attendance & leave tracking",
    category: "Academics & Campus",
    routePrefixes: ["/attendance"],
    erpModuleKeys: ["attendance"],
  },
  {
    key: "exams_results",
    label: "Exams, Marks & Results",
    description: "Exam schedules, hall tickets & marksheets",
    category: "Academics & Campus",
    routePrefixes: ["/exams"],
    erpModuleKeys: ["exams"],
  },
  {
    key: "library",
    label: "Library Management",
    description: "Books catalog, issue/return & no-dues",
    category: "Academics & Campus",
    routePrefixes: ["/library"],
    erpModuleKeys: ["library"],
  },
  {
    key: "lms",
    label: "LMS & Study Material",
    description: "Notes, assignments & announcements",
    category: "Academics & Campus",
    routePrefixes: ["/lms"],
    erpModuleKeys: ["lms"],
  },
  {
    key: "hostel_transport",
    label: "Hostel & Transport",
    description: "Hostel rooms, gate passes & bus routes",
    category: "Academics & Campus",
    routePrefixes: ["/hostel-transport", "/hostel"],
    erpModuleKeys: ["hostel_transport"],
  },

  // Finance & Accounts
  {
    key: "fee_structure",
    label: "Course Fee Structure",
    description: "Year-wise fee heads & installment plans",
    category: "Finance & Accounts",
    routePrefixes: ["/fee-structure"],
    erpModuleKeys: ["fee_structure"],
  },
  {
    key: "fee_collection",
    label: "Fee Collection & Receipts",
    description: "Collect fees, dual receipts & payment history",
    category: "Finance & Accounts",
    routePrefixes: ["/fee-collection", "/fees", "/receipts"],
    erpModuleKeys: ["fee_collection"],
  },
  {
    key: "day_book",
    label: "Day Book & Petty Cash",
    description: "Daily cash register & petty cash float",
    category: "Finance & Accounts",
    routePrefixes: ["/day-book"],
    erpModuleKeys: ["day_book"],
  },
  {
    key: "accounts_ledgers",
    label: "Full Accounts & Ledgers",
    description: "Cash/bank books, vouchers & statements",
    category: "Finance & Accounts",
    routePrefixes: ["/accounts"],
    erpModuleKeys: ["accounts"],
  },
  {
    key: "payroll",
    label: "Staff Payroll",
    description: "Salary structures, runs & payslips",
    category: "Finance & Accounts",
    routePrefixes: ["/payroll"],
    erpModuleKeys: ["payroll"],
  },

  // Reports & College Admin
  {
    key: "reports_exports",
    label: "Reports & Excel/PDF Exports",
    description: "College analytics & operational exports",
    category: "Reports & College Admin",
    routePrefixes: ["/reports"],
    erpModuleKeys: ["reports"],
  },
  {
    key: "student_portal_access",
    label: "Student Portal Login Access",
    description: "Allow students to sign in to Student Portal",
    category: "Reports & College Admin",
    routePrefixes: ["/student-login"],
    erpModuleKeys: [],
  },
  {
    key: "college_users",
    label: "Manage Own College Staff Logins",
    description: "Manage staff users within own college",
    category: "Reports & College Admin",
    routePrefixes: ["/users"],
    erpModuleKeys: ["users"],
  },
];

export const ALL_COLLEGE_MODULE_KEYS = COLLEGE_MODULES.map((m) => m.key);

export const COLLEGE_MODULE_MAP: Record<string, CollegeModuleDefinition> =
  Object.fromEntries(COLLEGE_MODULES.map((m) => [m.key, m]));

export function sanitizeCollegeModuleKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>();
  for (const item of raw) {
    const k = String(item ?? "").trim();
    if (COLLEGE_MODULE_MAP[k]) valid.add(k);
  }
  return Array.from(valid);
}

/**
 * Converts ticked college subscription module keys into ERP `effectiveModules` keys
 * (always including `dashboard` so the college's adaptive dashboard loads).
 */
export function mapCollegeModulesToErpKeys(collegeModuleKeys: string[]): string[] {
  const out = new Set<string>(["dashboard"]);
  for (const ck of collegeModuleKeys) {
    const def = COLLEGE_MODULE_MAP[ck];
    if (!def) continue;
    for (const ek of def.erpModuleKeys) {
      out.add(ek);
    }
  }
  return Array.from(out);
}
