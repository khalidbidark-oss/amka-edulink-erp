"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, FileSpreadsheet, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { BOOK_CATEGORY_LABELS, formatCourseYearOption } from "@/lib/library-lms-2026";
import { formatDate, formatINR } from "@/lib/utils";

export interface LibraryFilterCollege { id: string; name: string; code: string }
export interface LibraryFilterSession { id: string; label: string; isCurrent: boolean; collegeId: string | null; status?: string }
export interface LibraryFilterCourse { id: string; code: string; name: string; department: string; level?: string; durationYears: number }
export interface LibraryFilterYear { value: number; label: string }
export interface LibraryFilterSubject { id: string; code: string; name: string; courseId: string; academicYear: number }

export interface LibraryFiltersPayload {
  colleges: LibraryFilterCollege[];
  activeCollegeId: string;
  sessions: LibraryFilterSession[];
  courses: LibraryFilterCourse[];
  courseYears: LibraryFilterYear[];
  subjects: LibraryFilterSubject[];
  accessionPrefix: string;
  nextAccessionSeq: number;
}

export interface LibraryBookCopyItem {
  id: string;
  barcode: string;
  accessionNo: string | null;
  status: string;
  purchaseDate?: string | null;
  billInvoiceNo?: string | null;
  vendorName?: string | null;
  unitPrice?: string | number | null;
}

export interface LibraryBookRow {
  id: string;
  collegeId: string;
  academicSessionId: string | null;
  courseId: string | null;
  academicYear: number;
  subjectId: string | null;
  department: string;
  isbn: string | null;
  title: string;
  author: string;
  publisher: string | null;
  edition: string | null;
  publicationYear: number | null;
  language: string | null;
  category: string;
  rackShelfNo: string | null;
  unitPrice: string | number;
  college: { id: string; code: string; name: string };
  academicSession: { id: string; label: string; isCurrent: boolean } | null;
  course: { id: string; name: string; code: string } | null;
  courseDisplayName: string | null;
  subject: { id: string; code: string; name: string } | null;
  copies: LibraryBookCopyItem[];
}

