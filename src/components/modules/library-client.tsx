"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  FileBarChart2,
  FileCheck2,
  FileSpreadsheet,
  IndianRupee,
  Library,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import {
  AddCopiesModal,
  BookFormModal,
  BulkImportModal,
  fetchLibraryFilters,
  type LibraryBookRow,
  type LibraryFiltersPayload,
  ViewCopiesModal,
} from "@/components/modules/library-modals";
import {
  BOOK_CATEGORY_LABELS,
  buildOverdueLibraryWhatsAppText,
  FINE_STATUS_META,
  formatCourseYearOption,
} from "@/lib/library-lms-2026";
import { cn, formatDate, formatINR } from "@/lib/utils";

type TabId = "catalog" | "counter" | "nodues" | "reports" | "settings";

interface StudentOpt {
  id: string;
  fullName: string;
  enrollmentNo: string;
  phone: string;
  collegeId: string;
  courseId: string;
  currentYear: number;
  college: { name: string; code: string };
  course: { name: string; code: string };
  activeBooksCount: number;
  pendingFine: number;
}

interface FacultyOpt {
  id: string;
  fullName: string;
  employeeCode: string;
  phone: string;
  designation: string;
  collegeId: string | null;
  activeBooksCount: number;
  pendingFine: number;
}

interface IssueRow {
  id: string;
  collegeId: string;
  borrowerType: "STUDENT" | "STAFF";
  dueDate: string;
  returnedAt: string | null;
  renewCount: number;
  fineAmount: string | number;
  liveFine: number;
  isOverdue: boolean;
  fineStatus: string;
  postedToFeeLedger: boolean;
  college: { id: string; name: string; code: string };
  copy: { id: string; barcode: string; accessionNo: string | null; book: { id: string; title: string; author: string } };
  student: { id: string; fullName: string; enrollmentNo: string; phone: string; currentYear?: number; course?: { name: string; code: string } } | null;
  staff: { id: string; fullName: string; employeeCode: string; phone: string; designation?: string } | null;
}

interface SettingRow {
  collegeId: string;
  accessionPrefix: string | null;
  studentMaxBooks: number;
  studentLoanDays: number;
  facultyMaxBooks: number;
  facultyLoanDays: number;
  maxRenewals: number;
  finePerDayInr: string | number;
}

function waLink(phone: string, text: string) {
  const d = (phone || "").replace(/\D/g, "");
  return `https://wa.me/${d.length === 10 ? `91${d}` : d}?text=${encodeURIComponent(text)}`;
}

