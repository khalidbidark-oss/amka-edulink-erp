"use client";

import * as React from "react";
import { Plus, Download, Search, BookOpen, CornerDownLeft, Barcode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";

interface BookRow {
  id: string;
  department: string;
  isbn: string | null;
  title: string;
  author: string;
  publisher: string | null;
  edition: string | null;
  college: { code: string };
  copies: Array<{
    id: string;
    barcode: string;
    status: string;
    issues: Array<{ student: { fullName: string; enrollmentNo: string } | null; staff: { fullName: string } | null }>;
  }>;
}

export function LibraryClient({
  canManage,
  canExport,
}: {
  canManage: boolean;
  canExport: boolean;
}) {
  const [books, setBooks] = React.useState<BookRow[]>([]);
  const [summary, setSummary] = React.useState({ totalTitles: 0, totalCopies: 0, availableCopies: 0, issuedCopies: 0 });
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string }>>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [bookModal, setBookModal] = React.useState(false);
  const [issueModal, setIssueModal] = React.useState(false);
  const [returnModal, setReturnModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [bookForm, setBookForm] = React.useState({ department: "Computer Applications", title: "", author: "", isbn: "", publisher: "", edition: "", copiesCount: "2", barcodePrefix: "" });
  const [issueForm, setIssueForm] = React.useState({ barcode: "", borrowerType: "STUDENT", borrowerId: "", dueDate: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().slice(0, 10) });
  const [returnBarcode, setReturnBarcode] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams(search ? { search } : {});
      const res = await fetch(`/api/library/books?${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load library catalog");
      setBooks(json.data ?? []);
      setSummary(json.summary ?? { totalTitles: 0, totalCopies: 0, availableCopies: 0, issuedCopies: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally { setLoading(false); }
  }, [search]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (!canManage) return;
    fetch("/api/students?limit=100").then((r) => r.json()).then((j) => setStudents(j.data ?? [])).catch(() => undefined);
  }, [canManage]);

  async function addBook(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/library/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bookForm, copiesCount: Number(bookForm.copiesCount) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not add book"); return; }
      toast.success("Book & barcode copies added");
      setBookModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function issueBook(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/library/issue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(issueForm) });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Issue failed"); return; }
      toast.success(`Issued "${json.bookTitle}"`);
      setIssueModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function returnBook(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/library/return", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ barcode: returnBarcode, finePaid: true }) });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Return failed"); return; }
      toast.success(`Returned "${json.bookTitle}"${json.fineAmount > 0 ? ` · Overdue fine: ₹${json.fineAmount}` : ""}`);
      setReturnModal(false);
      setReturnBarcode("");
      load();
    } finally { setSubmitting(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Department-Wise Library</h1>
          <p className="mt-1 text-sm text-slate-500">
            Books catalog, barcode issue/return, automatic overdue fines (₹5/day), and stock reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && <a href="/api/exports/library"><Button variant="outline"><Download className="h-4 w-4" /> Stock Excel</Button></a>}
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setReturnModal(true)}><CornerDownLeft className="h-4 w-4" /> Return</Button>
              <Button variant="outline" onClick={() => { setIssueForm({ ...issueForm, borrowerId: students[0]?.id ?? "" }); setIssueModal(true); }}><Barcode className="h-4 w-4" /> Issue</Button>
              <Button onClick={() => setBookModal(true)}><Plus className="h-4 w-4" /> Add Book</Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Titles" value={summary.totalTitles} icon={<BookOpen className="h-5 w-5" />} accent="blue" />
        <StatCard label="Total Copies" value={summary.totalCopies} icon={<Barcode className="h-5 w-5" />} accent="indigo" />
        <StatCard label="Available" value={summary.availableCopies} icon={<BookOpen className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Currently Issued" value={summary.issuedCopies} icon={<CornerDownLeft className="h-5 w-5" />} accent="amber" />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input placeholder="Search title, author, ISBN..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : books.length === 0 ? (
          <EmptyState title="No books found" description="Add books with department tags and auto-generated barcodes." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Book</th>
                  <th className="px-5 py-3 font-medium">Department</th>
                  <th className="px-5 py-3 font-medium">Barcodes &amp; Status</th>
                  <th className="px-5 py-3 font-medium text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {books.map((b) => {
                  const avail = b.copies.filter((c) => c.status === "AVAILABLE").length;
                  return (
                    <tr key={b.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{b.title}</p>
                        <p className="text-xs text-slate-500">{b.author} {b.isbn ? `· ISBN ${b.isbn}` : ""}</p>
                      </td>
                      <td className="px-5 py-3.5"><Badge variant="info">{b.department}</Badge></td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {b.copies.map((c) => (
                            <span key={c.id} className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${c.status === "AVAILABLE" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
                              {c.barcode} ({c.status})
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-xs font-semibold text-slate-700">
                        {avail} / {b.copies.length}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={bookModal} onClose={() => setBookModal(false)} title="Add Book & Generate Barcodes">
        <form onSubmit={addBook} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><Label>Book Title *</Label><Input value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} required /></div>
            <div><Label>Author *</Label><Input value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} required /></div>
            <div><Label>Department *</Label><Input value={bookForm.department} onChange={(e) => setBookForm({ ...bookForm, department: e.target.value })} required /></div>
            <div><Label>ISBN</Label><Input value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} /></div>
            <div><Label>Copies *</Label><Input type="number" min={1} max={50} value={bookForm.copiesCount} onChange={(e) => setBookForm({ ...bookForm, copiesCount: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setBookModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Add Book</Button></div>
        </form>
      </Modal>

      <Modal open={issueModal} onClose={() => setIssueModal(false)} title="Issue Book by Barcode">
        <form onSubmit={issueBook} className="space-y-4">
          <div><Label>Barcode *</Label><Input value={issueForm.barcode} onChange={(e) => setIssueForm({ ...issueForm, barcode: e.target.value.toUpperCase() })} placeholder="AITM-DSA-01" required /></div>
          <div>
            <Label>Student *</Label>
            <Select value={issueForm.borrowerId} onChange={(e) => setIssueForm({ ...issueForm, borrowerId: e.target.value })} required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo})</option>)}
            </Select>
          </div>
          <div><Label>Due Date *</Label><Input type="date" value={issueForm.dueDate} onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })} required /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setIssueModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Issue Copy</Button></div>
        </form>
      </Modal>

      <Modal open={returnModal} onClose={() => setReturnModal(false)} title="Return Book by Barcode">
        <form onSubmit={returnBook} className="space-y-4">
          <div><Label>Barcode *</Label><Input value={returnBarcode} onChange={(e) => setReturnBarcode(e.target.value.toUpperCase())} placeholder="AITM-DSA-01" required /></div>
          <p className="text-xs text-slate-500">Overdue returns automatically calculate a fine at ₹5 per late day.</p>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setReturnModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Process Return</Button></div>
        </form>
      </Modal>
    </div>
  );
}
