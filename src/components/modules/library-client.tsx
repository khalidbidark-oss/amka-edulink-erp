"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  IndianRupee,
  Library,
  MessageCircle,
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
import { Modal } from "@/components/ui/modal";
import {
  BOOK_CATEGORY_LABELS,
  buildOverdueLibraryWhatsAppText,
  FINE_STATUS_META,
} from "@/lib/library-lms-2026";
import { cn, formatDate, formatINR } from "@/lib/utils";

type TabId = "catalog" | "counter" | "reports" | "settings";

interface CollegeOpt { id: string; name: string; code: string }
interface CourseOpt { id: string; name: string; code: string; collegeId: string }
interface SubjectOpt { id: string; code: string; name: string; courseId: string }
interface BookRow {
  id: string;
  collegeId: string;
  department: string;
  isbn: string | null;
  title: string;
  author: string;
  publisher: string | null;
  edition: string | null;
  category: string;
  rackShelfNo: string | null;
  unitPrice: string | number;
  college: { id: string; code: string; name: string };
  course: { id: string; name: string; code: string } | null;
  copies: Array<{ id: string; barcode: string; accessionNo: string | null; status: string }>;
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
  copy: { id: string; barcode: string; accessionNo: string | null; book: { title: string; author: string } };
  student: { id: string; fullName: string; enrollmentNo: string; phone: string } | null;
  staff: { id: string; fullName: string; employeeCode: string; phone: string } | null;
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
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");

  const [colleges, setColleges] = React.useState<CollegeOpt[]>([]);
  const [courses, setCourses] = React.useState<CourseOpt[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOpt[]>([]);
  const [books, setBooks] = React.useState<BookRow[]>([]);
  const [issues, setIssues] = React.useState<IssueRow[]>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string; collegeId: string }>>([]);
  const [faculty, setFaculty] = React.useState<Array<{ id: string; fullName: string; employeeCode: string }>>([]);
  const [settings, setSettings] = React.useState<Array<{ collegeId: string; studentMaxBooks: number; studentLoanDays: number; facultyMaxBooks: number; facultyLoanDays: number; finePerDayInr: string | number }>>([]);
  const [kpis, setKpis] = React.useState({ totalTitles: 0, totalVolumes: 0, currentlyIssued: 0, overdueBooks: 0, pendingFines: 0 });

  const [addOpen, setAddOpen] = React.useState(false);
  const [bForm, setBForm] = React.useState({
    collegeId: "", courseId: "", subjectId: "", department: "Nursing", isbn: "", title: "", author: "",
    publisher: "", edition: "", category: "TEXTBOOK", rackShelfNo: "", unitPrice: 0, copiesCount: 3, billInvoiceNo: "", vendorName: "",
  });
  const [savingBook, setSavingBook] = React.useState(false);

  const [issueForm, setIssueForm] = React.useState({ barcode: "", borrowerType: "STUDENT", borrowerId: "" });
  const [issuing, setIssuing] = React.useState(false);
  const importRef = React.useRef<HTMLInputElement>(null);
  const [importing, setImporting] = React.useState(false);

  const [ruleForm, setRuleForm] = React.useState({ collegeId: "", studentMaxBooks: 3, studentLoanDays: 14, facultyMaxBooks: 6, facultyLoanDays: 30, finePerDayInr: 5 });
  const [savingRules, setSavingRules] = React.useState(false);