export function LibraryClient({
  userRole,
  isSuperAdmin,
  canManage,
}: {
  userRole: string;
  isSuperAdmin: boolean;
  canManage: boolean;
}) {
  const isStudent = userRole === "STUDENT";
  const [tab, setTab] = React.useState<TabId>("catalog");
  const [loading, setLoading] = React.useState(true);

  // Cascading filter state
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [sessionFilter, setSessionFilter] = React.useState("");
  const [courseFilter, setCourseFilter] = React.useState("");
  const [yearFilter, setYearFilter] = React.useState("");
  const [subjectFilter, setSubjectFilter] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [cascade, setCascade] = React.useState<LibraryFiltersPayload | null>(null);

  // Core data from /api/library/meta
  const [colleges, setColleges] = React.useState<Array<{ id: string; name: string; code: string }>>([]);
  const [books, setBooks] = React.useState<LibraryBookRow[]>([]);
  const [issues, setIssues] = React.useState<IssueRow[]>([]);
  const [students, setStudents] = React.useState<StudentOpt[]>([]);
  const [faculty, setFaculty] = React.useState<FacultyOpt[]>([]);
  const [settings, setSettings] = React.useState<SettingRow[]>([]);
  const [selfStudent, setSelfStudent] = React.useState<{ id: string; collegeId: string; courseId: string; currentYear: number; fullName: string; enrollmentNo: string } | null>(null);
  const [kpis, setKpis] = React.useState({
    totalTitles: 0,
    totalVolumes: 0,
    availableCopies: 0,
    currentlyIssued: 0,
    overdueBooks: 0,
    pendingFines: 0,
  });

  // Student OPAC toggle
  const [studentAllBooks, setStudentAllBooks] = React.useState(false);

  // Modals
  const [addOpen, setAddOpen] = React.useState(false);
  const [editBook, setEditBook] = React.useState<LibraryBookRow | null>(null);
  const [addCopiesBook, setAddCopiesBook] = React.useState<LibraryBookRow | null>(null);
  const [viewCopiesBook, setViewCopiesBook] = React.useState<LibraryBookRow | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);

  // Counter Issue Form
  const [issueForm, setIssueForm] = React.useState({ collegeId: "", borrowerType: "STUDENT" as "STUDENT" | "STAFF", borrowerId: "", barcode: "", dueDate: "" });
  const [showMatchingOnly, setShowMatchingOnly] = React.useState(true);
  const [issuing, setIssuing] = React.useState(false);

  // No-Dues Search
  const [noDuesType, setNoDuesType] = React.useState<"STUDENT" | "STAFF">("STUDENT");
  const [noDuesQuery, setNoDuesQuery] = React.useState("");

  // Rules Form (Super Admin)
  const [ruleForm, setRuleForm] = React.useState({
    collegeId: "",
    accessionPrefix: "",
    studentMaxBooks: 3,
    studentLoanDays: 14,
    facultyMaxBooks: 6,
    facultyLoanDays: 30,
    maxRenewals: 2,
    finePerDayInr: 5,
  });
  const [savingRules, setSavingRules] = React.useState(false);

  // Fetch cascading options whenever collegeFilter / courseFilter / yearFilter change
  React.useEffect(() => {
    if (isStudent) return;
    fetchLibraryFilters({
      collegeId: collegeFilter || undefined,
      courseId: courseFilter && courseFilter !== "COMMON" ? courseFilter : undefined,
      year: yearFilter && Number(yearFilter) > 0 ? yearFilter : undefined,
    })
      .then((d) => setCascade(d))
      .catch(() => {});
  }, [isStudent, collegeFilter, courseFilter, yearFilter]);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (collegeFilter) qs.set("collegeId", collegeFilter);
      if (sessionFilter) qs.set("sessionId", sessionFilter);
      if (courseFilter) qs.set("courseId", courseFilter);
      if (yearFilter !== "") qs.set("academicYear", yearFilter);
      if (subjectFilter) qs.set("subjectId", subjectFilter);
      if (categoryFilter) qs.set("category", categoryFilter);
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/library/meta?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return void toast.error(json.error || "Failed to load library.");
      setColleges(json.colleges || []);
      setBooks(json.books || []);
      setIssues(json.issues || []);
      setStudents(json.students || []);
      setFaculty(json.faculty || []);
      setSettings(json.settings || []);
      setSelfStudent(json.selfStudent || null);
      if (json.kpis) setKpis(json.kpis);
      if (json.colleges?.[0]?.id) {
        setRuleForm((prev) => {
          if (prev.collegeId) return prev;
          const cid = json.colleges[0].id;
          const match = (json.settings || []).find((s: SettingRow) => s.collegeId === cid);
          return {
            collegeId: cid,
            accessionPrefix: match?.accessionPrefix || "",
            studentMaxBooks: match?.studentMaxBooks ?? 3,
            studentLoanDays: match?.studentLoanDays ?? 14,
            facultyMaxBooks: match?.facultyMaxBooks ?? 6,
            facultyLoanDays: match?.facultyLoanDays ?? 30,
            maxRenewals: match?.maxRenewals ?? 2,
            finePerDayInr: Number(match?.finePerDayInr ?? 5),
          };
        });
      }
    } finally {
      setLoading(false);
    }
  }, [collegeFilter, sessionFilter, courseFilter, yearFilter, subjectFilter, categoryFilter, search]);

  React.useEffect(() => {
    const t = setTimeout(() => { void loadAll(); }, 180);
    return () => clearTimeout(t);
  }, [loadAll]);

  async function deleteBook(id: string, title: string) {
    if (!confirm(`Permanently delete "${title}" and its unissued copies?`)) return;
    const res = await fetch(`/api/library/books/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Delete failed.");
    toast.success("Book deleted.");
    await loadAll();
  }

  async function issueBook(e: React.FormEvent) {
    e.preventDefault();
    setIssuing(true);
    try {
      const res = await fetch("/api/library/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: issueForm.collegeId || collegeFilter || undefined,
          borrowerType: issueForm.borrowerType,
          borrowerId: issueForm.borrowerId,
          barcode: issueForm.barcode,
          dueDate: issueForm.dueDate || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not issue book.");
      toast.success(json.message || "Book issued!");
      setIssueForm((f) => ({ ...f, barcode: "" }));
      await loadAll();
    } finally {
      setIssuing(false);
    }
  }

  async function handleIssueAction(issueId: string, body: Record<string, unknown>) {
    const res = await fetch("/api/library/return", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issueId, ...body }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Action failed.");
    toast.success(json.message || "Updated!");
    await loadAll();
  }

  async function saveRules(e: React.FormEvent) {
    e.preventDefault();
    setSavingRules(true);
    try {
      const res = await fetch("/api/library/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ruleForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Save failed.");
      toast.success("Library rules saved!");
      await loadAll();
    } finally {
      setSavingRules(false);
    }
  }

  const activeFilterQS = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (collegeFilter) qs.set("collegeId", collegeFilter);
    if (sessionFilter) qs.set("sessionId", sessionFilter);
    if (courseFilter) qs.set("courseId", courseFilter);
    if (yearFilter !== "") qs.set("academicYear", yearFilter);
    const s = qs.toString();
    return s ? `&${s}` : "";
  }, [collegeFilter, sessionFilter, courseFilter, yearFilter]);

  // Counter helpers
  const counterCollegeId = issueForm.collegeId || collegeFilter;
  const counterStudents = counterCollegeId ? students.filter((s) => s.collegeId === counterCollegeId) : students;
  const counterFaculty = counterCollegeId ? faculty.filter((f) => !f.collegeId || f.collegeId === counterCollegeId) : faculty;
  const selectedStudent = issueForm.borrowerType === "STUDENT" ? students.find((s) => s.id === issueForm.borrowerId) ?? null : null;
  const selectedFaculty = issueForm.borrowerType === "STAFF" ? faculty.find((f) => f.id === issueForm.borrowerId) ?? null : null;
  const borrowerCollegeId = selectedStudent?.collegeId || selectedFaculty?.collegeId || counterCollegeId;
  const borrowerSetting = settings.find((s) => s.collegeId === borrowerCollegeId);
  const borrowerMax = issueForm.borrowerType === "STUDENT" ? (borrowerSetting?.studentMaxBooks ?? 3) : (borrowerSetting?.facultyMaxBooks ?? 6);
  const matchingBooks = React.useMemo(() => {
    if (!selectedStudent) return books.filter((b) => (!counterCollegeId || b.collegeId === counterCollegeId) && b.copies.some((c) => c.status === "AVAILABLE"));
    return books.filter((b) => {
      if (b.collegeId !== selectedStudent.collegeId) return false;
      if (!b.copies.some((c) => c.status === "AVAILABLE")) return false;
      if (!showMatchingOnly) return true;
      return (!b.courseId || b.courseId === selectedStudent.courseId) && (b.academicYear === 0 || b.academicYear === selectedStudent.currentYear);
    });
  }, [books, selectedStudent, counterCollegeId, showMatchingOnly]);

  // No-Dues filtered list
  const noDuesRows = React.useMemo(() => {
    const q = noDuesQuery.trim().toLowerCase();
    if (noDuesType === "STUDENT") {
      return students
        .filter((s) => !q || s.fullName.toLowerCase().includes(q) || s.enrollmentNo.toLowerCase().includes(q) || s.phone.includes(q))
        .slice(0, 60);
    }
    return faculty
      .filter((f) => !q || f.fullName.toLowerCase().includes(q) || f.employeeCode.toLowerCase().includes(q) || f.phone.includes(q))
      .slice(0, 60);
  }, [noDuesType, noDuesQuery, students, faculty]);

  // Student Self-Service Portal View
  if (isStudent) {
    const opacBooks = books.filter((b) => {
      if (!selfStudent || studentAllBooks) return true;
      return (!b.courseId || b.courseId === selfStudent.courseId) && (b.academicYear === 0 || b.academicYear === selfStudent.currentYear);
    });
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Library className="h-6 w-6 text-blue-900" /> My Library Books &amp; OPAC</h1>
          {selfStudent && <p className="text-sm text-slate-600">{selfStudent.fullName} ({selfStudent.enrollmentNo}) · {formatCourseYearOption(selfStudent.currentYear)}</p>}
        </div>
        <Card className="p-5 overflow-x-auto space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Borrowed Books &amp; Dues</h2>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-slate-600">
              <tr><th className="px-3 py-2">Book</th><th className="px-3 py-2">Acc. No.</th><th className="px-3 py-2">Due Date</th><th className="px-3 py-2 text-right">Fine</th><th className="px-3 py-2 text-center">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {issues.map((i) => (
                <tr key={i.id}>
                  <td className="px-3 py-2 font-semibold">{i.copy.book.title}</td>
                  <td className="px-3 py-2 font-mono">{i.copy.accessionNo || i.copy.barcode}</td>
                  <td className="px-3 py-2">{formatDate(i.dueDate)}</td>
                  <td className="px-3 py-2 text-right">{i.liveFine > 0 ? formatINR(i.liveFine) : "—"}</td>
                  <td className="px-3 py-2 text-center"><Badge variant={i.returnedAt ? "muted" : i.isOverdue ? "danger" : "success"}>{i.returnedAt ? "Returned" : i.isOverdue ? "Overdue" : "Issued"}</Badge></td>
                </tr>
              ))}
              {issues.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No books borrowed yet.</td></tr>}
            </tbody>
          </table>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Library OPAC Catalog Search</h2>
            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={studentAllBooks} onChange={(e) => setStudentAllBooks(e.target.checked)} />
                Show all college books
              </label>
              <div className="relative w-60"><Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" /><Input placeholder="Search title / author…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 text-xs" /></div>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr><th className="px-3 py-2">Title &amp; Author</th><th className="px-3 py-2">Course &amp; Year</th><th className="px-3 py-2">Rack</th><th className="px-3 py-2 text-center">Available</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {opacBooks.map((b) => {
                  const avail = b.copies.filter((c) => c.status === "AVAILABLE").length;
                  return (
                    <tr key={b.id}>
                      <td className="px-3 py-2 font-semibold">{b.title}<span className="block text-[10px] font-normal text-slate-500">{b.author}</span></td>
                      <td className="px-3 py-2">{b.courseDisplayName || "Common"} · {formatCourseYearOption(b.academicYear)}</td>
                      <td className="px-3 py-2">{b.rackShelfNo || "—"}</td>
                      <td className="px-3 py-2 text-center"><Badge variant={avail > 0 ? "success" : "danger"}>{avail} / {b.copies.length}</Badge></td>
                    </tr>
                  );
                })}
                {opacBooks.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-slate-500">No matching books found.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Library className="h-7 w-7 text-blue-900" /> Library Management System</h1>
          <p className="text-sm text-slate-600">Multi-college accession register cascading from College → Session → Course → Year → Subject.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
          </Button>
          {canManage && (
            <>
              <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}><Upload className="h-3.5 w-3.5" /> Bulk Import .xlsx</Button>
              <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-3.5 w-3.5" /> Add Book</Button>
            </>
          )}
        </div>
      </div>

      {/* Top 6 KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { l: "Total Unique Titles", v: kpis.totalTitles, c: "text-blue-900", bg: "bg-blue-50", i: BookOpen },
          { l: "Total Volumes", v: kpis.totalVolumes, c: "text-indigo-800", bg: "bg-indigo-50", i: Library },
          { l: "Available on Shelf", v: kpis.availableCopies, c: "text-teal-800", bg: "bg-teal-50", i: CheckCircle2 },
          { l: "Currently Issued", v: kpis.currentlyIssued, c: "text-emerald-800", bg: "bg-emerald-50", i: ArrowLeftRight },
          { l: "Overdue Books", v: kpis.overdueBooks, c: "text-red-700", bg: "bg-red-50", i: AlertTriangle },
          { l: "Pending Fines (₹)", v: formatINR(kpis.pendingFines), c: "text-amber-700", bg: "bg-amber-50", i: IndianRupee },
        ].map((k) => { const I = k.i; return (
          <Card key={k.l} className="p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0"><p className="text-[10px] text-slate-500 font-medium truncate">{k.l}</p><p className={cn("text-lg font-bold mt-0.5 tabular-nums truncate", k.c)}>{k.v}</p></div>
            <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center shrink-0", k.bg, k.c)}><I className="h-4 w-4" /></div>
          </Card>
        ); })}
      </div>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {([
          { id: "catalog", label: "1. Book Catalog & Accession", icon: BookOpen },
          { id: "counter", label: "2. Issue / Return / Renew Desk", icon: ArrowLeftRight },
          { id: "nodues", label: "3. No-Dues Certificates", icon: FileCheck2 },
          { id: "reports", label: "4. Inspection Reports", icon: FileBarChart2 },
          ...(isSuperAdmin ? [{ id: "settings" as TabId, label: "5. Rules & Settings", icon: Settings }] : []),
        ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>).map((t) => {
          const I = t.icon;
          return (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer", tab === t.id ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>
              <I className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* Cascading Filter Bar (shared by Catalog & Reports) */}
      {(tab === "catalog" || tab === "reports") && (
        <Card className="p-3.5">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
            <div className="relative col-span-2 md:col-span-2 lg:col-span-1">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input placeholder="Title, author, ACC..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 text-xs" />
            </div>
            <Select value={collegeFilter} onChange={(e) => { setCollegeFilter(e.target.value); setSessionFilter(""); setCourseFilter(""); setYearFilter(""); setSubjectFilter(""); }} className="h-8 text-xs">
              <option value="">All Colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
            <Select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="h-8 text-xs">
              <option value="">All Sessions</option>
              {(cascade?.sessions || []).map((s) => <option key={s.id} value={s.id}>{s.label}{s.isCurrent ? " *" : ""}</option>)}
            </Select>
            <Select value={courseFilter} onChange={(e) => { setCourseFilter(e.target.value); setYearFilter(""); setSubjectFilter(""); }} className="h-8 text-xs">
              <option value="">All Courses</option>
              <option value="COMMON">Common / All Courses</option>
              {(cascade?.courses || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setSubjectFilter(""); }} className="h-8 text-xs">
              <option value="">All Years</option>
              {(cascade?.courseYears || [
                { value: 1, label: "1st Year" }, { value: 2, label: "2nd Year" }, { value: 3, label: "3rd Year" }, { value: 4, label: "4th Year" }, { value: 0, label: "Common / All Years" },
              ]).map((y) => <option key={y.value} value={String(y.value)}>{y.label}</option>)}
            </Select>
            <Select value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} className="h-8 text-xs">
              <option value="">All Subjects</option>
              {(cascade?.subjects || []).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </Select>
            <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-8 text-xs">
              <option value="">All Categories</option>
              {Object.entries(BOOK_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </div>
        </Card>
      )}

      {/* TAB 1: Catalog */}
      {tab === "catalog" && (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">Showing <strong>{books.length}</strong> title(s) · <strong>{kpis.totalVolumes}</strong> volume(s)</span>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/pdf/library?type=labels${activeFilterQS}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50"><QrCode className="h-3.5 w-3.5" /> QR Labels PDF</a>
              <a href="/api/exports/library?type=template" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50"><FileSpreadsheet className="h-3.5 w-3.5" /> Template</a>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr>
                  <th className="px-3 py-2">Title / Author</th>
                  <th className="px-3 py-2">College</th>
                  <th className="px-3 py-2">Course &amp; Year</th>
                  <th className="px-3 py-2">Session</th>
                  <th className="px-3 py-2">Category / Rack</th>
                  <th className="px-3 py-2">Accession Range</th>
                  <th className="px-3 py-2 text-center">Copies</th>
                  <th className="px-3 py-2 text-right">Total Value</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {books.map((b) => {
                  const avail = b.copies.filter((c) => c.status === "AVAILABLE").length;
                  const firstAcc = b.copies[0]?.accessionNo || b.copies[0]?.barcode || "—";
                  const lastAcc = b.copies[b.copies.length - 1]?.accessionNo || b.copies[b.copies.length - 1]?.barcode || "";
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 max-w-[220px]">
                        <p className="font-semibold text-slate-900 truncate" title={b.title}>{b.title}</p>
                        <p className="text-[10px] text-slate-500 truncate">{b.author}{b.isbn ? ` · ISBN ${b.isbn}` : ""}</p>
                        {b.subject && <p className="text-[10px] text-blue-700 truncate">{b.subject.code} — {b.subject.name}</p>}
                      </td>
                      <td className="px-3 py-2"><span className="font-medium text-slate-800">{b.college.code}</span><span className="block text-[10px] text-slate-500 max-w-[120px] truncate">{b.college.name}</span></td>
                      <td className="px-3 py-2"><span className="font-medium text-slate-800">{b.courseDisplayName || "Common / All Courses"}</span><span className="block text-[10px] text-indigo-700 font-semibold">{formatCourseYearOption(b.academicYear)}</span></td>
                      <td className="px-3 py-2 whitespace-nowrap">{b.academicSession?.label || "—"}</td>
                      <td className="px-3 py-2">{BOOK_CATEGORY_LABELS[b.category] || b.category}<span className="block text-[10px] text-slate-500">{b.rackShelfNo ? `Rack ${b.rackShelfNo}` : b.department}</span></td>
                      <td className="px-3 py-2 font-mono text-[10px] text-slate-700 whitespace-nowrap">{b.copies.length > 1 ? `${firstAcc}..${lastAcc.split("-").pop()}` : firstAcc}</td>
                      <td className="px-3 py-2 text-center"><Badge variant={avail > 0 ? "success" : "danger"}>{avail} / {b.copies.length}</Badge></td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{formatINR(Number(b.unitPrice || 0) * b.copies.length)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button type="button" title="View Copies" onClick={() => setViewCopiesBook(b)} className="p-1 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"><Eye className="h-3.5 w-3.5" /></button>
                          {canManage && (
                            <>
                              <button type="button" title="Edit Book" onClick={() => setEditBook(b)} className="p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
                              <button type="button" title="Add Copies" onClick={() => setAddCopiesBook(b)} className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"><Plus className="h-3.5 w-3.5" /></button>
                            </>
                          )}
                          {isSuperAdmin && (
                            <button type="button" title="Delete Book (Super Admin)" onClick={() => void deleteBook(b.id, b.title)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {books.length === 0 && <tr><td colSpan={9} className="py-10 text-center text-slate-500">No books match these filters. Click &ldquo;+ Add Book&rdquo; or adjust your filters.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 2: Fast Issue / Return / Renew Counter */}
      {tab === "counter" && (
        <div className="space-y-4">
          {canManage && (
            <Card className="p-4 space-y-3">
              <form onSubmit={issueBook} className="grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end text-xs">
                <div>
                  <Label>College</Label>
                  <Select value={issueForm.collegeId} onChange={(e) => setIssueForm({ collegeId: e.target.value, borrowerType: issueForm.borrowerType, borrowerId: "", barcode: "", dueDate: "" })} className="mt-1">
                    <option value="">All Colleges</option>
                    {colleges.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Borrower Type</Label>
                  <Select value={issueForm.borrowerType} onChange={(e) => setIssueForm((f) => ({ ...f, borrowerType: e.target.value as "STUDENT" | "STAFF", borrowerId: "" }))} className="mt-1">
                    <option value="STUDENT">Student</option>
                    <option value="STAFF">Faculty / Staff</option>
                  </Select>
                </div>
                <div className="md:col-span-2">
                  <Label>{issueForm.borrowerType === "STUDENT" ? "Student *" : "Faculty / Staff *"}</Label>
                  <Select required value={issueForm.borrowerId} onChange={(e) => setIssueForm((f) => ({ ...f, borrowerId: e.target.value }))} className="mt-1">
                    <option value="">Select borrower…</option>
                    {issueForm.borrowerType === "STUDENT"
                      ? counterStudents.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo}) · {s.course.code} Y{s.currentYear}</option>)
                      : counterFaculty.map((f) => <option key={f.id} value={f.id}>{f.fullName} ({f.employeeCode})</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Accession No. / Barcode *</Label>
                  <Input required placeholder="e.g. SCN-ACC-0001" value={issueForm.barcode} onChange={(e) => setIssueForm((f) => ({ ...f, barcode: e.target.value }))} className="mt-1" />
                </div>
                <Button type="submit" disabled={issuing}>{issuing ? "Issuing…" : "Issue Book"}</Button>
              </form>

              {(selectedStudent || selectedFaculty) && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 flex flex-col gap-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-bold text-blue-950">{selectedStudent?.fullName ?? selectedFaculty?.fullName}</span>
                      {selectedStudent && <Badge variant="muted">{selectedStudent.course.name} · {formatCourseYearOption(selectedStudent.currentYear)}</Badge>}
                      {selectedFaculty && <Badge variant="muted">{selectedFaculty.designation}</Badge>}
                      <Badge variant={(selectedStudent?.activeBooksCount ?? selectedFaculty?.activeBooksCount ?? 0) >= borrowerMax ? "danger" : "success"}>
                        Active: {selectedStudent?.activeBooksCount ?? selectedFaculty?.activeBooksCount ?? 0} / {borrowerMax}
                      </Badge>
                      {(selectedStudent?.pendingFine ?? selectedFaculty?.pendingFine ?? 0) > 0 && (
                        <Badge variant="danger">Pending Fine: {formatINR(selectedStudent?.pendingFine ?? selectedFaculty?.pendingFine ?? 0)}</Badge>
                      )}
                    </div>
                    {selectedStudent && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
                        <input type="checkbox" checked={showMatchingOnly} onChange={(e) => setShowMatchingOnly(e.target.checked)} />
                        Show books for Student&apos;s Course &amp; Year
                      </label>
                    )}
                  </div>
                  {matchingBooks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {matchingBooks.slice(0, 8).map((b) => {
                        const free = b.copies.find((c) => c.status === "AVAILABLE");
                        if (!free) return null;
                        const code = free.accessionNo || free.barcode;
                        return (
                          <button key={free.id} type="button" onClick={() => setIssueForm((f) => ({ ...f, barcode: code }))} className="rounded border border-blue-300 bg-white px-2 py-1 text-[10px] hover:bg-blue-100 cursor-pointer">
                            <span className="font-mono font-bold text-blue-900">{code}</span> · {b.title.slice(0, 26)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          <Card className="p-4 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr>
                  <th className="px-3 py-2">Book &amp; Acc. No.</th>
                  <th className="px-3 py-2">Borrower</th>
                  <th className="px-3 py-2">College</th>
                  <th className="px-3 py-2">Due Date</th>
                  <th className="px-3 py-2 text-right">Fine</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {issues.map((i) => {
                  const bName = i.student?.fullName ?? i.staff?.fullName ?? "Borrower";
                  const bPhone = i.student?.phone ?? i.staff?.phone ?? "";
                  const fm = FINE_STATUS_META[i.fineStatus] ?? FINE_STATUS_META.NONE;
                  return (
                    <tr key={i.id} className={i.isOverdue ? "bg-red-50/40" : ""}>
                      <td className="px-3 py-2 font-semibold">{i.copy.book.title}<span className="block font-mono text-[10px] text-blue-800">{i.copy.accessionNo || i.copy.barcode}</span></td>
                      <td className="px-3 py-2">{bName}<span className="block text-[10px] text-slate-500">{i.student?.enrollmentNo ?? i.staff?.employeeCode} ({i.borrowerType})</span></td>
                      <td className="px-3 py-2">{i.college.code}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{formatDate(i.dueDate)}{i.isOverdue && <Badge variant="danger" className="ml-1">OVERDUE</Badge>}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{i.liveFine > 0 ? formatINR(i.liveFine) : "—"}</td>
                      <td className="px-3 py-2 text-center"><span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", fm.badgeClass)}>{i.returnedAt ? fm.label : `Issued${i.renewCount > 0 ? ` (R${i.renewCount})` : ""}`}</span></td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        {canManage && !i.returnedAt && (
                          <>
                            <button type="button" onClick={() => void handleIssueAction(i.id, { action: "RENEW" })} className="rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold cursor-pointer">Renew</button>
                            <button type="button" onClick={() => void handleIssueAction(i.id, { action: "RETURN", finePaid: true })} className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Return{i.liveFine > 0 ? ` (₹${i.liveFine})` : ""}</button>
                            {i.liveFine > 0 && i.student && <button type="button" onClick={() => void handleIssueAction(i.id, { action: "RETURN", postToFeeLedger: true })} className="rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Post to Fees</button>}
                            <button type="button" onClick={() => { if (confirm("Mark this copy as LOST?")) void handleIssueAction(i.id, { action: "MARK_LOST" }); }} className="rounded border border-red-300 text-red-700 px-1.5 py-1 text-[10px] font-semibold cursor-pointer">Lost</button>
                            <button type="button" onClick={() => { if (confirm("Mark this copy as DAMAGED?")) void handleIssueAction(i.id, { action: "MARK_DAMAGED" }); }} className="rounded border border-orange-300 text-orange-700 px-1.5 py-1 text-[10px] font-semibold cursor-pointer">Dmg</button>
                          </>
                        )}
                        {isSuperAdmin && i.fineStatus === "PENDING" && <button type="button" onClick={() => void handleIssueAction(i.id, { action: "WAIVE" })} className="rounded bg-purple-700 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Waive</button>}
                        {i.isOverdue && bPhone && <a href={waLink(bPhone, buildOverdueLibraryWhatsAppText({ collegeName: i.college.name, borrowerName: bName, bookTitle: i.copy.book.title, accessionNo: i.copy.accessionNo || i.copy.barcode, dueDate: formatDate(i.dueDate), fineAmount: i.liveFine }))} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white"><MessageCircle className="h-3 w-3" /> WA</a>}
                      </td>
                    </tr>
                  );
                })}
                {issues.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-500">No circulation records found.</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* TAB 3: No-Dues Clearance Certificates */}
      {tab === "nodues" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Library No-Dues Clearance Certificate</h2>
              <p className="text-xs text-slate-600">Verify 0 unreturned books &amp; ₹0 pending fine, then download an official signed A4 No-Dues PDF.</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <Select value={noDuesType} onChange={(e) => setNoDuesType(e.target.value as "STUDENT" | "STAFF")} className="h-8 w-36 text-xs">
                <option value="STUDENT">Students</option>
                <option value="STAFF">Faculty / Staff</option>
              </Select>
              <div className="relative w-64"><Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" /><Input placeholder="Search name, ID, phone…" value={noDuesQuery} onChange={(e) => setNoDuesQuery(e.target.value)} className="pl-8 h-8 text-xs" /></div>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr>
                  <th className="px-3 py-2">Name &amp; ID</th>
                  <th className="px-3 py-2">{noDuesType === "STUDENT" ? "Course & Year" : "Designation"}</th>
                  <th className="px-3 py-2 text-center">Active Books</th>
                  <th className="px-3 py-2 text-right">Pending Fine</th>
                  <th className="px-3 py-2 text-center">Clearance Status</th>
                  <th className="px-3 py-2 text-right">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {noDuesRows.map((row) => {
                  const isStu = noDuesType === "STUDENT";
                  const stu = row as StudentOpt;
                  const stf = row as FacultyOpt;
                  const cleared = row.activeBooksCount === 0 && row.pendingFine <= 0;
                  return (
                    <tr key={row.id}>
                      <td className="px-3 py-2 font-semibold">{row.fullName}<span className="block font-mono text-[10px] text-slate-500">{isStu ? stu.enrollmentNo : stf.employeeCode}</span></td>
                      <td className="px-3 py-2">{isStu ? `${stu.course.name} · ${formatCourseYearOption(stu.currentYear)}` : stf.designation}</td>
                      <td className="px-3 py-2 text-center font-bold">{row.activeBooksCount}</td>
                      <td className="px-3 py-2 text-right font-bold">{row.pendingFine > 0 ? formatINR(row.pendingFine) : "₹0"}</td>
                      <td className="px-3 py-2 text-center"><Badge variant={cleared ? "success" : "danger"}>{cleared ? "CLEARED ✓" : "DUES PENDING"}</Badge></td>
                      <td className="px-3 py-2 text-right">
                        <a
                          href={`/api/pdf/library?type=nodues&borrowerType=${noDuesType}&borrowerId=${row.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn("inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-white", cleared ? "bg-emerald-700 hover:bg-emerald-800" : "bg-red-700 hover:bg-red-800")}
                        >
                          <Download className="h-3.5 w-3.5" /> {cleared ? "No-Dues PDF" : "Hold Slip PDF"}
                        </a>
                      </td>
                    </tr>
                  );
                })}
                {noDuesRows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">No matching borrowers found.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 4: Inspection Reports */}
      {tab === "reports" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            { t: "1. Official Accession Register (LIC Format)", d: "Sl. No., Acc. No., Purchase Date, College, Course & Year, Subject, Author, Title, Publisher, Ed./Yr, Bill/Vendor, Price ₹ & Status.", pdf: `/api/pdf/library?type=accession${activeFilterQS}`, xlsx: `/api/exports/library?type=accession${activeFilterQS}` },
            { t: "2. Course & Year-Wise Titles vs Volumes Summary", d: "Audit table grouped by College → Course → Course Year showing Unique Titles, Total Volumes, Journals & Book Value (INR).", pdf: `/api/pdf/library?type=summary${activeFilterQS}`, xlsx: `/api/exports/library?type=summary${activeFilterQS}` },
            { t: "3. QR Barcode / Accession Labels (24-up A4)", d: "Printable sticker labels with College Code, Course, Year, Accession No., Title, Author, Rack & QR scan code.", pdf: `/api/pdf/library?type=labels${activeFilterQS}`, xlsx: null },
            { t: "4. Overdue & Fine Defaulters Audit", d: "Active overdue borrowers filtered by College, Session, Course & Year for exam/no-dues follow-up.", pdf: null, xlsx: `/api/exports/library?type=overdue${activeFilterQS}` },
          ].map((rep) => (
            <Card key={rep.t} className="p-5 flex flex-col justify-between gap-3">
              <div><h3 className="text-sm font-bold text-slate-900">{rep.t}</h3><p className="text-xs text-slate-600 mt-1">{rep.d}</p></div>
              <div className="flex flex-wrap gap-2">
                {rep.pdf && <a href={rep.pdf} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white"><Download className="h-3.5 w-3.5" /> PDF</a>}
                {rep.xlsx && <a href={rep.xlsx} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"><FileSpreadsheet className="h-3.5 w-3.5" /> Excel</a>}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* TAB 5: Super Admin Rules & Settings */}
      {tab === "settings" && isSuperAdmin && (
        <Card className="p-6 max-w-2xl">
          <h2 className="text-base font-bold text-slate-900 mb-3">Library Rules, Accession Prefix &amp; Fine Settings (Super Admin)</h2>
          <form onSubmit={saveRules} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>College *</Label>
                <Select
                  value={ruleForm.collegeId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    const match = settings.find((s) => s.collegeId === cid);
                    setRuleForm({
                      collegeId: cid,
                      accessionPrefix: match?.accessionPrefix || "",
                      studentMaxBooks: match?.studentMaxBooks ?? 3,
                      studentLoanDays: match?.studentLoanDays ?? 14,
                      facultyMaxBooks: match?.facultyMaxBooks ?? 6,
                      facultyLoanDays: match?.facultyLoanDays ?? 30,
                      maxRenewals: match?.maxRenewals ?? 2,
                      finePerDayInr: Number(match?.finePerDayInr ?? 5),
                    });
                  }}
                  className="mt-1"
                >
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                </Select>
              </div>
              <div>
                <Label>Accession Number Prefix</Label>
                <Input placeholder="Auto (e.g. SCN-ACC)" value={ruleForm.accessionPrefix} onChange={(e) => setRuleForm((f) => ({ ...f, accessionPrefix: e.target.value.toUpperCase() }))} className="mt-1 font-mono" />
              </div>
              <div><Label>Student Max Books</Label><Input type="number" min={1} max={20} value={ruleForm.studentMaxBooks} onChange={(e) => setRuleForm((f) => ({ ...f, studentMaxBooks: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Student Loan Days</Label><Input type="number" min={1} max={90} value={ruleForm.studentLoanDays} onChange={(e) => setRuleForm((f) => ({ ...f, studentLoanDays: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Faculty Max Books</Label><Input type="number" min={1} max={30} value={ruleForm.facultyMaxBooks} onChange={(e) => setRuleForm((f) => ({ ...f, facultyMaxBooks: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Faculty Loan Days</Label><Input type="number" min={1} max={180} value={ruleForm.facultyLoanDays} onChange={(e) => setRuleForm((f) => ({ ...f, facultyLoanDays: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Max Renewals Allowed</Label><Input type="number" min={0} max={10} value={ruleForm.maxRenewals} onChange={(e) => setRuleForm((f) => ({ ...f, maxRenewals: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Overdue Fine Per Day (INR)</Label><Input type="number" min={0} max={500} value={ruleForm.finePerDayInr} onChange={(e) => setRuleForm((f) => ({ ...f, finePerDayInr: Number(e.target.value) }))} className="mt-1" /></div>
            </div>
            <Button type="submit" disabled={savingRules}>{savingRules ? "Saving…" : "Save Library Rules"}</Button>
          </form>
        </Card>
      )}

      {/* Modals */}
      <BookFormModal open={addOpen} onClose={() => setAddOpen(false)} mode="add" initialCollegeId={collegeFilter || colleges[0]?.id || ""} onSaved={loadAll} />
      <BookFormModal open={Boolean(editBook)} onClose={() => setEditBook(null)} mode="edit" initialCollegeId={editBook?.collegeId || ""} bookToEdit={editBook} onSaved={loadAll} />
      <AddCopiesModal book={addCopiesBook} onClose={() => setAddCopiesBook(null)} onSaved={loadAll} />
      <ViewCopiesModal book={viewCopiesBook} onClose={() => setViewCopiesBook(null)} />
      <BulkImportModal open={importOpen} onClose={() => setImportOpen(false)} initialCollegeId={collegeFilter || colleges[0]?.id || ""} onImported={loadAll} />
    </div>
  );
}
