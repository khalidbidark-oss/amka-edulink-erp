"use client";

import * as React from "react";
import { Plus, Download, TrendingUp, TrendingDown, Landmark, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, PaginationBar, StatCard, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import type { AccountBookType, LedgerDirection } from "@prisma/client";

interface BookItem {
  id: string;
  name: string;
  bookType: AccountBookType;
  bankName: string | null;
  accountNoMask: string | null;
  openingBalance: number;
  currentBalance: number;
  college: { code: string };
}

interface TxnItem {
  id: string;
  direction: LedgerDirection;
  amount: string;
  referenceType: string | null;
  description: string;
  txnDate: string;
  college: { code: string };
  accountBook: { id: string; name: string; bookType: string };
  category: { id: string; name: string } | null;
}

export function AccountsClient({
  canWrite,
  canExport,
}: {
  canWrite: boolean;
  canExport: boolean;
}) {
  const [books, setBooks] = React.useState<BookItem[]>([]);
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([]);
  const [txns, setTxns] = React.useState<TxnItem[]>([]);
  const [summary, setSummary] = React.useState({ income: 0, expense: 0, payout: 0, netSurplus: 0 });
  const [dirFilter, setDirFilter] = React.useState("");
  const [bookFilter, setBookFilter] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [txnModal, setTxnModal] = React.useState(false);
  const [bookModal, setBookModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [txnForm, setTxnForm] = React.useState({
    accountBookId: "",
    categoryId: "",
    direction: "EXPENSE" as LedgerDirection,
    amount: "",
    description: "",
    txnDate: new Date().toISOString().slice(0, 10),
  });
  const [bookForm, setBookForm] = React.useState({
    name: "", bookType: "BANK" as AccountBookType, bankName: "", accountNoMask: "", openingBalance: "0",
  });

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "15",
        ...(dirFilter ? { direction: dirFilter } : {}),
        ...(bookFilter ? { bookId: bookFilter } : {}),
      });
      const [bRes, cRes, tRes] = await Promise.all([
        fetch("/api/accounts/books"),
        fetch("/api/accounts/categories"),
        fetch(`/api/accounts/transactions?${qs}`),
      ]);
      const bJson = await bRes.json();
      if (!bRes.ok) throw new Error(bJson.error || "Failed to load books");
      setBooks(bJson.data ?? []);
      const cJson = await cRes.json();
      if (cRes.ok) setCategories(cJson.data ?? []);
      const tJson = await tRes.json();
      if (!tRes.ok) throw new Error(tJson.error || "Failed to load day book");
      setTxns(tJson.data ?? []);
      setSummary(tJson.summary ?? { income: 0, expense: 0, payout: 0, netSurplus: 0 });
      setTotal(tJson.pagination.total);
      setTotalPages(tJson.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [page, dirFilter, bookFilter]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveTxn(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounts/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...txnForm,
          categoryId: txnForm.categoryId || null,
          amount: Number(txnForm.amount),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save entry"); return; }
      toast.success("Ledger entry recorded");
      setTxnModal(false);
      loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function saveBook(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounts/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bookForm, openingBalance: Number(bookForm.openingBalance) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to create book"); return; }
      toast.success("Account book created");
      setBookModal(false);
      loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Accounts, Cash/Bank &amp; Day Book
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            College-isolated income, expenses, agent payouts, cash/bank books, and financial summary.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && (
            <a href="/api/exports/accounts">
              <Button variant="outline"><Download className="h-4 w-4" /> Export Excel</Button>
            </a>
          )}
          {canWrite && (
            <>
              <Button variant="outline" onClick={() => setBookModal(true)}>
                <Plus className="h-4 w-4" /> Cash/Bank Book
              </Button>
              <Button onClick={() => { setTxnForm({ ...txnForm, accountBookId: books[0]?.id ?? "", amount: "", description: "" }); setTxnModal(true); }}>
                <Plus className="h-4 w-4" /> Record Entry
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Total Income" value={formatINR(summary.income)} hint="Fees & other receipts" icon={<TrendingUp className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Total Expenses" value={formatINR(summary.expense)} hint="Operating expenses" icon={<TrendingDown className="h-5 w-5" />} accent="amber" />
        <StatCard label="Agent Payouts" value={formatINR(summary.payout)} hint="Auto-posted from commissions" icon={<Landmark className="h-5 w-5" />} accent="indigo" />
        <StatCard label="Net Surplus" value={formatINR(summary.netSurplus)} hint="Income − Expense − Payouts" icon={<Wallet className="h-5 w-5" />} accent="blue" />
      </div>

      {/* Books Grid */}
      {books.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {books.map((b) => (
            <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{b.name}</p>
                  <p className="text-xs text-slate-500">{b.college.code} · {b.bankName ?? b.bookType}</p>
                </div>
                <Badge variant={b.bookType === "BANK" ? "info" : "default"}>{b.bookType}</Badge>
              </div>
              <p className="mt-3 text-xl font-bold text-slate-900 tabular-nums">
                {formatINR(b.currentBalance)}
              </p>
              <p className="text-[11px] text-slate-400">Opening: {formatINR(b.openingBalance)}</p>
            </div>
          ))}
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={loadAll} />}

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 border-b border-slate-100 p-4">
          <Select value={bookFilter} onChange={(e) => { setBookFilter(e.target.value); setPage(1); }} className="sm:w-56">
            <option value="">All Cash / Bank Books</option>
            {books.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
          <Select value={dirFilter} onChange={(e) => { setDirFilter(e.target.value); setPage(1); }} className="sm:w-40">
            <option value="">All Entries</option>
            <option value="INCOME">Income</option>
            <option value="EXPENSE">Expense</option>
            <option value="PAYOUT">Agent Payout</option>
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : txns.length === 0 ? (
          <EmptyState title="No ledger transactions" description="Fee payments, payouts, and manual entries appear here automatically." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Particulars</th>
                  <th className="px-5 py-3 font-medium">Book</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {txns.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(t.txnDate)}</td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-medium text-slate-900">{t.description}</p>
                      <p className="text-slate-400">{t.category?.name ?? t.referenceType ?? "—"} · {t.college.code}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{t.accountBook.name}</td>
                    <td className="px-5 py-3">
                      <Badge variant={t.direction === "INCOME" ? "success" : t.direction === "PAYOUT" ? "info" : "warning"}>
                        {t.direction}
                      </Badge>
                    </td>
                    <td className={`px-5 py-3 text-right font-semibold tabular-nums ${t.direction === "INCOME" ? "text-emerald-700" : "text-slate-900"}`}>
                      {t.direction === "INCOME" ? "+" : "−"}
                      {formatINR(t.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Card>

      {/* Record Transaction Modal */}
      <Modal open={txnModal} onClose={() => setTxnModal(false)} title="Record Day Book Entry">
        <form onSubmit={saveTxn} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Type *</Label>
              <Select value={txnForm.direction} onChange={(e) => setTxnForm({ ...txnForm, direction: e.target.value as LedgerDirection })}>
                <option value="INCOME">Income</option>
                <option value="EXPENSE">Expense</option>
                <option value="PAYOUT">Agent Payout</option>
              </Select>
            </div>
            <div><Label>Date *</Label><Input type="date" value={txnForm.txnDate} onChange={(e) => setTxnForm({ ...txnForm, txnDate: e.target.value })} required /></div>
          </div>
          <div>
            <Label>Cash / Bank Book *</Label>
            <Select value={txnForm.accountBookId} onChange={(e) => setTxnForm({ ...txnForm, accountBookId: e.target.value })} required>
              <option value="">Select book...</option>
              {books.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.bookType})</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Amount (INR) *</Label><Input type="number" step="0.01" min={1} value={txnForm.amount} onChange={(e) => setTxnForm({ ...txnForm, amount: e.target.value })} required /></div>
            <div>
              <Label>Category</Label>
              <Select value={txnForm.categoryId} onChange={(e) => setTxnForm({ ...txnForm, categoryId: e.target.value })}>
                <option value="">Optional...</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
          </div>
          <div><Label>Description *</Label><Input value={txnForm.description} onChange={(e) => setTxnForm({ ...txnForm, description: e.target.value })} required /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTxnModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Post Entry"}</Button>
          </div>
        </form>
      </Modal>

      {/* Add Book Modal */}
      <Modal open={bookModal} onClose={() => setBookModal(false)} title="Create Cash or Bank Book">
        <form onSubmit={saveBook} className="space-y-4">
          <div><Label>Book Name *</Label><Input value={bookForm.name} onChange={(e) => setBookForm({ ...bookForm, name: e.target.value })} placeholder="HDFC Current A/c" required /></div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Type</Label>
              <Select value={bookForm.bookType} onChange={(e) => setBookForm({ ...bookForm, bookType: e.target.value as AccountBookType })}>
                <option value="CASH">Cash Book</option>
                <option value="BANK">Bank Book</option>
              </Select>
            </div>
            <div><Label>Opening Balance (INR)</Label><Input type="number" min={0} value={bookForm.openingBalance} onChange={(e) => setBookForm({ ...bookForm, openingBalance: e.target.value })} /></div>
            <div><Label>Bank Name</Label><Input value={bookForm.bankName} onChange={(e) => setBookForm({ ...bookForm, bankName: e.target.value })} /></div>
            <div><Label>Account No (Masked)</Label><Input value={bookForm.accountNoMask} onChange={(e) => setBookForm({ ...bookForm, accountNoMask: e.target.value })} placeholder="XXXXXX1234" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setBookModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Creating..." : "Create Book"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