export async function fetchLibraryFilters(params: { collegeId?: string; courseId?: string; year?: string | number }): Promise<LibraryFiltersPayload> {
  const qs = new URLSearchParams();
  if (params.collegeId) qs.set("collegeId", params.collegeId);
  if (params.courseId) qs.set("courseId", params.courseId);
  if (params.year !== undefined && params.year !== "") qs.set("year", String(params.year));
  const res = await fetch(`/api/library/filters?${qs.toString()}`, { cache: "no-store" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to load cascading dropdowns.");
  return json as LibraryFiltersPayload;
}

export function BookFormModal({
  open,
  onClose,
  mode,
  initialCollegeId,
  bookToEdit,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  mode: "add" | "edit";
  initialCollegeId: string;
  bookToEdit?: LibraryBookRow | null;
  onSaved: () => Promise<void>;
}) {
  const [filters, setFilters] = React.useState<LibraryFiltersPayload | null>(null);
  const [loadingOpts, setLoadingOpts] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [form, setForm] = React.useState({
    collegeId: "",
    academicSessionId: "",
    courseId: "",
    academicYear: 0,
    subjectId: "",
    department: "General",
    title: "",
    author: "",
    category: "TEXTBOOK",
    isbn: "",
    publisher: "",
    edition: "",
    publicationYear: "",
    language: "English",
    rackShelfNo: "",
    unitPrice: 0,
    copiesCount: 3,
    billInvoiceNo: "",
    vendorName: "",
    purchaseDate: new Date().toISOString().slice(0, 10),
  });

  const [quickSubOpen, setQuickSubOpen] = React.useState(false);
  const [quickSub, setQuickSub] = React.useState({ code: "", name: "" });
  const [savingSub, setSavingSub] = React.useState(false);

  const loadCascade = React.useCallback(async (cid: string, courseId: string, year: number, autoFillSession: boolean) => {
    setLoadingOpts(true);
    try {
      const data = await fetchLibraryFilters({
        collegeId: cid || undefined,
        courseId: courseId || undefined,
        year: year > 0 ? year : undefined,
      });
      setFilters(data);
      setForm((prev) => {
        const nextCollege = prev.collegeId || data.activeCollegeId;
        const currentSess = data.sessions.find((s) => s.isCurrent) ?? data.sessions[0];
        return {
          ...prev,
          collegeId: nextCollege,
          academicSessionId: autoFillSession && !prev.academicSessionId && currentSess ? currentSess.id : prev.academicSessionId,
        };
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load filters.");
    } finally {
      setLoadingOpts(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    setQuickSubOpen(false);
    if (mode === "edit" && bookToEdit) {
      setForm({
        collegeId: bookToEdit.collegeId,
        academicSessionId: bookToEdit.academicSessionId || "",
        courseId: bookToEdit.courseId || "",
        academicYear: bookToEdit.academicYear || 0,
        subjectId: bookToEdit.subjectId || "",
        department: bookToEdit.department || "General",
        title: bookToEdit.title,
        author: bookToEdit.author,
        category: bookToEdit.category,
        isbn: bookToEdit.isbn || "",
        publisher: bookToEdit.publisher || "",
        edition: bookToEdit.edition || "",
        publicationYear: bookToEdit.publicationYear ? String(bookToEdit.publicationYear) : "",
        language: bookToEdit.language || "English",
        rackShelfNo: bookToEdit.rackShelfNo || "",
        unitPrice: Number(bookToEdit.unitPrice || 0),
        copiesCount: 1,
        billInvoiceNo: "",
        vendorName: "",
        purchaseDate: new Date().toISOString().slice(0, 10),
      });
      void loadCascade(bookToEdit.collegeId, bookToEdit.courseId || "", bookToEdit.academicYear || 0, false);
    } else {
      setForm({
        collegeId: initialCollegeId,
        academicSessionId: "",
        courseId: "",
        academicYear: 1,
        subjectId: "",
        department: "General",
        title: "",
        author: "",
        category: "TEXTBOOK",
        isbn: "",
        publisher: "",
        edition: "",
        publicationYear: "",
        language: "English",
        rackShelfNo: "",
        unitPrice: 0,
        copiesCount: 3,
        billInvoiceNo: "",
        vendorName: "",
        purchaseDate: new Date().toISOString().slice(0, 10),
      });
      void loadCascade(initialCollegeId, "", 1, true);
    }
  }, [open, mode, initialCollegeId, bookToEdit, loadCascade]);

  function handleCollegeChange(nextCid: string) {
    setForm((f) => ({ ...f, collegeId: nextCid, academicSessionId: "", courseId: "", academicYear: 1, subjectId: "" }));
    void loadCascade(nextCid, "", 1, true);
  }

  function handleCourseChange(nextCourseId: string) {
    const matched = filters?.courses.find((c) => c.id === nextCourseId);
    setForm((f) => ({
      ...f,
      courseId: nextCourseId,
      academicYear: nextCourseId ? 1 : 0,
      subjectId: "",
      department: matched?.department || f.department || "General",
    }));
    void loadCascade(form.collegeId, nextCourseId, nextCourseId ? 1 : 0, false);
  }

  function handleYearChange(nextYear: number) {
    setForm((f) => ({ ...f, academicYear: nextYear, subjectId: "" }));
    void loadCascade(form.collegeId, form.courseId, nextYear, false);
  }

  async function handleQuickAddSubject() {
    if (!form.collegeId || !form.courseId || form.academicYear < 1) {
      return void toast.error("Select a specific Course and Year (1st Year+) first.");
    }
    if (!quickSub.code.trim() || !quickSub.name.trim()) {
      return void toast.error("Enter both Subject Code and Name.");
    }
    setSavingSub(true);
    try {
      const res = await fetch("/api/academics/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: form.collegeId,
          courseId: form.courseId,
          academicYear: form.academicYear,
          code: quickSub.code.trim().toUpperCase(),
          name: quickSub.name.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not add subject.");
      toast.success(`Subject "${json.data.code}" created!`);
      setQuickSub({ code: "", name: "" });
      setQuickSubOpen(false);
      await loadCascade(form.collegeId, form.courseId, form.academicYear, false);
      setForm((f) => ({ ...f, subjectId: json.data.id }));
    } finally {
      setSavingSub(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.collegeId) return void toast.error("Select a College.");
    if (!form.academicSessionId) return void toast.error("Select an Academic Session.");
    setSaving(true);
    try {
      const url = mode === "edit" && bookToEdit ? `/api/library/books/${bookToEdit.id}` : "/api/library/books";
      const method = mode === "edit" ? "PATCH" : "POST";
      const payload =
        mode === "edit"
          ? {
              action: "EDIT",
              academicSessionId: form.academicSessionId || null,
              courseId: form.courseId || null,
              academicYear: form.academicYear,
              subjectId: form.subjectId || null,
              department: form.department,
              title: form.title,
              author: form.author,
              category: form.category,
              isbn: form.isbn || null,
              publisher: form.publisher || null,
              edition: form.edition || null,
              publicationYear: form.publicationYear ? Number(form.publicationYear) : null,
              language: form.language || "English",
              rackShelfNo: form.rackShelfNo || null,
              unitPrice: Number(form.unitPrice || 0),
            }
          : {
              ...form,
              courseId: form.courseId || null,
              subjectId: form.subjectId || null,
              publicationYear: form.publicationYear ? Number(form.publicationYear) : null,
              unitPrice: Number(form.unitPrice || 0),
              copiesCount: Number(form.copiesCount || 1),
            };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not save book.");
      toast.success(json.message || (mode === "edit" ? "Book updated!" : "Book added!"));
      onClose();
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  const startSeq = filters?.nextAccessionSeq ?? 1;
  const count = Math.max(1, Math.min(200, Number(form.copiesCount) || 1));
  const prefix = filters?.accessionPrefix || "ACC";
  const previewStart = `${prefix}-${String(startSeq).padStart(4, "0")}`;
  const previewEnd = `${prefix}-${String(startSeq + count - 1).padStart(4, "0")}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "edit" ? `Edit Book — ${bookToEdit?.title || ""}` : "Add Book & Auto-Generate Accession Numbers"}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Section 1: Academic Mapping */}
        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-blue-950 uppercase tracking-wide text-[11px]">
              1. Academic Mapping (College → Session → Course → Year → Subject)
            </h3>
            {loadingOpts && <span className="text-[10px] text-blue-700">Loading options…</span>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>College *</Label>
              <Select
                required
                disabled={mode === "edit"}
                value={form.collegeId}
                onChange={(e) => handleCollegeChange(e.target.value)}
                className="mt-1 bg-white"
              >
                <option value="">Select college…</option>
                {(filters?.colleges || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Academic Session *</Label>
              <Select
                required
                value={form.academicSessionId}
                onChange={(e) => setForm((f) => ({ ...f, academicSessionId: e.target.value }))}
                className="mt-1 bg-white"
              >
                <option value="">Select session…</option>
                {(filters?.sessions || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}{s.isCurrent ? " (Current)" : ""}{s.collegeId ? "" : " · Global"}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Course (Assigned to College)</Label>
              <Select
                value={form.courseId}
                onChange={(e) => handleCourseChange(e.target.value)}
                className="mt-1 bg-white"
              >
                <option value="">Common / All College Courses</option>
                {(filters?.courses || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </Select>
              {filters && filters.courses.length === 0 && form.collegeId && (
                <p className="mt-1 text-[10px] text-amber-800 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  No courses assigned to this college —{" "}
                  <Link href="/courses" className="underline font-bold">Assign Courses →</Link>
                </p>
              )}
            </div>
            <div>
              <Label>Course Year *</Label>
              <Select
                value={String(form.academicYear)}
                onChange={(e) => handleYearChange(Number(e.target.value))}
                className="mt-1 bg-white"
              >
                {(filters?.courseYears || [
                  { value: 1, label: "1st Year" },
                  { value: 2, label: "2nd Year" },
                  { value: 3, label: "3rd Year" },
                  { value: 4, label: "4th Year" },
                  { value: 0, label: "Common / All Years" },
                ]).map((y) => (
                  <option key={y.value} value={String(y.value)}>{y.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label>Subject (Optional)</Label>
                {form.courseId && form.academicYear >= 1 && (
                  <button
                    type="button"
                    onClick={() => setQuickSubOpen((v) => !v)}
                    className="text-[10px] font-bold text-blue-800 hover:underline cursor-pointer"
                  >
                    {quickSubOpen ? "Cancel" : "+ Quick Add Subject"}
                  </button>
                )}
              </div>
              <Select
                value={form.subjectId}
                onChange={(e) => setForm((f) => ({ ...f, subjectId: e.target.value }))}
                className="mt-1 bg-white"
              >
                <option value="">General / All Subjects</option>
                {(filters?.subjects || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name} ({formatCourseYearOption(s.academicYear)})</option>
                ))}
              </Select>
              {quickSubOpen && (
                <div className="mt-2 p-2 rounded border border-blue-200 bg-white space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <Input placeholder="Code (e.g. ANAT1)" value={quickSub.code} onChange={(e) => setQuickSub((q) => ({ ...q, code: e.target.value }))} className="h-7 text-[11px]" />
                    <Input placeholder="Subject name" value={quickSub.name} onChange={(e) => setQuickSub((q) => ({ ...q, name: e.target.value }))} className="h-7 text-[11px] col-span-2" />
                  </div>
                  <Button type="button" size="sm" disabled={savingSub} onClick={handleQuickAddSubject} className="h-7 text-[10px]">
                    {savingSub ? "Adding…" : "Save & Select Subject"}
                  </Button>
                </div>
              )}
            </div>
            <div>
              <Label>Department *</Label>
              <Input
                required
                value={form.department}
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                className="mt-1 bg-white"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Book Details */}
        <div className="rounded-lg border border-slate-200 p-3 space-y-3">
          <h3 className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">2. Book Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Label>Book Title *</Label>
              <Input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" />
            </div>
            <div><Label>Author *</Label><Input required value={form.author} onChange={(e) => setForm((f) => ({ ...f, author: e.target.value }))} className="mt-1" /></div>
            <div>
              <Label>Category</Label>
              <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} className="mt-1">
                {Object.entries(BOOK_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </div>
            <div><Label>ISBN</Label><Input value={form.isbn} onChange={(e) => setForm((f) => ({ ...f, isbn: e.target.value }))} className="mt-1" /></div>
            <div><Label>Publisher</Label><Input value={form.publisher} onChange={(e) => setForm((f) => ({ ...f, publisher: e.target.value }))} className="mt-1" /></div>
            <div><Label>Edition</Label><Input value={form.edition} onChange={(e) => setForm((f) => ({ ...f, edition: e.target.value }))} className="mt-1" /></div>
            <div><Label>Publication Year</Label><Input type="number" min={1900} max={2100} value={form.publicationYear} onChange={(e) => setForm((f) => ({ ...f, publicationYear: e.target.value }))} className="mt-1" placeholder="e.g. 2025" /></div>
            <div><Label>Language</Label><Input value={form.language} onChange={(e) => setForm((f) => ({ ...f, language: e.target.value }))} className="mt-1" /></div>
            <div><Label>Rack / Shelf No.</Label><Input value={form.rackShelfNo} onChange={(e) => setForm((f) => ({ ...f, rackShelfNo: e.target.value }))} className="mt-1" placeholder="e.g. R-04 / S-2" /></div>
            {mode === "edit" && (
              <div><Label>Unit Price (INR)</Label><Input type="number" min={0} value={form.unitPrice} onChange={(e) => setForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))} className="mt-1" /></div>
            )}
          </div>
        </div>

        {/* Section 3: Purchase & Copies (Add Mode) */}
        {mode === "add" && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-3">
            <h3 className="font-bold text-emerald-950 uppercase tracking-wide text-[11px]">3. Purchase &amp; Accession Copies</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><Label>No. of Copies *</Label><Input type="number" required min={1} max={200} value={form.copiesCount} onChange={(e) => setForm((f) => ({ ...f, copiesCount: Number(e.target.value) }))} className="mt-1 bg-white" /></div>
              <div><Label>Unit Price (INR)</Label><Input type="number" min={0} value={form.unitPrice} onChange={(e) => setForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))} className="mt-1 bg-white" /></div>
              <div><Label>Purchase Date</Label><Input type="date" value={form.purchaseDate} onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))} className="mt-1 bg-white" /></div>
              <div><Label>Bill / Invoice No.</Label><Input value={form.billInvoiceNo} onChange={(e) => setForm((f) => ({ ...f, billInvoiceNo: e.target.value }))} className="mt-1 bg-white" /></div>
              <div className="sm:col-span-2"><Label>Vendor / Supplier Name</Label><Input value={form.vendorName} onChange={(e) => setForm((f) => ({ ...f, vendorName: e.target.value }))} className="mt-1 bg-white" /></div>
            </div>
            <div className="rounded-md bg-white border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>Will auto-generate: <span className="font-mono">{count === 1 ? previewStart : `${previewStart} to ${previewEnd}`}</span></span>
              <span className="text-emerald-700">Est. Value: {formatINR(Number(form.unitPrice || 0) * count)}</span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : mode === "edit" ? "Update Book Details" : `Add Book & ${count} Copies`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AddCopiesModal({
  book,
  onClose,
  onSaved,
}: {
  book: LibraryBookRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [copiesToAdd, setCopiesToAdd] = React.useState(1);
  const [billInvoiceNo, setBillInvoiceNo] = React.useState("");
  const [vendorName, setVendorName] = React.useState("");
  const [purchaseDate, setPurchaseDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!book) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/library/books/${book.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ADD_COPIES", copiesToAdd, billInvoiceNo, vendorName, purchaseDate }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not add copies.");
      toast.success(json.message || "Copies added!");
      onClose();
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(book)} onClose={onClose} title={`Add Copies — ${book?.title || ""}`} size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <p className="text-slate-600">Current copies: <strong>{book?.copies.length ?? 0}</strong> ({book?.college.code}). New accession numbers continue sequentially.</p>
        <div><Label>Copies to Add *</Label><Input type="number" required min={1} max={100} value={copiesToAdd} onChange={(e) => setCopiesToAdd(Number(e.target.value))} className="mt-1" /></div>
        <div><Label>Purchase Date</Label><Input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="mt-1" /></div>
        <div><Label>Bill / Invoice No.</Label><Input value={billInvoiceNo} onChange={(e) => setBillInvoiceNo(e.target.value)} className="mt-1" /></div>
        <div><Label>Vendor Name</Label><Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} className="mt-1" /></div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}><Plus className="h-3.5 w-3.5" /> {saving ? "Adding…" : `Add ${copiesToAdd} Copies`}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ViewCopiesModal({
  book,
  onClose,
}: {
  book: LibraryBookRow | null;
  onClose: () => void;
}) {
  return (
    <Modal open={Boolean(book)} onClose={onClose} title={`Accession Copies — ${book?.title || ""}`} size="lg">
      {book && (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg bg-slate-50 border p-3">
            <div><span className="text-slate-500 block text-[10px]">College</span><strong>{book.college.name}</strong></div>
            <div><span className="text-slate-500 block text-[10px]">Course &amp; Year</span><strong>{book.courseDisplayName || "Common"} · {formatCourseYearOption(book.academicYear)}</strong></div>
            <div><span className="text-slate-500 block text-[10px]">Session</span><strong>{book.academicSession?.label || "—"}</strong></div>
            <div><span className="text-slate-500 block text-[10px]">Total Value</span><strong>{formatINR(Number(book.unitPrice || 0) * book.copies.length)}</strong></div>
          </div>
          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Accession No.</th>
                  <th className="px-3 py-2">Purchase Date</th>
                  <th className="px-3 py-2">Bill / Vendor</th>
                  <th className="px-3 py-2 text-right">Price</th>
                  <th className="px-3 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {book.copies.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-mono font-semibold text-blue-900">{c.accessionNo || c.barcode}</td>
                    <td className="px-3 py-2">{formatDate(c.purchaseDate)}</td>
                    <td className="px-3 py-2">{[c.billInvoiceNo, c.vendorName].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-3 py-2 text-right">{formatINR(Number(c.unitPrice ?? book.unitPrice ?? 0))}</td>
                    <td className="px-3 py-2 text-center">
                      <Badge variant={c.status === "AVAILABLE" ? "success" : c.status === "ISSUED" ? "warning" : "danger"}>{c.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function BulkImportModal({
  open,
  onClose,
  initialCollegeId,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  initialCollegeId: string;
  onImported: () => Promise<void>;
}) {
  const [filters, setFilters] = React.useState<LibraryFiltersPayload | null>(null);
  const [collegeId, setCollegeId] = React.useState("");
  const [sessionId, setSessionId] = React.useState("");
  const [courseId, setCourseId] = React.useState("");
  const [academicYear, setAcademicYear] = React.useState(0);
  const [file, setFile] = React.useState<File | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [result, setResult] = React.useState<{ message: string; errors: string[] } | null>(null);

  const loadFor = React.useCallback(async (cid: string, crs: string) => {
    try {
      const data = await fetchLibraryFilters({ collegeId: cid || undefined, courseId: crs || undefined });
      setFilters(data);
      setCollegeId((prev) => prev || data.activeCollegeId);
      const curr = data.sessions.find((s) => s.isCurrent) ?? data.sessions[0];
      setSessionId((prev) => prev || curr?.id || "");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load options.");
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    setResult(null);
    setFile(null);
    setCollegeId(initialCollegeId);
    setSessionId("");
    setCourseId("");
    setAcademicYear(0);
    void loadFor(initialCollegeId, "");
  }, [open, initialCollegeId, loadFor]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return void toast.error("Select an .xlsx file first.");
    if (!collegeId || !sessionId) return void toast.error("College and Academic Session are required.");
    setImporting(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("collegeId", collegeId);
      fd.append("academicSessionId", sessionId);
      if (courseId) fd.append("courseId", courseId);
      fd.append("academicYear", String(academicYear));
      const res = await fetch("/api/library/books/import", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Import failed.");
      setResult({ message: json.message || "Imported!", errors: Array.isArray(json.errors) ? json.errors : [] });
      toast.success(json.message || "Books imported!");
      await onImported();
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Bulk Import Books (.xlsx)" size="md">
      <form onSubmit={handleUpload} className="space-y-3 text-xs">
        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-2">
          <p className="text-blue-950 font-medium">Columns expected: Title *, Author *, Course Code, Year (0-5), Department, ISBN, Publisher, Edition, Unit Price (INR), Copies Count.</p>
          <a href="/api/exports/library?type=template" className="inline-flex items-center gap-1 rounded border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-900">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Download 10-Column Template
          </a>
        </div>
        <div>
          <Label>College *</Label>
          <Select required value={collegeId} onChange={(e) => { setCollegeId(e.target.value); setSessionId(""); setCourseId(""); void loadFor(e.target.value, ""); }} className="mt-1">
            {(filters?.colleges || []).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          </Select>
        </div>
        <div>
          <Label>Academic Session *</Label>
          <Select required value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="mt-1">
            <option value="">Select session…</option>
            {(filters?.sessions || []).map((s) => <option key={s.id} value={s.id}>{s.label}{s.isCurrent ? " (Current)" : ""}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Default Course (if blank in Excel)</Label>
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="mt-1">
              <option value="">Common / All Courses</option>
              {(filters?.courses || []).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          </div>
          <div>
            <Label>Default Year</Label>
            <Select value={String(academicYear)} onChange={(e) => setAcademicYear(Number(e.target.value))} className="mt-1">
              {(filters?.courseYears || [{ value: 0, label: "Common / All Years" }, { value: 1, label: "1st Year" }, { value: 2, label: "2nd Year" }, { value: 3, label: "3rd Year" }, { value: 4, label: "4th Year" }]).map((y) => (
                <option key={y.value} value={String(y.value)}>{y.label}</option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label>Excel Workbook (.xlsx) *</Label>
          <input type="file" accept=".xlsx" required onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-blue-900 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
        </div>
        {result && (
          <div className={`rounded-lg border p-3 space-y-1 ${result.errors.length > 0 ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"}`}>
            <p className="font-bold flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> {result.message}</p>
            {result.errors.length > 0 && (
              <ul className="list-disc pl-5 text-[11px] text-amber-900 max-h-28 overflow-y-auto">
                {result.errors.map((err, i) => <li key={i}>{err}</li>)}
              </ul>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          <Button type="submit" disabled={importing}><Upload className="h-3.5 w-3.5" /> {importing ? "Importing…" : "Start Import"}</Button>
        </div>
      </form>
    </Modal>
  );
}
