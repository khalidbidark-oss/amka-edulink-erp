"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Landmark,
  Plus,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, PaginationBar, StatCard, TableSkeleton } from "@/components/states/states";
import { getIstDateKey } from "@/lib/ist-date";
import { formatDate, formatINR } from "@/lib/utils";
import type { AccountBookType, LedgerDirection } from "@prisma/client";

type AccTab = "books" | "vouchers" | "brs" | "coa" | "statements";

interface BookItem {
  id: string;
  name: string;
  bookType: AccountBookType;
  bankName: string | null;
  ifscCode: string | null;
  branch: string | null;
  accountNoMask: string | null;
  isTrustHq: boolean;
  openingBalance: number;
  currentBalance: number;
  college: { id: string; code: string; name: string };
  scopeLabel: string;
}

interface TxnItem {
  id: string;
  voucherNo: string | null;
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
  isSuperAdmin,
  canWrite,
  canExport,
  colleges,
  wallets,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
  canExport: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  wallets: Array<{ id: string; name: string; label: string }>;
}) {
  const [tab, setTab] = React.useState<AccTab>("books");
  const [collegeFilter, setCollegeFilter] = React.useState("ALL");
  const [books, setBooks] = React.useState<BookItem[]>([]);
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([]);
  const [txns, setTxns] = React.useState<TxnItem[]>([]);
  const [pendingClosings, setPendingClosings] = React.useState<
    Array<{ id: string; closingDate: string; totalSpentCash: number; totalSpentUpi: number; difference: number; wallet?: { name: string } }>
  >([]);
  const [summary, setSummary] = React.useState({ income: 0, expense: 0, payout: 0, netSurplus: 0 });
  const [dirFilter, setDirFilter] = React.useState("");
  const [bookFilter, setBookFilter] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // BRS
  const [brsBookId, setBrsBookId] = React.useState("");
  const [brsRows, setBrsRows] = React.useState<Array<{ id: string; txnDate: string; voucherNo: string | null; description: string; direction: string; amount: number; isReconciled: boolean; bankClearedDate: string | null }>>([]);
  const [brsSummary, setBrsSummary] = React.useState({ bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 });

  // CoA & Statements
  const [coaRows, setCoaRows] = React.useState<Array<{ id: string; code: string; name: string; group: string; debit: number; credit: number; balance: number }>>([]);
  const [tbTotals, setTbTotals] = React.useState({ debit: 0, credit: 0, balanced: true });
  const [ie, setIe] = React.useState({ totalIncome: 0, totalExpense: 0, totalPayout: 0, netSurplus: 0 });
  const [bs, setBs] = React.useState({ openingCashBank: 0, closingCashBank: 0, trustFund: 0, currentSurplus: 0 });
  const [selectedCoaCode, setSelectedCoaCode] = React.useState<string | null>(null);
  const [ledgerStatement, setLedgerStatement] = React.useState<Array<{ date: string; voucherNo: string; narration: string; debit: number; credit: number; runningBalance: number }>>([]);

  // Modals
  const [txnModal, setTxnModal] = React.useState(false);
  const [bookModal, setBookModal] = React.useState(false);
  const [contraModal, setContraModal] = React.useState(false);
  const [floatModal, setFloatModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [txnForm, setTxnForm] = React.useState({
    accountBookId: "", categoryId: "", direction: "EXPENSE" as LedgerDirection, amount: "", description: "", txnDate: getIstDateKey(),
  });
  const [bookForm, setBookForm] = React.useState({
    collegeId: colleges[0]?.id ?? "", name: "", bookType: "BANK" as AccountBookType, bankName: "", ifscCode: "", branch: "", accountHolderName: "", accountNoMask: "", isTrustHq: false, openingBalance: "0",
  });
  const [contraForm, setContraForm] = React.useState({
    fromBookId: "", toBookId: "", amount: "", txnDate: getIstDateKey(), remarks: "",
  });
  const [floatForm, setFloatForm] = React.useState({
    walletId: wallets[0]?.id ?? "", sourceBookId: "", amount: "", txnDate: getIstDateKey(), remarks: "",
  });

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const colQs = collegeFilter && collegeFilter !== "ALL" ? `&collegeId=${collegeFilter}` : "";
      const qs = new URLSearchParams({
        page: String(page), limit: "15",
        ...(dirFilter ? { direction: dirFilter } : {}),
        ...(bookFilter ? { bookId: bookFilter } : {}),
        ...(collegeFilter && collegeFilter !== "ALL" ? { collegeId: collegeFilter } : {}),
      });
      const [bRes, cRes, tRes, dbRes] = await Promise.all([
        fetch(`/api/accounts/books?${collegeFilter !== "ALL" ? `collegeId=${collegeFilter}` : ""}`, { cache: "no-store" }),
        fetch("/api/accounts/categories", { cache: "no-store" }),
        fetch(`/api/accounts/transactions?${qs}`, { cache: "no-store" }),
        fetch(`/api/day-book?date=${getIstDateKey()}${colQs}`, { cache: "no-store" }),
      ]);
      const bJson = await bRes.json();
      if (!bRes.ok) throw new Error(bJson.error || "Failed to load books");
      setBooks(bJson.data ?? []);
      if (!brsBookId && bJson.data?.length) {
        const firstBank = bJson.data.find((x: BookItem) => x.bookType === "BANK") ?? bJson.data[0];
        setBrsBookId(firstBank.id);
      }
      const cJson = await cRes.json();
      if (cRes.ok) setCategories(cJson.data ?? []);
      const tJson = await tRes.json();
      if (!tRes.ok) throw new Error(tJson.error || "Failed to load ledger");
      setTxns(tJson.data ?? []);
      setSummary(tJson.summary ?? { income: 0, expense: 0, payout: 0, netSurplus: 0 });
      setTotal(tJson.pagination.total);
      setTotalPages(tJson.pagination.totalPages);
      if (dbRes.ok) {
        const dbJson = await dbRes.json();
        setPendingClosings(dbJson.pendingClosings ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [page, dirFilter, bookFilter, collegeFilter, brsBookId]);

  const loadBrs = React.useCallback(async () => {
    if (!brsBookId) return;
    const res = await fetch(`/api/accounts/reconcile?bookId=${brsBookId}`, { cache: "no-store" });
    const j = await res.json();
    if (res.ok) {
      setBrsRows(j.data ?? []);
      setBrsSummary(j.summary ?? { bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 });
    }
  }, [brsBookId]);

  const loadStatements = React.useCallback(async (coaCode?: string | null) => {
    const qs = new URLSearchParams({
      ...(collegeFilter !== "ALL" ? { collegeId: collegeFilter } : {}),
      ...(coaCode ? { accountCode: coaCode } : {}),
    });
    const res = await fetch(`/api/accounts/statements?${qs}`, { cache: "no-store" });
    const j = await res.json();
    if (res.ok) {
      setCoaRows(j.chartOfAccounts ?? []);
      setTbTotals(j.trialBalanceTotals ?? { debit: 0, credit: 0, balanced: true });
      setIe(j.incomeExpenditure ?? { totalIncome: 0, totalExpense: 0, totalPayout: 0, netSurplus: 0 });
      setBs(j.balanceSheet ?? { openingCashBank: 0, closingCashBank: 0, trustFund: 0, currentSurplus: 0 });
      if (coaCode) setLedgerStatement(j.ledgerStatement ?? []);
    }
  }, [collegeFilter]);

  React.useEffect(() => { loadAll(); }, [loadAll]);
  React.useEffect(() => { if (tab === "brs") loadBrs(); }, [tab, loadBrs]);
  React.useEffect(() => { if (tab === "coa" || tab === "statements") loadStatements(selectedCoaCode); }, [tab, selectedCoaCode, loadStatements]);

  const mainCashBal = books.filter((b) => b.bookType === "CASH").reduce((s, b) => s + b.currentBalance, 0);
  const totalBankBal = books.filter((b) => b.bookType === "BANK").reduce((s, b) => s + b.currentBalance, 0);

  async function saveTxn(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounts/transactions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...txnForm, categoryId: txnForm.categoryId || null, amount: Number(txnForm.amount) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save entry"); return; }
      toast.success("Voucher posted!");
      setTxnModal(false);
      loadAll();
    } finally { setSubmitting(false); }
  }

  async function saveBook(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounts/books", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bookForm, openingBalance: Number(bookForm.openingBalance) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to create book"); return; }
      toast.success("Account book created!");
      setBookModal(false);
      loadAll();
    } finally { setSubmitting(false); }
  }

  async function saveContra(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/accounts/contra", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...contraForm, amount: Number(contraForm.amount) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Contra failed"); return; }
      toast.success(json.message || "Contra transfer recorded!");
      setContraModal(false);
      loadAll();
    } finally { setSubmitting(false); }
  }

  async function saveFloat(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/day-book/issue-float", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...floatForm, amount: Number(floatForm.amount) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not issue float"); return; }
      toast.success(json.message || "Petty cash float issued!");
      setFloatModal(false);
      loadAll();
    } finally { setSubmitting(false); }
  }

  async function toggleBrs(txnId: string, nextVal: boolean) {
    const res = await fetch("/api/accounts/reconcile", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txnId, isReconciled: nextVal, bankClearedDate: nextVal ? getIstDateKey() : null }),
    });
    if (res.ok) { toast.success(nextVal ? "Marked cleared" : "Unmarked"); loadBrs(); }
    else toast.error("Update failed");
  }

  async function verifyClosing(closingId: string, action: "VERIFY" | "RETURN") {
    const res = await fetch("/api/day-book/verify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closingId, action, remarks: action === "VERIFY" ? "Verified in Accounts" : "Returned for clarification" }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Updated"); loadAll(); }
    else toast.error(j.error || "Failed");
  }

  async function deleteVoucher(id: string) {
    const reason = window.prompt("Reason for deleting this posted voucher (Audit Log):");
    if (!reason?.trim()) return;
    const res = await fetch(`/api/accounts/transactions/${id}`, {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Deleted"); loadAll(); }
    else toast.error(j.error || "Delete failed");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Accounts, Cash &amp; Bank
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Multi-bank books, Contra transfers, Petty Cash float, BRS, Double-Entry Ledgers &amp; CA-ready statements.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSuperAdmin && (
            <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="w-52 h-9">
              <option value="ALL">All Affiliated Colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          )}
          {canExport && (
            <a href="/api/exports/accounts">
              <Button variant="outline" size="sm"><Download className="h-4 w-4" /> Export Excel</Button>
            </a>
          )}
          {canWrite && (
            <Button size="sm" onClick={() => { setTxnForm({ ...txnForm, accountBookId: books[0]?.id ?? "", amount: "", description: "" }); setTxnModal(true); }}>
              <Plus className="h-4 w-4" /> Record Voucher
            </Button>
          )}
        </div>
      </div>

      {/* 6 Live Top KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatCard label="Main Cash Balance" value={formatINR(mainCashBal)} hint="Cash books total" icon={<Wallet className="h-4 w-4" />} accent="emerald" />
        <StatCard label="Total Bank Balance" value={formatINR(totalBankBal)} hint="Bank accounts total" icon={<Landmark className="h-4 w-4" />} accent="blue" />
        <StatCard label="Total Income" value={formatINR(summary.income)} hint="Fees & receipts" icon={<TrendingUp className="h-4 w-4" />} accent="emerald" />
        <StatCard label="Expenses & Payouts" value={formatINR(summary.expense + summary.payout)} hint="Operating + agents" icon={<TrendingDown className="h-4 w-4" />} accent="amber" />
        <StatCard label="Net Surplus" value={formatINR(summary.netSurplus)} hint="Income − Outflows" icon={<BookOpen className="h-4 w-4" />} accent="indigo" />
        <button type="button" onClick={() => setTab("vouchers")} className="text-left">
          <StatCard label="Pending Day Book" value={pendingClosings.length} hint="Click to verify" icon={<CheckCircle2 className="h-4 w-4" />} accent={pendingClosings.length > 0 ? "amber" : "slate"} />
        </button>
      </div>

      {/* 5 Structured Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
        {(
          [
            ["books", "1. Cash & Bank Books", Landmark],
            ["vouchers", `2. Vouchers & Day Book (${pendingClosings.length})`, CheckCircle2],
            ["brs", "3. Bank Reconciliation (BRS)", ArrowLeftRight],
            ["coa", "4. Chart of Accounts & Ledgers", BookOpen],
            ["statements", "5. Financial Statements (CA)", FileSpreadsheet],
          ] as Array<[AccTab, string, React.ComponentType<{ className?: string }>]>
        ).map(([k, lbl, Icon]) => (
          <Button key={k} size="sm" variant={tab === k ? "default" : "ghost"} onClick={() => setTab(k)}>
            <Icon className="h-3.5 w-3.5" /> {lbl}
          </Button>
        ))}
      </div>

      {error && <ErrorAlert message={error} onRetry={loadAll} />}

      {/* TAB 1: Cash & Bank Books */}
      {tab === "books" && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setBookModal(true)}><Plus className="h-3.5 w-3.5" /> Add Cash / Bank Book</Button>
              <Button variant="outline" size="sm" onClick={() => { setContraForm({ ...contraForm, fromBookId: books[0]?.id ?? "", toBookId: books[1]?.id ?? books[0]?.id ?? "" }); setContraModal(true); }}>
                <ArrowLeftRight className="h-3.5 w-3.5" /> Contra Entry (Cash↔Bank)
              </Button>
              {wallets.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => { setFloatForm({ ...floatForm, sourceBookId: books[0]?.id ?? "" }); setFloatModal(true); }}>
                  <Wallet className="h-3.5 w-3.5" /> Issue Petty Cash Float
                </Button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {books.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{b.name}</p>
                    <p className="text-xs text-slate-600 truncate mt-0.5">{b.scopeLabel}</p>
                  </div>
                  <Badge variant={b.bookType === "BANK" ? "info" : "success"}>{b.bookType}</Badge>
                </div>
                {b.bookType === "BANK" && (b.bankName || b.accountNoMask || b.ifscCode) && (
                  <p className="text-[11px] text-slate-500">
                    {b.bankName ?? ""} {b.accountNoMask ? `· A/c ${b.accountNoMask}` : ""} {b.ifscCode ? `· IFSC ${b.ifscCode}` : ""}
                  </p>
                )}
                <p className="text-2xl font-bold text-slate-900 tabular-nums pt-1">
                  {formatINR(b.currentBalance)}
                </p>
                <p className="text-[11px] text-slate-400">Opening Balance: {formatINR(b.openingBalance)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: Vouchers & Day Book Verifications */}
      {tab === "vouchers" && (
        <div className="space-y-4">
          {pendingClosings.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Pending Day Book Closings ({pendingClosings.length})</CardTitle>
                  <CardDescription>Verify &amp; post Admission Handler petty cash closings into Main Accounts.</CardDescription>
                </div>
                <Link href="/day-book" className="text-xs font-semibold text-blue-700 hover:underline">Open Full Day Book →</Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {pendingClosings.map((pc) => (
                  <div key={pc.id} className="rounded-xl border border-amber-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{pc.wallet?.name ?? "Petty Cash"} · {pc.closingDate}</p>
                      <p className="text-slate-600">Cash Spent: {formatINR(pc.totalSpentCash)} · UPI: {formatINR(pc.totalSpentUpi)} · Diff: {formatINR(pc.difference)}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => verifyClosing(pc.id, "VERIFY")}><CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Post</Button>
                      <Button size="sm" variant="outline" onClick={() => verifyClosing(pc.id, "RETURN")}><RotateCcw className="h-3.5 w-3.5" /> Return</Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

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
                <option value="PAYOUT">Payout</option>
              </Select>
            </div>
            {loading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : txns.length === 0 ? (
              <EmptyState title="No vouchers recorded" description="Fee receipts, verified Day Book expenses, payouts & manual entries appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Date / Voucher</th>
                      <th className="px-4 py-3">Particulars</th>
                      <th className="px-4 py-3">Book</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      {isSuperAdmin && <th className="px-4 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {txns.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-slate-600">{formatDate(t.txnDate)}</p>
                          {t.voucherNo && <p className="font-mono text-[10px] text-blue-700">{t.voucherNo}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{t.description}</p>
                          <p className="text-slate-400">{t.category?.name ?? t.referenceType ?? "—"} · {t.college.code}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{t.accountBook.name}</td>
                        <td className="px-4 py-3"><Badge variant={t.direction === "INCOME" ? "success" : t.direction === "PAYOUT" ? "info" : "warning"}>{t.direction}</Badge></td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums ${t.direction === "INCOME" ? "text-emerald-700" : "text-slate-900"}`}>
                          {t.direction === "INCOME" ? "+" : "−"}{formatINR(t.amount)}
                        </td>
                        {isSuperAdmin && (
                          <td className="px-4 py-3 text-right">
                            <Button size="icon" variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => deleteVoucher(t.id)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
          </Card>
        </div>
      )}

      {/* TAB 3: Bank Reconciliation (BRS) */}
      {tab === "brs" && (
        <Card>
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-[260px]">
              <Label>Select Bank / Cash Account for Reconciliation</Label>
              <Select value={brsBookId} onChange={(e) => setBrsBookId(e.target.value)}>
                {books.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.scopeLabel})</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 px-3 py-2 border"><span className="text-slate-500">Book Bal:</span> <strong className="block">{formatINR(brsSummary.bookBalance)}</strong></div>
              <div className="rounded-lg bg-amber-50 px-3 py-2 border border-amber-200"><span className="text-amber-700">Uncleared Dep:</span> <strong className="block">{formatINR(brsSummary.unclearedDeposits)}</strong></div>
              <div className="rounded-lg bg-blue-50 px-3 py-2 border border-blue-200"><span className="text-blue-700">Uncleared Pay:</span> <strong className="block">{formatINR(brsSummary.unclearedPayments)}</strong></div>
              <div className="rounded-lg bg-emerald-50 px-3 py-2 border border-emerald-200"><span className="text-emerald-700">Reconciled:</span> <strong className="block">{formatINR(brsSummary.reconciledBalance)}</strong></div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Cleared</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Particulars</th>
                  <th className="px-4 py-3">Bank Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {brsRows.map((r) => (
                  <tr key={r.id} className={r.isReconciled ? "bg-emerald-50/30" : ""}>
                    <td className="px-4 py-3">
                      <input type="checkbox" checked={r.isReconciled} disabled={!canWrite} onChange={(e) => toggleBrs(r.id, e.target.checked)} className="h-4 w-4 rounded cursor-pointer" />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.txnDate}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.description}</td>
                    <td className="px-4 py-3 text-slate-500">{r.bankClearedDate ?? "Pending"}</td>
                    <td className={`px-4 py-3 text-right font-semibold tabular-nums ${r.direction === "INCOME" ? "text-emerald-700" : "text-slate-900"}`}>
                      {r.direction === "INCOME" ? "+" : "−"}{formatINR(r.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 4: Chart of Accounts & Ledgers */}
      {tab === "coa" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base">Standard Educational Trust CoA</CardTitle>
              <CardDescription>Click any ledger head to view its running statement.</CardDescription>
            </CardHeader>
            <div className="divide-y divide-slate-100 text-xs">
              {coaRows.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCoaCode(c.code)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between hover:bg-blue-50/60 cursor-pointer ${selectedCoaCode === c.code ? "bg-blue-50" : ""}`}
                >
                  <div>
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <p className="text-[11px] text-slate-500"><span className="font-mono">{c.code}</span> · {c.group}</p>
                  </div>
                  <span className="font-bold tabular-nums text-slate-900">{formatINR(Math.abs(c.balance))}</span>
                </button>
              ))}
            </div>
          </Card>
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base">
                {selectedCoaCode ? `Ledger Statement — Account ${selectedCoaCode}` : "Select an Account"}
              </CardTitle>
              <CardDescription>Chronological double-entry debits, credits &amp; running balance.</CardDescription>
            </CardHeader>
            {ledgerStatement.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No posted journal lines yet for this account.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Voucher / Narration</th>
                      <th className="px-4 py-2.5 text-right">Debit</th>
                      <th className="px-4 py-2.5 text-right">Credit</th>
                      <th className="px-4 py-2.5 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledgerStatement.map((l, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 whitespace-nowrap">{l.date}</td>
                        <td className="px-4 py-2.5"><span className="font-mono text-blue-700">{l.voucherNo}</span> · {l.narration}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{l.debit ? formatINR(l.debit) : "—"}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{l.credit ? formatINR(l.credit) : "—"}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatINR(l.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: Financial Statements (CA / Audit) */}
      {tab === "statements" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Income &amp; Expenditure Statement</CardTitle>
                <CardDescription>Operational fees, receipts, expenses &amp; commission payouts.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span>Total Income:</span><strong className="text-emerald-700">{formatINR(ie.totalIncome)}</strong></div>
                <div className="flex justify-between"><span>Total Expenses:</span><strong className="text-amber-700">{formatINR(ie.totalExpense)}</strong></div>
                <div className="flex justify-between"><span>Agent Payouts:</span><strong className="text-blue-700">{formatINR(ie.totalPayout)}</strong></div>
                <div className="flex justify-between border-t pt-2 text-base"><span>Net Surplus:</span><strong>{formatINR(ie.netSurplus)}</strong></div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Balance Sheet Snapshot</CardTitle>
                <CardDescription>Cash/Bank closing position vs Trust Corpus &amp; Surplus.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span>Opening Cash &amp; Bank:</span><strong>{formatINR(bs.openingCashBank)}</strong></div>
                <div className="flex justify-between"><span>Current Period Surplus:</span><strong>{formatINR(bs.currentSurplus)}</strong></div>
                <div className="flex justify-between border-t pt-2 text-base"><span>Closing Cash &amp; Bank Assets:</span><strong className="text-emerald-700">{formatINR(bs.closingCashBank)}</strong></div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Trial Balance (Double-Entry Journals)</CardTitle>
                <CardDescription>Auto-balanced across posted Contra, Petty Cash Float, Day Book &amp; Payroll vouchers.</CardDescription>
              </div>
              <Badge variant={tbTotals.balanced ? "success" : "danger"}>
                {tbTotals.balanced ? "Balanced (Dr = Cr)" : "Check Variance"}
              </Badge>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Account Name</th>
                    <th className="px-4 py-3">Group</th>
                    <th className="px-4 py-3 text-right">Debit (₹)</th>
                    <th className="px-4 py-3 text-right">Credit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {coaRows.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-mono">{c.code}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{c.name}</td>
                      <td className="px-4 py-2.5 text-slate-500">{c.group}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(c.debit)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(c.credit)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-bold">
                    <td colSpan={3} className="px-4 py-3">TOTAL</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(tbTotals.debit)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(tbTotals.credit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Modals */}
      <Modal open={txnModal} onClose={() => setTxnModal(false)} title="Record Voucher Entry">
        <form onSubmit={saveTxn} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Type *</Label>
              <Select value={txnForm.direction} onChange={(e) => setTxnForm({ ...txnForm, direction: e.target.value as LedgerDirection })}>
                <option value="INCOME">Receipt / Income</option>
                <option value="EXPENSE">Payment / Expense</option>
                <option value="PAYOUT">Agent Payout</option>
              </Select>
            </div>
            <div><Label>Date *</Label><Input type="date" value={txnForm.txnDate} onChange={(e) => setTxnForm({ ...txnForm, txnDate: e.target.value })} required /></div>
          </div>
          <div>
            <Label>Cash / Bank Book *</Label>
            <Select value={txnForm.accountBookId} onChange={(e) => setTxnForm({ ...txnForm, accountBookId: e.target.value })} required>
              {books.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.scopeLabel}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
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
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTxnModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Posting..." : "Post Voucher"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={bookModal} onClose={() => setBookModal(false)} title="Add Cash or Bank Account">
        <form onSubmit={saveBook} className="space-y-3.5">
          {isSuperAdmin && (
            <div>
              <Label>College Scope *</Label>
              <Select value={bookForm.collegeId} onChange={(e) => setBookForm({ ...bookForm, collegeId: e.target.value })} required>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </Select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Account Label *</Label><Input value={bookForm.name} onChange={(e) => setBookForm({ ...bookForm, name: e.target.value })} placeholder="HDFC Current A/c" required /></div>
            <div>
              <Label>Type</Label>
              <Select value={bookForm.bookType} onChange={(e) => setBookForm({ ...bookForm, bookType: e.target.value as AccountBookType })}>
                <option value="CASH">Cash Book</option>
                <option value="BANK">Bank Account</option>
              </Select>
            </div>
            <div><Label>Bank Name</Label><Input value={bookForm.bankName} onChange={(e) => setBookForm({ ...bookForm, bankName: e.target.value })} placeholder="HDFC / SBI / Kotak" /></div>
            <div><Label>IFSC Code</Label><Input value={bookForm.ifscCode} onChange={(e) => setBookForm({ ...bookForm, ifscCode: e.target.value.toUpperCase() })} placeholder="HDFC0001234" /></div>
            <div><Label>Account No (Masked)</Label><Input value={bookForm.accountNoMask} onChange={(e) => setBookForm({ ...bookForm, accountNoMask: e.target.value })} placeholder="XXXXXX1234" /></div>
            <div><Label>Opening Balance (₹)</Label><Input type="number" min={0} value={bookForm.openingBalance} onChange={(e) => setBookForm({ ...bookForm, openingBalance: e.target.value })} /></div>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={bookForm.isTrustHq} onChange={(e) => setBookForm({ ...bookForm, isTrustHq: e.target.checked })} />
            <span>Tag as AMKA EduLink HQ (Trust) Account</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBookModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Creating..." : "Create Account"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={contraModal} onClose={() => setContraModal(false)} title="Contra Entry (Cash↔Bank / Bank↔Bank)">
        <form onSubmit={saveContra} className="space-y-3.5">
          <div>
            <Label>From Account *</Label>
            <Select value={contraForm.fromBookId} onChange={(e) => setContraForm({ ...contraForm, fromBookId: e.target.value })} required>
              {books.map((b) => <option key={b.id} value={b.id}>{b.name} — {formatINR(b.currentBalance)}</option>)}
            </Select>
          </div>
          <div>
            <Label>To Account *</Label>
            <Select value={contraForm.toBookId} onChange={(e) => setContraForm({ ...contraForm, toBookId: e.target.value })} required>
              {books.map((b) => <option key={b.id} value={b.id}>{b.name} — {formatINR(b.currentBalance)}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Amount (INR) *</Label><Input type="number" min={1} step="0.01" value={contraForm.amount} onChange={(e) => setContraForm({ ...contraForm, amount: e.target.value })} required /></div>
            <div><Label>Date *</Label><Input type="date" value={contraForm.txnDate} onChange={(e) => setContraForm({ ...contraForm, txnDate: e.target.value })} required /></div>
          </div>
          <div><Label>Remarks</Label><Input value={contraForm.remarks} onChange={(e) => setContraForm({ ...contraForm, remarks: e.target.value })} placeholder="Cash deposit into HDFC" /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setContraModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Transferring..." : "Post Contra Entry"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={floatModal} onClose={() => setFloatModal(false)} title="Issue Petty Cash Float to Day Book">
        <form onSubmit={saveFloat} className="space-y-3.5">
          <div>
            <Label>Petty Cash Wallet *</Label>
            <Select value={floatForm.walletId} onChange={(e) => setFloatForm({ ...floatForm, walletId: e.target.value })} required>
              {wallets.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
            </Select>
          </div>
          <div>
            <Label>From Main Cash / Bank Book *</Label>
            <Select value={floatForm.sourceBookId} onChange={(e) => setFloatForm({ ...floatForm, sourceBookId: e.target.value })} required>
              {books.map((b) => <option key={b.id} value={b.id}>{b.name} — {formatINR(b.currentBalance)}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Amount (INR) *</Label><Input type="number" min={1} step="0.01" value={floatForm.amount} onChange={(e) => setFloatForm({ ...floatForm, amount: e.target.value })} required /></div>
            <div><Label>Date *</Label><Input type="date" value={floatForm.txnDate} onChange={(e) => setFloatForm({ ...floatForm, txnDate: e.target.value })} required /></div>
          </div>
          <div><Label>Remarks</Label><Input value={floatForm.remarks} onChange={(e) => setFloatForm({ ...floatForm, remarks: e.target.value })} /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFloatModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Issuing..." : "Issue Float"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
