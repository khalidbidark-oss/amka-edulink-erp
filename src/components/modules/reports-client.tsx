"use client";

import * as React from "react";
import Link from "next/link";
import {
  Award,
  BadgeIndianRupee,
  BookOpen,
  Building2,
  Bus,
  ClipboardCheck,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  GraduationCap,
  Handshake,
  IdCard,
  Inbox,
  IndianRupee,
  Landmark,
  Library,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/inputs";
import { AcademicCascadeSelector } from "@/components/shared/AcademicCascadeSelector";
import { getFinancialYearForDate } from "@/lib/accounts-2026";
import { cn, formatINR } from "@/lib/utils";

type ReportCategory =
  | "ALL"
  | "executive"
  | "admissions"
  | "academics"
  | "finance"
  | "payroll"
  | "library"
  | "campus";

interface CollegeBreakdownRow {
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  coursesCount: number;
  studentsCount: number;
  facultyCount: number;
  volumesCount: number;
  pendingFeeDues: number;
  liquidity: number;
}

interface OverviewData {
  isSuperAdmin: boolean;
  role: string;
  effectiveModules: string[];
  selectedCollege: { id: string; name: string; code: string } | null;
  activeFy: { label: string };
  financialYears: Array<{ label: string }>;
  colleges: Array<{ id: string; name: string; code: string }>;
  collegeBreakdown: CollegeBreakdownRow[];
  kpis: {
    collegesCount: number;
    coursesCount: number;
    studentsCount: number;
    facultyCount: number;
    leadsCount: number;
    pendingApprovals: number;
    volumesCount: number;
    hostelCount: number;
    pendingLeavesCount: number;
    pendingFeeDues: number;
    totalLiquidity: number;
  };
  examCycles: Array<{ id: string; label: string }>;
  assignments: Array<{ id: string; label: string }>;
  payrollRuns: Array<{ id: string; label: string; netTotal: number }>;
  accountBooks: Array<{ id: string; name: string; bookType: string; isTrustHq: boolean; label: string; balance: number }>;
  routes: Array<{ id: string; label: string }>;
}

interface ReportCardDef {
  id: string;
  category: Exclude<ReportCategory, "ALL">;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
  moduleKey?: string;
  superAdminOnly?: boolean;
  excelHref?: string;
  pdfHref?: string;
  selectorType?: "exam" | "assignment" | "payrollRun" | "accountBook" | "bankBook" | "route";
  manageHref?: string;
}

const CATEGORIES: Array<{ id: ReportCategory; label: string }> = [
  { id: "ALL", label: "All Reports" },
  { id: "executive", label: "Executive & Admin" },
  { id: "admissions", label: "Admissions & People" },
  { id: "academics", label: "Academics & Exams" },
  { id: "finance", label: "Finance & Accounts" },
  { id: "payroll", label: "Payroll & Leave" },
  { id: "library", label: "Library & LMS" },
  { id: "campus", label: "Campus & ID Cards" },
];

export function ReportsClient({
  isSuperAdmin,
  role,
  effectiveModules,
}: {
  isSuperAdmin: boolean;
  role: string;
  effectiveModules: string[];
}) {
  const [cat, setCat] = React.useState<ReportCategory>("ALL");
  const [search, setSearch] = React.useState("");
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [fyLabel, setFyLabel] = React.useState(getFinancialYearForDate().label);
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<OverviewData | null>(null);

  // Dynamic parameter selectors for parametric reports
  const [selectedExamId, setSelectedExamId] = React.useState("");
  const [selectedAssignmentId, setSelectedAssignmentId] = React.useState("");
  const [selectedRunId, setSelectedRunId] = React.useState("");
  const [selectedBookId, setSelectedBookId] = React.useState("");
  const [selectedBankId, setSelectedBankId] = React.useState("");
  const [selectedRouteId, setSelectedRouteId] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = collegeFilter ? `?collegeId=${encodeURIComponent(collegeFilter)}` : "";
      const res = await fetch(`/api/reports/overview${qs}`, { cache: "no-store" });
      const j = (await res.json()) as OverviewData & { error?: string };
      if (!res.ok) return void toast.error(j.error || "Failed to load Reports Hub.");
      setData(j);
      // Always sync parametric selectors to the currently loaded college scope (zero stale IDs!)
      setSelectedExamId(j.examCycles?.[0]?.id ?? "");
      setSelectedAssignmentId(j.assignments?.[0]?.id ?? "");
      setSelectedRunId(j.payrollRuns?.[0]?.id ?? "");
      setSelectedBookId(j.accountBooks?.[0]?.id ?? "");
      const firstBank = j.accountBooks?.find((b) => b.bookType !== "CASH") ?? j.accountBooks?.[0];
      setSelectedBankId(firstBank?.id ?? "");
      setSelectedRouteId("");
    } catch {
      toast.error("Network error loading Reports Hub.");
    } finally {
      setLoading(false);
    }
  }, [collegeFilter]);

  React.useEffect(() => { void load(); }, [load]);

  const modSet = React.useMemo(() => new Set(effectiveModules), [effectiveModules]);
  const colQs = collegeFilter ? `collegeId=${encodeURIComponent(collegeFilter)}` : "";
  const colAmp = colQs ? `&${colQs}` : "";
  const fyQs = `fy=${encodeURIComponent(fyLabel)}`;
  const scopeFyQs = `${colQs ? `${colQs}&` : ""}${fyQs}`;
  const isAccountant = role === "ACCOUNTANT";

  const reports = React.useMemo<ReportCardDef[]>(() => [
    // Executive & Admin
    {
      id: "exec-daily",
      category: "executive",
      title: "Daily Executive Summary Report",
      desc: "Today's admissions, fee collections, dues, attendance & executive KPI snapshot.",
      icon: FileBarChart2,
      badge: "PDF",
      superAdminOnly: !isAccountant,
      pdfHref: `/api/dashboard/daily-report-pdf${colQs ? `?${colQs}` : ""}`,
      manageHref: "/dashboard",
    },
    {
      id: "audit-logs",
      category: "executive",
      title: "Security & Audit Trail Logs",
      desc: "Latest 1,000 login, RBAC, finance, password & deletion events across this scope.",
      icon: ShieldCheck,
      badge: "Super Admin",
      superAdminOnly: true,
      excelHref: `/api/exports/audit-logs${colQs ? `?${colQs}` : ""}`,
      manageHref: "/audit-logs",
    },

    // Admissions & People
    {
      id: "reg-students",
      category: "admissions",
      title: "Public Student Registrations",
      desc: "Online form submissions with Ref ID, 10th/12th PCB+E %, eligibility & approval status.",
      icon: Inbox,
      badge: "2026 Live",
      moduleKey: "approvals",
      excelHref: `/api/exports/approvals?type=students${colAmp}`,
      manageHref: "/approvals",
    },
    ...(collegeFilter
      ? []
      : [
          {
            id: "reg-agents",
            category: "admissions" as const,
            title: "Agent Partner Enquiries",
            desc: "Prospective consultancy partner queries across all colleges & courses.",
            icon: Handshake,
            badge: "All Colleges",
            moduleKey: "approvals",
            excelHref: "/api/exports/approvals?type=agents",
            manageHref: "/approvals",
          },
        ]),
    {
      id: "leads",
      category: "admissions",
      title: "Lead CRM & Enquiries",
      desc: "Counseling leads, sources, follow-up statuses, and assigned admission agents.",
      icon: Users,
      badge: "Excel",
      moduleKey: "leads",
      excelHref: `/api/exports/leads${colQs ? `?${colQs}` : ""}`,
      manageHref: "/leads",
    },
    {
      id: "admissions",
      category: "admissions",
      title: "Online Admissions Register",
      desc: "Applications, verification state, course mapping & enrollment conversion list.",
      icon: ClipboardCheck,
      badge: "Excel",
      moduleKey: "admissions",
      excelHref: `/api/exports/admissions${colQs ? `?${colQs}` : ""}`,
      manageHref: "/admissions",
    },
    {
      id: "students",
      category: "admissions",
      title: "Enrolled Students Master",
      desc: "Enrollment IDs, masked Aadhaar, parent details, courses, years & agent tags.",
      icon: GraduationCap,
      badge: "Master",
      moduleKey: "students",
      excelHref: `/api/exports/students${colQs ? `?${colQs}` : ""}`,
      manageHref: "/students",
    },
    {
      id: "faculty",
      category: "admissions",
      title: "Faculty & Staff Roster",
      desc: "Teaching, Visiting & Non-Teaching staff directory with qualifications & bank details.",
      icon: UserCheck,
      badge: "Excel + PDF",
      moduleKey: "faculty",
      excelHref: `/api/exports/faculty${colQs ? `?${colQs}` : ""}`,
      pdfHref: `/api/pdf/faculty-roster${colQs ? `?${colQs}` : ""}`,
      manageHref: "/faculty",
    },
    {
      id: "agents",
      category: "admissions",
      title: "Agents & Commissions Ledger",
      desc: "Auto-coded agents, total students brought, earned vs paid vs pending commission ₹.",
      icon: Handshake,
      badge: "New",
      moduleKey: "agents",
      excelHref: `/api/exports/agents${colQs ? `?${colQs}` : ""}`,
      manageHref: "/agents",
    },

    // Academics & Exams
    {
      id: "courses",
      category: "academics",
      title: "Courses & Seat Intake",
      desc: "Master courses mapped to colleges, seat intake, duration & university affiliation.",
      icon: Building2,
      badge: "Excel",
      moduleKey: "courses",
      excelHref: `/api/exports/courses${colQs ? `?${colQs}` : ""}`,
      manageHref: "/courses",
    },
    {
      id: "timetable",
      category: "academics",
      title: "Class Timetable Schedule",
      desc: "College-wise weekly lecture, lab & clinical ward posting schedules.",
      icon: ClipboardCheck,
      badge: "Excel + PDF",
      moduleKey: "timetable",
      excelHref: `/api/exports/timetable${colQs ? `?${colQs}` : ""}`,
      pdfHref: `/api/pdf/timetable${colQs ? `?${colQs}` : ""}`,
      manageHref: "/timetable",
    },
    {
      id: "exam-datesheet",
      category: "academics",
      title: "Exam Date Sheet & Bulk Hall Tickets",
      desc: "Subject-wise schedule PDF and QR-verified hall tickets for the selected Exam Cycle.",
      icon: Award,
      badge: "Parametric",
      moduleKey: "exams",
      selectorType: "exam",
      pdfHref: selectedExamId ? `/api/pdf/exams?type=datesheet&examId=${selectedExamId}` : undefined,
      excelHref: selectedExamId ? `/api/exports/exams?type=template&examId=${selectedExamId}` : undefined,
      manageHref: "/exams",
    },
    {
      id: "exam-results",
      category: "academics",
      title: "Tabulation Register (TR) & Marksheets",
      desc: "Landscape university-format TR PDF for the selected published Exam Cycle.",
      icon: Award,
      badge: "University",
      moduleKey: "exams",
      selectorType: "exam",
      pdfHref: selectedExamId ? `/api/pdf/exams?type=tr&examId=${selectedExamId}` : undefined,
      manageHref: "/exams",
    },

    // Finance & Accounts
    {
      id: "fees-daybook",
      category: "finance",
      title: "Fee Collection Day Book",
      desc: "Chronological fee receipts collected across Cash, UPI, Bank, Cheque & Razorpay.",
      icon: IndianRupee,
      badge: "Excel",
      moduleKey: "fee_collection",
      excelHref: `/api/exports/fees-daybook${colQs ? `?${colQs}` : ""}`,
      manageHref: "/fee-collection",
    },
    {
      id: "fees-summary",
      category: "finance",
      title: "Fee Collection Summary",
      desc: "College & course-wise gross fees, discounts, collected amount & net pending.",
      icon: IndianRupee,
      badge: "Excel",
      moduleKey: "fee_collection",
      excelHref: `/api/exports/fees-summary${colQs ? `?${colQs}` : ""}`,
      manageHref: "/fee-collection",
    },
    {
      id: "fees-dues",
      category: "finance",
      title: "Pending Fee Dues & Defaulters",
      desc: "Overdue, partial & pending fee ledgers with late fines for follow-up.",
      icon: IndianRupee,
      badge: "Follow-Up",
      moduleKey: "fee_collection",
      excelHref: `/api/exports/dues${colQs ? `?${colQs}` : ""}`,
      manageHref: "/fee-collection",
    },
    {
      id: "accounts-daybook",
      category: "finance",
      title: "Accounts Day Book & Vouchers",
      desc: `Full Cash/Bank income, expenses, payouts & vouchers for ${fyLabel}.`,
      icon: Landmark,
      badge: "FY Sync",
      moduleKey: "accounts",
      excelHref: `/api/exports/accounts?${scopeFyQs}`,
      manageHref: "/accounts",
    },
    {
      id: "accounts-passbook",
      category: "finance",
      title: "Account Passbook Statement",
      desc: `Chronological Debit/Credit/Running Balance passbook PDF & Excel (${fyLabel}).`,
      icon: Landmark,
      badge: "PDF + Excel",
      moduleKey: "accounts",
      selectorType: "accountBook",
      pdfHref: selectedBookId ? `/api/pdf/accounts?type=passbook&bookId=${selectedBookId}&${fyQs}` : undefined,
      excelHref: selectedBookId ? `/api/exports/accounts?type=passbook&bookId=${selectedBookId}&${fyQs}` : undefined,
      manageHref: "/accounts",
    },
    {
      id: "accounts-cash-issues",
      category: "finance",
      title: "College-Wise Cash Issue Register",
      desc: "Petty Cash Float, College Advances & Inspection Cash issued, spent & returned.",
      icon: Landmark,
      badge: "New",
      moduleKey: "accounts",
      excelHref: `/api/exports/accounts?type=cash-issues&${scopeFyQs}`,
      manageHref: "/accounts",
    },
    {
      id: "accounts-brs",
      category: "finance",
      title: "Bank Reconciliation Statement (BRS)",
      desc: "Book balance vs uncleared deposits/payments & reconciled bank balance PDF.",
      icon: Landmark,
      badge: "Audit PDF",
      moduleKey: "accounts",
      selectorType: "bankBook",
      pdfHref: selectedBankId ? `/api/pdf/accounts?type=brs&bookId=${selectedBankId}&${fyQs}` : undefined,
      manageHref: "/accounts",
    },
    {
      id: "ca-trial-balance",
      category: "finance",
      title: "Trial Balance (CA Audit PDF)",
      desc: `Consolidated or college-wise double-entry Debit = Credit Trial Balance (${fyLabel}).`,
      icon: FileBarChart2,
      badge: "CA Ready",
      moduleKey: "accounts",
      pdfHref: `/api/pdf/accounts?type=trial-balance&${scopeFyQs}`,
      manageHref: "/accounts",
    },
    {
      id: "ca-ie",
      category: "finance",
      title: "Income & Expenditure Statement",
      desc: `Annual trust/college Income, Operating Expenses, Payouts & Net Surplus (${fyLabel}).`,
      icon: FileBarChart2,
      badge: "CA Ready",
      moduleKey: "accounts",
      pdfHref: `/api/pdf/accounts?type=income-expenditure&${scopeFyQs}`,
      manageHref: "/accounts",
    },
    {
      id: "ca-bs",
      category: "finance",
      title: "Receipt & Payment / Balance Sheet",
      desc: `Period Receipt & Payment summary PDF and closing Balance Sheet snapshot (${fyLabel}).`,
      icon: FileBarChart2,
      badge: "CA Ready",
      moduleKey: "accounts",
      pdfHref: `/api/pdf/accounts?type=balance-sheet&${scopeFyQs}`,
      manageHref: "/accounts",
    },

    // Payroll & Leave
    {
      id: "payroll-register",
      category: "payroll",
      title: "Full Salary Register 2026",
      desc: "Basic, HRA, DA, Conveyance, Special, Bonus, LOP, EPF, ESI, PT, TDS, EMI & Net CTC.",
      icon: BadgeIndianRupee,
      badge: "2026 HR",
      moduleKey: "payroll",
      excelHref: `/api/exports/payroll?type=register${colAmp}`,
      manageHref: "/payroll",
    },
    {
      id: "payroll-epf",
      category: "payroll",
      title: "EPF ECR Compliance Sheet",
      desc: "UAN, EPF Wages, Employee 12%, Employer EPS 8.33% & ER EPF 3.67% split.",
      icon: BadgeIndianRupee,
      badge: "EPFO",
      moduleKey: "payroll",
      excelHref: `/api/exports/payroll?type=epf${colAmp}`,
      manageHref: "/payroll",
    },
    {
      id: "payroll-esi",
      category: "payroll",
      title: "ESI Monthly Return Sheet",
      desc: "ESI IP Numbers, Paid Days, Gross Wages, Employee 0.75% & Employer 3.25%.",
      icon: BadgeIndianRupee,
      badge: "ESIC",
      moduleKey: "payroll",
      excelHref: `/api/exports/payroll?type=esi${colAmp}`,
      manageHref: "/payroll",
    },
    {
      id: "payroll-pt-tds",
      category: "payroll",
      title: "Karnataka PT & TDS Summary",
      desc: "Employee PAN, Gross Salary, Karnataka Professional Tax & TDS deducted.",
      icon: BadgeIndianRupee,
      badge: "Tax",
      moduleKey: "payroll",
      excelHref: `/api/exports/payroll?type=pt-tds${colAmp}`,
      manageHref: "/payroll",
    },
    {
      id: "leave-balances",
      category: "payroll",
      title: "Annual Leave Balance Ledger",
      desc: "Remaining CL / SL / EL / OD leave quotas per employee for the current year.",
      icon: BadgeIndianRupee,
      badge: "Leave",
      moduleKey: "payroll",
      excelHref: `/api/exports/payroll?type=leave-balances${colAmp}`,
      manageHref: "/payroll",
    },
    {
      id: "payroll-neft",
      category: "payroll",
      title: "NEFT Bank Salary Payout Sheet",
      desc: "Bank account numbers, IFSC codes & net transfer amounts for the selected Payroll Run.",
      icon: BadgeIndianRupee,
      badge: "Bank",
      moduleKey: "payroll",
      selectorType: "payrollRun",
      excelHref: selectedRunId ? `/api/payroll/bank-payout?runId=${selectedRunId}` : undefined,
      manageHref: "/payroll",
    },

    // Library & LMS
    {
      id: "lib-accession",
      category: "library",
      title: "Library Accession Register (LIC)",
      desc: "Official Sl. No., Acc. No., College, Course & Year, Subject, Vendor, Bill & Price ₹.",
      icon: Library,
      badge: "PDF + Excel",
      moduleKey: "library",
      pdfHref: `/api/pdf/library?type=accession${colAmp}`,
      excelHref: `/api/exports/library?type=accession${colAmp}`,
      manageHref: "/library",
    },
    {
      id: "lib-summary",
      category: "library",
      title: "Titles vs Volumes Summary",
      desc: "Audit summary grouped by College → Course → Course Year (Unique Titles & Value ₹).",
      icon: Library,
      badge: "PDF + Excel",
      moduleKey: "library",
      pdfHref: `/api/pdf/library?type=summary${colAmp}`,
      excelHref: `/api/exports/library?type=summary${colAmp}`,
      manageHref: "/library",
    },
    {
      id: "lib-overdue",
      category: "library",
      title: "Library Overdue & Fine Defaulters",
      desc: "Active overdue borrowers with accession numbers & phones for no-dues audit.",
      icon: Library,
      badge: "Audit",
      moduleKey: "library",
      excelHref: `/api/exports/library?type=overdue${colAmp}`,
      manageHref: "/library",
    },
    {
      id: "lib-labels",
      category: "library",
      title: "Library QR Sticker Labels (24-up A4)",
      desc: "Printable accession labels with College, Course, Year, Rack & QR code.",
      icon: Library,
      badge: "PDF",
      moduleKey: "library",
      pdfHref: `/api/pdf/library?type=labels${colAmp}`,
      manageHref: "/library",
    },
    {
      id: "lms-subs",
      category: "library",
      title: "LMS Assignment Submissions",
      desc: "Export student submission & grading status for the selected LMS assignment.",
      icon: BookOpen,
      badge: "Parametric",
      moduleKey: "lms",
      selectorType: "assignment",
      excelHref: selectedAssignmentId ? `/api/exports/lms?assignmentId=${selectedAssignmentId}` : undefined,
      manageHref: "/lms",
    },

    // Campus & ID Cards
    {
      id: "attendance",
      category: "campus",
      title: "Attendance Logs Export",
      desc: "Daily biometric & manual student/staff attendance registers.",
      icon: ClipboardCheck,
      badge: "Excel",
      moduleKey: "attendance",
      excelHref: `/api/exports/attendance${colQs ? `?${colQs}` : ""}`,
      manageHref: "/attendance",
    },
    {
      id: "id-cards-bulk",
      category: "campus",
      title: "Bulk Smart QR ID Cards (A4 Grid)",
      desc: "CR80 front+back printable A4 sheets with scannable live verification QR codes.",
      icon: IdCard,
      badge: "Print PDF",
      moduleKey: "id_cards",
      pdfHref: `/api/pdf/id-cards/bulk${colQs ? `?${colQs}` : ""}`,
      manageHref: "/id-cards",
    },
    {
      id: "hostel-roster",
      category: "campus",
      title: "Hostel Occupancy & Dues Roster",
      desc: "Hostels, rooms, bed allotments, student contacts & pending hostel fee dues.",
      icon: Building2,
      badge: "PDF + Excel",
      moduleKey: "hostel_transport",
      excelHref: `/api/exports/hostel${colQs ? `?${colQs}` : ""}`,
      pdfHref: `/api/pdf/hostel-transport?type=hostel-roster${colAmp}`,
      manageHref: "/hostel-transport",
    },
    {
      id: "transport-manifest",
      category: "campus",
      title: "Transport Route Manifest & Bus Passes",
      desc: "Bus routes, stops, vehicle/driver details & bulk 4-up student bus pass PDFs.",
      icon: Bus,
      badge: "PDF + Excel",
      moduleKey: "hostel_transport",
      selectorType: "route",
      excelHref: `/api/exports/transport${colQs ? `?${colQs}` : ""}`,
      pdfHref: `/api/pdf/hostel-transport?type=bus-manifest${selectedRouteId ? `&routeId=${selectedRouteId}` : ""}${colAmp}`,
      manageHref: "/hostel-transport",
    },
  ], [
    isAccountant,
    collegeFilter,
    colQs,
    colAmp,
    fyLabel,
    fyQs,
    scopeFyQs,
    selectedExamId,
    selectedAssignmentId,
    selectedRunId,
    selectedBookId,
    selectedBankId,
    selectedRouteId,
  ]);

  const visibleReports = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (r.superAdminOnly && !isSuperAdmin) return false;
      if (r.moduleKey && !isSuperAdmin && !modSet.has(r.moduleKey)) return false;
      if (cat !== "ALL" && r.category !== cat) return false;
      if (q && !r.title.toLowerCase().includes(q) && !r.desc.toLowerCase().includes(q) && !r.badge.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [reports, isSuperAdmin, modSet, cat, search]);

  return (
    <div className="space-y-6">
      {/* Header + Global Scope Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports &amp; Export Hub</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Unified 2026 live Excel &amp; PDF command center across all {visibleReports.length} ERP modules — strict college &amp; role isolation enforced server-side.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <Input placeholder="Search reports…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-9 text-xs" />
          </div>
          {isSuperAdmin && (data?.colleges?.length ?? 0) > 0 && (
            <div className="w-60">
              <AcademicCascadeSelector
                showCollege
                showCourse={false}
                allowAllOption
                value={{ collegeId: collegeFilter || "ALL" }}
                onChange={(next) => setCollegeFilter(next.collegeId === "ALL" ? "" : next.collegeId)}
                gridClassName="grid grid-cols-1"
              />
            </div>
          )}
          <Select value={fyLabel} onChange={(e) => setFyLabel(e.target.value)} className="h-9 text-xs w-32">
            {(data?.financialYears || [{ label: fyLabel }]).map((f) => <option key={f.label} value={f.label}>{f.label}</option>)}
          </Select>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* Single-College Isolated Banner OR College-Wise Overview Table */}
      {collegeFilter && data?.selectedCollege ? (
        <div className="rounded-2xl border-2 border-blue-200 bg-gradient-to-r from-blue-50 via-white to-indigo-50 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-5 w-5 text-blue-900" />
              <h2 className="text-lg font-bold text-blue-950">{data.selectedCollege.name}</h2>
              <Badge variant="muted">{data.selectedCollege.code}</Badge>
              <Badge variant="success">Single-College Isolated Hub</Badge>
            </div>
            <p className="text-xs text-slate-600">
              Every KPI, dropdown, Excel export, and PDF report below is strictly filtered for <strong>{data.selectedCollege.name}</strong> only.
            </p>
          </div>
          {isSuperAdmin && (
            <Button variant="outline" size="sm" onClick={() => setCollegeFilter("")}>
              ← All Affiliated Colleges
            </Button>
          )}
        </div>
      ) : null}

      {/* Live Executive Snapshot Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { l: "Active Students", v: data ? String(data.kpis.studentsCount) : "—", c: "text-blue-900", bg: "bg-blue-50" },
          { l: "Pending Fee Dues", v: data ? formatINR(data.kpis.pendingFeeDues) : "—", c: "text-amber-800", bg: "bg-amber-50" },
          { l: "Cash & Bank Liquidity", v: data ? formatINR(data.kpis.totalLiquidity) : "—", c: "text-emerald-800", bg: "bg-emerald-50" },
          { l: "Faculty & Staff", v: data ? String(data.kpis.facultyCount) : "—", c: "text-indigo-800", bg: "bg-indigo-50" },
          { l: "Pending Approvals", v: data ? String(data.kpis.pendingApprovals) : "—", c: "text-rose-700", bg: "bg-rose-50" },
          { l: "Library Volumes", v: data ? String(data.kpis.volumesCount) : "—", c: "text-teal-800", bg: "bg-teal-50" },
        ].map((k) => (
          <Card key={k.l} className="p-3.5">
            <p className="text-[10px] font-medium text-slate-500">{k.l}</p>
            <p className={cn("text-lg font-bold mt-0.5 tabular-nums truncate", k.c)}>{k.v}</p>
          </Card>
        ))}
      </div>

      {/* College-Wise Reports Comparison Table (shown when viewing All Colleges) */}
      {!collegeFilter && (data?.collegeBreakdown?.length ?? 0) > 1 && (
        <Card className="overflow-x-auto">
          <div className="flex items-center justify-between px-4 py-3 border-b bg-slate-50/70">
            <div>
              <h2 className="text-sm font-bold text-slate-900">College-Wise Reports Summary</h2>
              <p className="text-[11px] text-slate-500">Click any college to switch into its isolated single-college Reports &amp; Export Hub.</p>
            </div>
            <Badge variant="info">{data?.collegeBreakdown.length} Active Colleges</Badge>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b">
              <tr>
                <th className="px-4 py-2.5">College</th>
                <th className="px-3 py-2.5 text-center">Courses</th>
                <th className="px-3 py-2.5 text-center">Students</th>
                <th className="px-3 py-2.5 text-center">Faculty</th>
                <th className="px-3 py-2.5 text-center">Library Vol.</th>
                <th className="px-3 py-2.5 text-right">Pending Dues</th>
                <th className="px-3 py-2.5 text-right">Cash &amp; Bank</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.collegeBreakdown.map((cb) => (
                <tr key={cb.collegeId} className="hover:bg-blue-50/40">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{cb.collegeName} <span className="text-[10px] text-slate-500">({cb.collegeCode})</span></td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{cb.coursesCount}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums font-semibold text-blue-900">{cb.studentsCount}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{cb.facultyCount}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{cb.volumesCount}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-amber-800">{formatINR(cb.pendingFeeDues)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-emerald-800 font-semibold">{formatINR(cb.liquidity)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Button size="sm" variant="outline" onClick={() => setCollegeFilter(cb.collegeId)}>
                      Open Reports →
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={cn(
              "rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors",
              cat === c.id ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Report Cards Grid */}
      {visibleReports.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500">No reports match your search or role permissions.</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleReports.map((r) => {
            const Icon = r.icon;
            return (
              <Card key={r.id} className="p-5 flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-800 flex items-center justify-center shrink-0">
                        <Icon className="h-4 w-4" />
                      </div>
                      <h2 className="text-sm font-bold text-slate-900 leading-snug">{r.title}</h2>
                    </div>
                    <Badge variant="muted" className="shrink-0 text-[10px]">{r.badge}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{r.desc}</p>

                  {/* Parametric Live Selectors */}
                  {r.selectorType === "exam" && (
                    <Select value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)} className="h-8 text-xs mt-1">
                      {(data?.examCycles || []).length === 0 && <option value="">No exam cycles yet</option>}
                      {data?.examCycles.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                    </Select>
                  )}
                  {r.selectorType === "assignment" && (
                    <Select value={selectedAssignmentId} onChange={(e) => setSelectedAssignmentId(e.target.value)} className="h-8 text-xs mt-1">
                      {(data?.assignments || []).length === 0 && <option value="">No LMS assignments yet</option>}
                      {data?.assignments.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </Select>
                  )}
                  {r.selectorType === "payrollRun" && (
                    <Select value={selectedRunId} onChange={(e) => setSelectedRunId(e.target.value)} className="h-8 text-xs mt-1">
                      {(data?.payrollRuns || []).length === 0 && <option value="">No payroll runs yet</option>}
                      {data?.payrollRuns.map((pr) => <option key={pr.id} value={pr.id}>{pr.label} · {formatINR(pr.netTotal)}</option>)}
                    </Select>
                  )}
                  {r.selectorType === "accountBook" && (
                    <Select value={selectedBookId} onChange={(e) => setSelectedBookId(e.target.value)} className="h-8 text-xs mt-1">
                      {(data?.accountBooks || []).length === 0 && <option value="">No accounts yet</option>}
                      {data?.accountBooks.map((b) => <option key={b.id} value={b.id}>{b.label} ({formatINR(b.balance)})</option>)}
                    </Select>
                  )}
                  {r.selectorType === "bankBook" && (
                    <Select value={selectedBankId} onChange={(e) => setSelectedBankId(e.target.value)} className="h-8 text-xs mt-1">
                      {(data?.accountBooks || []).filter((b) => b.bookType !== "CASH").length === 0 && (
                        data?.accountBooks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)
                      )}
                      {(data?.accountBooks || []).filter((b) => b.bookType !== "CASH").map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                    </Select>
                  )}
                  {r.selectorType === "route" && (
                    <Select value={selectedRouteId} onChange={(e) => setSelectedRouteId(e.target.value)} className="h-8 text-xs mt-1">
                      <option value="">All Bus Routes</option>
                      {data?.routes.map((rt) => <option key={rt.id} value={rt.id}>{rt.label}</option>)}
                    </Select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  {r.excelHref ? (
                    <a href={r.excelHref} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> Excel
                    </a>
                  ) : null}
                  {r.pdfHref ? (
                    <a href={r.pdfHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">
                      <Printer className="h-3.5 w-3.5" /> PDF
                    </a>
                  ) : null}
                  {!r.excelHref && !r.pdfHref && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                      <Download className="h-3 w-3" /> Select record first
                    </span>
                  )}
                  {r.manageHref && (
                    <Link href={r.manageHref} className="ml-auto text-[11px] font-semibold text-blue-700 hover:underline">
                      Open →
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