  const loadAll = React.useCallback(async (colId?: string) => {
    setLoading(true);
    try {
      const qs = colId ? `?collegeId=${encodeURIComponent(colId)}` : "";
      const res = await fetch(`/api/library/meta${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return void toast.error(json.error || "Failed to load library.");
      setColleges(json.colleges || []);
      setCourses(json.courses || []);
      setSubjects(json.subjects || []);
      setBooks(json.books || []);
      setIssues(json.issues || []);
      setStudents(json.students || []);
      setFaculty(json.faculty || []);
      setSettings(json.settings || []);
      if (json.kpis) setKpis(json.kpis);
      if (json.colleges?.[0]?.id && !ruleForm.collegeId) {
        const cid = json.colleges[0].id;
        const match = (json.settings || []).find((s: { collegeId: string }) => s.collegeId === cid);
        setRuleForm({
          collegeId: cid,
          studentMaxBooks: match?.studentMaxBooks ?? 3,
          studentLoanDays: match?.studentLoanDays ?? 14,
          facultyMaxBooks: match?.facultyMaxBooks ?? 6,
          facultyLoanDays: match?.facultyLoanDays ?? 30,
          finePerDayInr: Number(match?.finePerDayInr ?? 5),
        });
      }
    } finally {
      setLoading(false);
    }
  }, [ruleForm.collegeId]);

  React.useEffect(() => { loadAll(collegeFilter); }, [loadAll, collegeFilter]);

  const filteredBooks = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) =>
      !q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q) ||
      (b.isbn || "").toLowerCase().includes(q) ||
      b.copies.some((c) => (c.accessionNo || c.barcode).toLowerCase().includes(q))
    );
  }, [books, search]);

  async function saveBook(e: React.FormEvent) {
    e.preventDefault();
    setSavingBook(true);
    try {
      const res = await fetch("/api/library/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bForm, collegeId: bForm.collegeId || collegeFilter || colleges[0]?.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not add book.");
      toast.success(json.message || "Book added!");
      setAddOpen(false);
      await loadAll(collegeFilter);
    } finally { setSavingBook(false); }
  }

  async function deleteBook(id: string, title: string) {
    if (!confirm(`Permanently delete "${title}"?`)) return;
    const res = await fetch(`/api/library/books/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Delete failed.");
    toast.success("Book deleted.");
    await loadAll(collegeFilter);
  }

  async function handleImport(file: File | undefined) {
    if (!file) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("collegeId", collegeFilter || colleges[0]?.id || "");
      const res = await fetch("/api/library/books/import", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Import failed.");
      toast.success(json.message || "Books imported!");
      await loadAll(collegeFilter);
    } finally {
      setImporting(false);
      if (importRef.current) importRef.current.value = "";
    }
  }

  async function issueBook(e: React.FormEvent) {
    e.preventDefault();
    setIssuing(true);
    try {
      const res = await fetch("/api/library/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(issueForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not issue book.");
      toast.success(json.message || "Book issued!");
      setIssueForm((f) => ({ ...f, barcode: "" }));
      await loadAll(collegeFilter);
    } finally { setIssuing(false); }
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
    await loadAll(collegeFilter);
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
      toast.success("Library loan rules saved!");
      await loadAll(collegeFilter);
    } finally { setSavingRules(false); }
  }

  if (isStudent) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">My Library Books &amp; Dues</h1>
        <Card className="p-5 overflow-x-auto">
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
              {issues.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">No books borrowed yet.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Library className="h-7 w-7 text-blue-900" /> Library Management System</h1>
          <p className="text-sm text-slate-600">Inspection-ready accession register, QR book labels, fast issue/return counter &amp; fine ledger sync.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSuperAdmin && (
            <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="h-9 text-xs w-52">
              <option value="">All Colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={() => loadAll(collegeFilter)} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { l: "Total Titles", v: kpis.totalTitles, c: "text-blue-900", bg: "bg-blue-50", i: BookOpen },
          { l: "Total Volumes", v: kpis.totalVolumes, c: "text-indigo-800", bg: "bg-indigo-50", i: Library },
          { l: "Currently Issued", v: kpis.currentlyIssued, c: "text-emerald-800", bg: "bg-emerald-50", i: ArrowLeftRight },
          { l: "Overdue Books", v: kpis.overdueBooks, c: "text-red-700", bg: "bg-red-50", i: AlertTriangle },
          { l: "Pending Fines (₹)", v: formatINR(kpis.pendingFines), c: "text-amber-700", bg: "bg-amber-50", i: IndianRupee },
        ].map((k) => { const I = k.i; return (
          <Card key={k.l} className="p-4 flex items-center justify-between gap-2">
            <div><p className="text-[11px] text-slate-500 font-medium">{k.l}</p><p className={cn("text-xl font-bold mt-1 tabular-nums", k.c)}>{k.v}</p></div>
            <div className={cn("h-9 w-9 rounded-xl flex items-center justify-center", k.bg, k.c)}><I className="h-5 w-5" /></div>
          </Card>
        ); })}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {([
          { id: "catalog", label: "1. Book Catalog & Accession", icon: BookOpen },
          { id: "counter", label: "2. Issue / Return / Renew Counter", icon: ArrowLeftRight },
          { id: "reports", label: "3. Inspection Reports (PDF / Excel)", icon: FileBarChart2 },
          ...(isSuperAdmin ? [{ id: "settings" as TabId, label: "4. Rules & Settings", icon: Settings }] : []),
        ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>).map((t) => {
          const I = t.icon;
          return <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer", tab === t.id ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}><I className="h-3.5 w-3.5" /> {t.label}</button>;
        })}
      </div>

      {tab === "catalog" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-72"><Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" /><Input placeholder="Search title, author, ISBN, ACC-..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 text-xs" /></div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/pdf/library?type=labels${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"><QrCode className="h-3.5 w-3.5" /> Print Labels PDF</a>
              <a href="/api/exports/library?type=template" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"><FileSpreadsheet className="h-3.5 w-3.5" /> Template</a>
              {canManage && (
                <>
                  <input ref={importRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => handleImport(e.target.files?.[0])} />
                  <Button size="sm" variant="outline" disabled={importing} onClick={() => importRef.current?.click()}><Upload className="h-3.5 w-3.5" /> {importing ? "Importing..." : "Bulk Import .xlsx"}</Button>
                  <Button size="sm" onClick={() => { setBForm((f) => ({ ...f, collegeId: collegeFilter || colleges[0]?.id || "" })); setAddOpen(true); }}><Plus className="h-3.5 w-3.5" /> Add Book</Button>
                </>
              )}
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr><th className="px-3 py-2">Title &amp; Author</th><th className="px-3 py-2">Category / Dept</th><th className="px-3 py-2">Rack / Price</th><th className="px-3 py-2 text-center">Copies (Avail/Tot)</th>{isSuperAdmin && <th className="px-3 py-2 text-right">Action</th>}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBooks.map((b) => {
                  const avail = b.copies.filter((c) => c.status === "AVAILABLE").length;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2"><p className="font-semibold text-slate-900">{b.title}</p><p className="text-[10px] text-slate-500">{b.author} {b.isbn ? `· ISBN ${b.isbn}` : ""}</p></td>
                      <td className="px-3 py-2">{BOOK_CATEGORY_LABELS[b.category] || b.category}<span className="block text-[10px] text-slate-500">{b.course?.name || b.department}</span></td>
                      <td className="px-3 py-2">{b.rackShelfNo || "—"}<span className="block text-[10px] text-slate-500">{formatINR(b.unitPrice)}</span></td>
                      <td className="px-3 py-2 text-center"><Badge variant={avail > 0 ? "success" : "danger"}>{avail} / {b.copies.length}</Badge><span className="block font-mono text-[9px] text-slate-400 mt-0.5">{b.copies[0]?.accessionNo || b.copies[0]?.barcode}{b.copies.length > 1 ? `..+${b.copies.length - 1}` : ""}</span></td>
                      {isSuperAdmin && <td className="px-3 py-2 text-right"><button type="button" onClick={() => deleteBook(b.id, b.title)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button></td>}
                    </tr>
                  );
                })}
                {filteredBooks.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">No books found. Add a book or bulk import Excel!</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "counter" && (
        <div className="space-y-4">
          {canManage && (
            <Card className="p-4">
              <form onSubmit={issueBook} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs">
                <div><Label>Borrower Type</Label><Select value={issueForm.borrowerType} onChange={(e) => setIssueForm({ barcode: issueForm.barcode, borrowerType: e.target.value, borrowerId: "" })} className="mt-1"><option value="STUDENT">Student</option><option value="STAFF">Faculty / Staff</option></Select></div>
                <div><Label>{issueForm.borrowerType === "STUDENT" ? "Student *" : "Faculty / Staff *"}</Label><Select required value={issueForm.borrowerId} onChange={(e) => setIssueForm((f) => ({ ...f, borrowerId: e.target.value }))} className="mt-1"><option value="">Select borrower...</option>{issueForm.borrowerType === "STUDENT" ? students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo})</option>) : faculty.map((f) => <option key={f.id} value={f.id}>{f.fullName} ({f.employeeCode})</option>)}</Select></div>
                <div><Label>Accession No. / Barcode *</Label><Input required placeholder="e.g., ACC-0001" value={issueForm.barcode} onChange={(e) => setIssueForm((f) => ({ ...f, barcode: e.target.value }))} className="mt-1" /></div>
                <Button type="submit" disabled={issuing}>{issuing ? "Issuing..." : "Issue Book"}</Button>
              </form>
            </Card>
          )}
          <Card className="p-5 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr><th className="px-3 py-2">Book &amp; Acc. No.</th><th className="px-3 py-2">Borrower</th><th className="px-3 py-2">Due Date</th><th className="px-3 py-2 text-right">Fine</th><th className="px-3 py-2 text-center">Status</th><th className="px-3 py-2 text-right">Actions</th></tr>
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
                      <td className="px-3 py-2">{formatDate(i.dueDate)}{i.isOverdue && <Badge variant="danger" className="ml-1">OVERDUE</Badge>}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{i.liveFine > 0 ? formatINR(i.liveFine) : "—"}</td>
                      <td className="px-3 py-2 text-center"><span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", fm.badgeClass)}>{i.returnedAt ? fm.label : "Issued"}</span></td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        {canManage && !i.returnedAt && (
                          <>
                            <button type="button" onClick={() => handleIssueAction(i.id, { action: "RENEW" })} className="rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold cursor-pointer">Renew +14d</button>
                            <button type="button" onClick={() => handleIssueAction(i.id, { action: "RETURN", finePaid: true })} className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Return{i.liveFine > 0 ? ` (₹${i.liveFine})` : ""}</button>
                            {i.liveFine > 0 && i.student && <button type="button" onClick={() => handleIssueAction(i.id, { action: "RETURN", postToFeeLedger: true })} className="rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Post to Fees</button>}
                          </>
                        )}
                        {isSuperAdmin && i.fineStatus === "PENDING" && <button type="button" onClick={() => handleIssueAction(i.id, { action: "WAIVE" })} className="rounded bg-purple-700 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Waive</button>}
                        {i.isOverdue && bPhone && <a href={waLink(bPhone, buildOverdueLibraryWhatsAppText({ collegeName: i.college.name, borrowerName: bName, bookTitle: i.copy.book.title, accessionNo: i.copy.accessionNo || i.copy.barcode, dueDate: formatDate(i.dueDate), fineAmount: i.liveFine }))} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white"><MessageCircle className="h-3 w-3" /> WA</a>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === "reports" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { t: "1. Accession Register (LIC Format)", d: "Acc. No., Date, Author, Title, Publisher, Edition, Bill No., Price & Status.", pdf: `/api/pdf/library?type=accession${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`, xlsx: `/api/exports/library?type=accession${collegeFilter ? `&collegeId=${collegeFilter}` : ""}` },
            { t: "2. Titles vs Volumes Summary", d: "Course/Dept-wise Unique Titles, Total Volumes, Journals & Total Value (INR).", pdf: `/api/pdf/library?type=summary${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`, xlsx: null },
            { t: "3. Overdue & Fine Defaulters", d: "Active overdue borrowers, accession numbers & contact list for no-dues audit.", pdf: null, xlsx: `/api/exports/library?type=overdue${collegeFilter ? `&collegeId=${collegeFilter}` : ""}` },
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

      {tab === "settings" && isSuperAdmin && (
        <Card className="p-6 max-w-xl">
          <h2 className="text-base font-bold text-slate-900 mb-3">Library Loan Rules &amp; Fine Settings (Super Admin)</h2>
          <form onSubmit={saveRules} className="space-y-3 text-xs">
            <div><Label>College</Label><Select value={ruleForm.collegeId} onChange={(e) => {
              const cid = e.target.value;
              const match = settings.find((s) => s.collegeId === cid);
              setRuleForm({ collegeId: cid, studentMaxBooks: match?.studentMaxBooks ?? 3, studentLoanDays: match?.studentLoanDays ?? 14, facultyMaxBooks: match?.facultyMaxBooks ?? 6, facultyLoanDays: match?.facultyLoanDays ?? 30, finePerDayInr: Number(match?.finePerDayInr ?? 5) });
            }} className="mt-1">{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Student Max Books</Label><Input type="number" min={1} value={ruleForm.studentMaxBooks} onChange={(e) => setRuleForm((f) => ({ ...f, studentMaxBooks: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Student Loan Days</Label><Input type="number" min={1} value={ruleForm.studentLoanDays} onChange={(e) => setRuleForm((f) => ({ ...f, studentLoanDays: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Faculty Max Books</Label><Input type="number" min={1} value={ruleForm.facultyMaxBooks} onChange={(e) => setRuleForm((f) => ({ ...f, facultyMaxBooks: Number(e.target.value) }))} className="mt-1" /></div>
              <div><Label>Faculty Loan Days</Label><Input type="number" min={1} value={ruleForm.facultyLoanDays} onChange={(e) => setRuleForm((f) => ({ ...f, facultyLoanDays: Number(e.target.value) }))} className="mt-1" /></div>
              <div className="col-span-2"><Label>Overdue Fine Per Day (INR)</Label><Input type="number" min={0} value={ruleForm.finePerDayInr} onChange={(e) => setRuleForm((f) => ({ ...f, finePerDayInr: Number(e.target.value) }))} className="mt-1" /></div>
            </div>
            <Button type="submit" disabled={savingRules}>{savingRules ? "Saving..." : "Save Loan Rules"}</Button>
          </form>
        </Card>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Book & Auto-Generate Accession Numbers" size="lg">
        <form onSubmit={saveBook} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label>Book Title *</Label><Input required value={bForm.title} onChange={(e) => setBForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" /></div>
            <div><Label>Author *</Label><Input required value={bForm.author} onChange={(e) => setBForm((f) => ({ ...f, author: e.target.value }))} className="mt-1" /></div>
            <div><Label>Department *</Label><Input required value={bForm.department} onChange={(e) => setBForm((f) => ({ ...f, department: e.target.value }))} className="mt-1" /></div>
            <div><Label>Category</Label><Select value={bForm.category} onChange={(e) => setBForm((f) => ({ ...f, category: e.target.value }))} className="mt-1">{Object.entries(BOOK_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
            <div><Label>Course (Optional)</Label><Select value={bForm.courseId} onChange={(e) => setBForm((f) => ({ ...f, courseId: e.target.value }))} className="mt-1"><option value="">All Courses</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <div><Label>Subject (Optional)</Label><Select value={bForm.subjectId} onChange={(e) => setBForm((f) => ({ ...f, subjectId: e.target.value }))} className="mt-1"><option value="">General</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
            <div><Label>ISBN</Label><Input value={bForm.isbn} onChange={(e) => setBForm((f) => ({ ...f, isbn: e.target.value }))} className="mt-1" /></div>
            <div><Label>Publisher</Label><Input value={bForm.publisher} onChange={(e) => setBForm((f) => ({ ...f, publisher: e.target.value }))} className="mt-1" /></div>
            <div><Label>Edition</Label><Input value={bForm.edition} onChange={(e) => setBForm((f) => ({ ...f, edition: e.target.value }))} className="mt-1" /></div>
            <div><Label>Rack / Shelf No.</Label><Input value={bForm.rackShelfNo} onChange={(e) => setBForm((f) => ({ ...f, rackShelfNo: e.target.value }))} className="mt-1" /></div>
            <div><Label>Unit Price (INR)</Label><Input type="number" min={0} value={bForm.unitPrice} onChange={(e) => setBForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>No. of Copies *</Label><Input type="number" required min={1} max={200} value={bForm.copiesCount} onChange={(e) => setBForm((f) => ({ ...f, copiesCount: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Bill / Invoice No.</Label><Input value={bForm.billInvoiceNo} onChange={(e) => setBForm((f) => ({ ...f, billInvoiceNo: e.target.value }))} className="mt-1" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button type="submit" disabled={savingBook}>{savingBook ? "Saving..." : "Add Book & Copies"}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
