"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/inputs";
import { EmptyState, PaginationBar, TableSkeleton } from "@/components/states/states";
import {
  type AccBookItem,
  AddEditBankModal,
  type CashIssueRow,
  type CategoryOpt,
  type CollegeCardData,
  type CollegeCashSummaryRow,
  ContraTransferModal,
  type HqCardData,
  IssueCashModal,
  PassbookDrawer,
  RecordVoucherModal,
  SettleCashIssueModal,
  type WorkerOpt,
} from "@/components/modules/accounts-modals";
import {
  CASH_ISSUE_STATUS_META,
  CASH_ISSUE_TYPE_LABELS,
  getFinancialYearForDate,
} from "@/lib/accounts-2026";
import { getIstDateKey } from "@/lib/ist-date";
import { cn, formatDate, formatINR } from "@/lib/utils";
import type { LedgerDirection } from "@prisma/client";
import { VouchersPanel } from "@/components/modules/accounts/vouchers-panel";
import { DoubleEntryReportsPanel } from "@/components/modules/accounts/reports-panel";

type AccTab = "dashboard" | "cash-issue" | "vouchers" | "brs" | "statements" | "journal-vouchers" | "double-entry-reports";

interface PendingClosingItem {
  id: string;
  closingDate: string;
  walletName: string;
  collegeName: string;
  totalSpentCash: number;
  totalSpentUpi: number;
  difference: number;
  billCount: number;
}

interface TxnItem {
  id: string;
  voucherNo: string | null;
  direction: LedgerDirection;
  amount: string;
  partyName: string | null;
  referenceType: string | null;
  description: string;
  txnDate: string;
  college: { name: string; code: string };
  accountBook: { id: string; name: string; bookType: string; isTrustHq: boolean };
  category: { id: string; name: string } | null;
}

export function AccountsClient({
  isSuperAdmin,
  canWrite,
  canExport,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
  canExport: boolean;
}) {
  const [tab, setTab] = React.useState<AccTab>("dashboard");
  const [scope, setScope] = React.useState("ALL");
  const [fyLabel, setFyLabel] = React.useState(getFinancialYearForDate().label);
  const [fyOptions, setFyOptions] = React.useState<Array<{ label: string }>>([{ label: getFinancialYearForDate().label }]);
  const [quickMenuOpen, setQuickMenuOpen] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [hqCard, setHqCard] = React.useState<HqCardData | null>(null);
  const [showHq, setShowHq] = React.useState(true);
  const [collegeCards, setCollegeCards] = React.useState<CollegeCardData[]>([]);
  const [allBooks, setAllBooks] = React.useState<AccBookItem[]>([]);
  const [categories, setCategories] = React.useState<CategoryOpt[]>([]);
  const [workers, setWorkers] = React.useState<WorkerOpt[]>([]);
  const [pendingClosings, setPendingClosings] = React.useState<PendingClosingItem[]>([]);
  const [kpis, setKpis] = React.useState({
    totalMainCash: 0,
    totalBankBalance: 0,
    totalCashIssuedInPetty: 0,
    totalIncome: 0,
    totalExpensePayout: 0,
    netSurplus: 0,
    pendingDayBookCount: 0,
  });

  // Tab 2: Cash Issues
  const [cashSummary, setCashSummary] = React.useState<CollegeCashSummaryRow[]>([]);
  const [cashIssues, setCashIssues] = React.useState<CashIssueRow[]>([]);

  // Tab 3: Vouchers
  const [txns, setTxns] = React.useState<TxnItem[]>([]);
  const [txnBookFilter, setTxnBookFilter] = React.useState("");
  const [txnDirFilter, setTxnDirFilter] = React.useState("");
  const [txnPage, setTxnPage] = React.useState(1);
  const [txnTotal, setTxnTotal] = React.useState(0);
  const [txnTotalPages, setTxnTotalPages] = React.useState(1);
  const [txnLoading, setTxnLoading] = React.useState(false);

  // Tab 4: BRS
  const [brsBookId, setBrsBookId] = React.useState("");
  const [brsRows, setBrsRows] = React.useState<Array<{ id: string; txnDate: string; voucherNo: string | null; description: string; direction: string; amount: number; isReconciled: boolean; bankClearedDate: string | null }>>([]);
  const [brsSummary, setBrsSummary] = React.useState({ bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 });

  // Tab 5: Statements & Ledger
  const [coaRows, setCoaRows] = React.useState<Array<{ id: string; code: string; name: string; group: string; debit: number; credit: number; balance: number }>>([]);
  const [tbTotals, setTbTotals] = React.useState({ debit: 0, credit: 0, balanced: true });
  const [ie, setIe] = React.useState({ totalIncome: 0, totalExpense: 0, totalPayout: 0, netSurplus: 0 });
  const [bs, setBs] = React.useState({ openingCashBank: 0, closingCashBank: 0, trustFund: 0, currentSurplus: 0 });
  const [rp, setRp] = React.useState<{ openingCashBank: number; receipts: Array<{ label: string; amount: number }>; payments: Array<{ label: string; amount: number }>; closingCashBank: number }>({ openingCashBank: 0, receipts: [], payments: [], closingCashBank: 0 });
  const [selectedCoaCode, setSelectedCoaCode] = React.useState("");
  const [ledgerStatement, setLedgerStatement] = React.useState<Array<{ date: string; voucherNo: string; narration: string; debit: number; credit: number; runningBalance: number }>>([]);

  // Modals / Drawers
  const [bankModal, setBankModal] = React.useState<{ open: boolean; mode: "add" | "edit"; collegeId: string; collegeName: string; isTrustHq: boolean; book?: AccBookItem | null }>({ open: false, mode: "add", collegeId: "", collegeName: "", isTrustHq: false, book: null });
  const [issueModal, setIssueModal] = React.useState<{ open: boolean; targetCollegeId: string }>({ open: false, targetCollegeId: "" });
  const [settleIssue, setSettleIssue] = React.useState<CashIssueRow | null>(null);
  const [passbookBook, setPassbookBook] = React.useState<AccBookItem | null>(null);
  const [voucherModal, setVoucherModal] = React.useState<{ open: boolean; direction: LedgerDirection }>({ open: false, direction: "EXPENSE" });
  const [contraOpen, setContraOpen] = React.useState(false);

  const loadDashboard = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ collegeId: scope, fy: fyLabel });
      const res = await fetch(`/api/accounts/dashboard?${qs.toString()}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) return void toast.error(j.error || "Failed to load Accounts dashboard.");
      setHqCard(j.hqCard || null);
      setShowHq(Boolean(j.showHq));
      setCollegeCards(j.collegeCards || []);
      setAllBooks(j.allBooks || []);
      setCategories(j.categories || []);
      setWorkers(j.workers || []);
      setPendingClosings(j.pendingClosings || []);
      if (j.kpis) setKpis(j.kpis);
      if (j.financialYears) setFyOptions(j.financialYears);
      if (!brsBookId && j.allBooks?.length) {
        const firstBank = j.allBooks.find((x: AccBookItem) => x.bookType !== "CASH") ?? j.allBooks[0];
        setBrsBookId(firstBank.id);
      }
    } catch {
      toast.error("Network error while loading Accounts.");
    } finally {
      setLoading(false);
    }
  }, [scope, fyLabel, brsBookId]);

  const loadCashIssues = React.useCallback(async () => {
    const qs = scope !== "ALL" && scope !== "HQ" ? `?collegeId=${encodeURIComponent(scope)}` : "";
    const res = await fetch(`/api/accounts/cash-issues${qs}`, { cache: "no-store" });
    const j = await res.json();
    if (res.ok) {
      setCashSummary(j.collegeSummary || []);
      setCashIssues(j.issues || []);
    }
  }, [scope]);

  const loadTxns = React.useCallback(async () => {
    setTxnLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(txnPage),
        limit: "20",
        collegeId: scope,
        fy: fyLabel,
        ...(txnBookFilter ? { bookId: txnBookFilter } : {}),
        ...(txnDirFilter ? { direction: txnDirFilter } : {}),
      });
      const res = await fetch(`/api/accounts/transactions?${qs.toString()}`, { cache: "no-store" });
      const j = await res.json();
      if (res.ok) {
        setTxns(j.data || []);
        setTxnTotal(j.pagination?.total || 0);
        setTxnTotalPages(j.pagination?.totalPages || 1);
      }
    } finally {
      setTxnLoading(false);
    }
  }, [txnPage, scope, fyLabel, txnBookFilter, txnDirFilter]);

  const loadBrs = React.useCallback(async () => {
    if (!brsBookId) return;
    const res = await fetch(`/api/accounts/reconcile?bookId=${encodeURIComponent(brsBookId)}`, { cache: "no-store" });
    const j = await res.json();
    if (res.ok) {
      setBrsRows(j.data || []);
      setBrsSummary(j.summary || { bookBalance: 0, unclearedDeposits: 0, unclearedPayments: 0, reconciledBalance: 0 });
    }
  }, [brsBookId]);

  const loadStatements = React.useCallback(async () => {
    const qs = new URLSearchParams({ collegeId: scope, fy: fyLabel, ...(selectedCoaCode ? { accountCode: selectedCoaCode } : {}) });
    const res = await fetch(`/api/accounts/statements?${qs.toString()}`, { cache: "no-store" });
    const j = await res.json();
    if (res.ok) {
      setCoaRows(j.chartOfAccounts || []);
      setTbTotals(j.trialBalanceTotals || { debit: 0, credit: 0, balanced: true });
      setIe(j.incomeExpenditure || { totalIncome: 0, totalExpense: 0, totalPayout: 0, netSurplus: 0 });
      setBs(j.balanceSheet || { openingCashBank: 0, closingCashBank: 0, trustFund: 0, currentSurplus: 0 });
      setRp(j.receiptPayment || { openingCashBank: 0, receipts: [], payments: [], closingCashBank: 0 });
      if (selectedCoaCode) setLedgerStatement(j.ledgerStatement || []);
    }
  }, [scope, fyLabel, selectedCoaCode]);

  React.useEffect(() => { void loadDashboard(); }, [loadDashboard]);
  React.useEffect(() => { if (tab === "cash-issue") void loadCashIssues(); }, [tab, loadCashIssues]);
  React.useEffect(() => { if (tab === "vouchers") void loadTxns(); }, [tab, loadTxns]);
  React.useEffect(() => { if (tab === "brs") void loadBrs(); }, [tab, loadBrs]);
  React.useEffect(() => { if (tab === "statements") void loadStatements(); }, [tab, loadStatements]);

  async function refreshAll() {
    await loadDashboard();
    if (tab === "cash-issue") await loadCashIssues();
    if (tab === "vouchers") await loadTxns();
    if (tab === "brs") await loadBrs();
    if (tab === "statements") await loadStatements();
  }

  async function deleteBankBook(b: AccBookItem) {
    if (!confirm(`Delete "${b.name}"? Only accounts with zero transactions can be deleted.`)) return;
    const res = await fetch(`/api/accounts/books/${b.id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(j.error || "Could not delete account.");
    toast.success(j.message || "Deleted.");
    await refreshAll();
  }

  async function handleIssueAction(id: string, action: "ACKNOWLEDGE" | "CANCEL" | "DELETE") {
    if (action === "DELETE" && !confirm("Permanently DELETE and REVERSE this cash issue entry?")) return;
    if (action === "CANCEL" && !confirm("Cancel and reverse this cash issue voucher?")) return;
    const res =
      action === "DELETE"
        ? await fetch(`/api/accounts/cash-issues/${id}`, { method: "DELETE" })
        : await fetch(`/api/accounts/cash-issues/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(j.error || "Action failed.");
    toast.success(j.message || "Updated!");
    await refreshAll();
  }

  async function verifyClosing(closingId: string, action: "VERIFY" | "RETURN") {
    const res = await fetch("/api/day-book/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closingId, action, remarks: action === "VERIFY" ? "Verified in Accounts" : "Returned for clarification" }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Updated!"); await refreshAll(); }
    else toast.error(j.error || "Failed.");
  }

  async function deleteVoucher(id: string) {
    const reason = window.prompt("Reason for deleting this posted voucher (Audit Log):");
    if (!reason?.trim()) return;
    const res = await fetch(`/api/accounts/transactions/${id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success(j.message || "Deleted."); await refreshAll(); }
    else toast.error(j.error || "Delete failed.");
  }

  async function toggleBrs(txnId: string, nextVal: boolean) {
    const res = await fetch("/api/accounts/reconcile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txnId, isReconciled: nextVal, bankClearedDate: nextVal ? getIstDateKey() : null }),
    });
    if (res.ok) { toast.success(nextVal ? "Marked cleared" : "Unmarked"); await loadBrs(); }
    else toast.error("Update failed.");
  }

  const allCollegesList = collegeCards.map((c) => c.college);
  const scopeQs = `collegeId=${encodeURIComponent(scope)}&fy=${encodeURIComponent(fyLabel)}`;

  return (
    <div className="space-y-5">
      {/* Main Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Accounts</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Multi-College Cash, Bank Accounts, College-Wise Cash Issue, Vouchers &amp; CA Statements
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={scope} onChange={(e) => { setScope(e.target.value); setTxnPage(1); }} className="h-9 text-xs w-52">
            <option value="ALL">All Affiliated Colleges</option>
            <option value="HQ">AMKA EduLink HQ / Trust</option>
            {allCollegesList.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          </Select>
          <Select value={fyLabel} onChange={(e) => setFyLabel(e.target.value)} className="h-9 text-xs w-32">
            {fyOptions.map((f) => <option key={f.label} value={f.label}>{f.label}</option>)}
          </Select>
          <Button variant="outline" size="sm" onClick={() => void refreshAll()} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
          {canExport && (
            <a href={`/api/exports/accounts?${scopeQs}`}>
              <Button variant="outline" size="sm"><Download className="h-4 w-4" /> Export Excel</Button>
            </a>
          )}
          {canWrite && (
            <div className="relative">
              <Button size="sm" onClick={() => setQuickMenuOpen((v) => !v)}>
                <Plus className="h-4 w-4" /> Quick Entry <ChevronDown className="h-3.5 w-3.5" />
              </Button>
              {quickMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setQuickMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 z-30 w-56 rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 text-xs">
                    {[
                      { lbl: "+ Add Income / Receipt", fn: () => setVoucherModal({ open: true, direction: "INCOME" }) },
                      { lbl: "+ Add Expense / Payment", fn: () => setVoucherModal({ open: true, direction: "EXPENSE" }) },
                      { lbl: "+ Issue Cash to College", fn: () => setIssueModal({ open: true, targetCollegeId: scope !== "ALL" && scope !== "HQ" ? scope : "" }) },
                      { lbl: "+ Contra Transfer", fn: () => setContraOpen(true) },
                    ].map((it) => (
                      <button key={it.lbl} type="button" onClick={() => { setQuickMenuOpen(false); it.fn(); }} className="w-full text-left rounded-lg px-3 py-2 font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-900 cursor-pointer">
                        {it.lbl}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 5 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4 flex items-center justify-between gap-2">
          <div><p className="text-[11px] font-medium text-slate-500">Total Main Cash (₹)</p><p className="text-xl font-bold text-emerald-800 mt-0.5 tabular-nums">{formatINR(kpis.totalMainCash)}</p><p className="text-[10px] text-slate-400">Cash books in scope</p></div>
          <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center"><Banknote className="h-5 w-5" /></div>
        </Card>
        <Card className="p-4 flex items-center justify-between gap-2">
          <div><p className="text-[11px] font-medium text-slate-500">Total Bank Balance (₹)</p><p className="text-xl font-bold text-blue-900 mt-0.5 tabular-nums">{formatINR(kpis.totalBankBalance)}</p><p className="text-[10px] text-slate-400">Bank &amp; UPI accounts</p></div>
          <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center"><Landmark className="h-5 w-5" /></div>
        </Card>
        <Card className="p-4 flex items-center justify-between gap-2">
          <div><p className="text-[11px] font-medium text-slate-500">Cash Issued / Petty Cash</p><p className="text-xl font-bold text-indigo-800 mt-0.5 tabular-nums">{formatINR(kpis.totalCashIssuedInPetty)}</p><p className="text-[10px] text-slate-400">In college wallets</p></div>
          <div className="h-9 w-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center"><Wallet className="h-5 w-5" /></div>
        </Card>
        <Card className="p-4 space-y-1">
          <div className="flex items-center justify-between"><span className="text-[11px] font-medium text-slate-500">Income vs Expenses</span><TrendingUp className="h-4 w-4 text-emerald-700" /></div>
          <div className="flex items-baseline justify-between text-xs font-bold tabular-nums">
            <span className="text-emerald-700">+{formatINR(kpis.totalIncome)}</span>
            <span className="text-amber-700">−{formatINR(kpis.totalExpensePayout)}</span>
          </div>
          <Badge variant={kpis.netSurplus >= 0 ? "success" : "danger"} className="text-[10px]">Net: {formatINR(kpis.netSurplus)}</Badge>
        </Card>
        <button type="button" onClick={() => setTab("vouchers")} className="text-left cursor-pointer">
          <Card className={cn("p-4 flex items-center justify-between gap-2 h-full", kpis.pendingDayBookCount > 0 && "border-amber-300 bg-amber-50/40")}>
            <div><p className="text-[11px] font-medium text-slate-500">Pending Day Book</p><p className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">{kpis.pendingDayBookCount}</p><p className="text-[10px] text-amber-700 font-semibold">Click to verify →</p></div>
            <div className={cn("h-9 w-9 rounded-xl flex items-center justify-center", kpis.pendingDayBookCount > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500")}><CheckCircle2 className="h-5 w-5" /></div>
          </Card>
        </button>
      </div>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {([
          ["dashboard", "1. Accounts Dashboard", Building2],
          ["cash-issue", "2. College-Wise Cash Issue & Transfers", ArrowLeftRight],
          ["vouchers", `3. Vouchers & Day Book (${pendingClosings.length})`, CheckCircle2],
          ["brs", "4. Bank Reconciliation (BRS)", Landmark],
          ["statements", "5. Ledgers & CA Statements", FileSpreadsheet],
          ["journal-vouchers", "6. Double-Entry Vouchers", BookOpen],
          ["double-entry-reports", "7. Double-Entry Reports & BRS", TrendingUp],
        ] as Array<[AccTab, string, React.ComponentType<{ className?: string }>]>).map(([k, lbl, Icon]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer", tab === k ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>
            <Icon className="h-3.5 w-3.5" /> {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: COLLEGE-WISE ACCOUNTS DASHBOARD */}
      {tab === "journal-vouchers" && (
        <VouchersPanel canWrite={canWrite} scopeCollegeId={scope} />
      )}
      {tab === "double-entry-reports" && (
        <DoubleEntryReportsPanel scopeCollegeId={scope} canWrite={canWrite} canExport={canExport} />
      )}
      {tab === "dashboard" && (
        <div className="space-y-5">
          {/* Section A: AMKA EduLink HQ / Central Trust */}
          {showHq && hqCard && (
            <div className="rounded-2xl border-2 border-blue-200 bg-gradient-to-br from-blue-50/80 via-white to-indigo-50/40 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-blue-950">{hqCard.label}</h2>
                    <Badge variant="info">HQ Trust</Badge>
                    <Badge variant="success">Liquidity: {formatINR(hqCard.totalLiquidity)}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">Central consultancy funds, trust bank accounts &amp; source pool for college cash issues.</p>
                </div>
                {canWrite && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setBankModal({ open: true, mode: "add", collegeId: "", collegeName: "AMKA EduLink HQ", isTrustHq: true, book: null })}>
                      <Plus className="h-3.5 w-3.5" /> Add HQ Bank
                    </Button>
                    <Button size="sm" onClick={() => setIssueModal({ open: true, targetCollegeId: allCollegesList[0]?.id || "" })}>
                      <Banknote className="h-3.5 w-3.5" /> Issue Cash to College
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* HQ Main Cash */}
                <div className="rounded-xl border border-blue-100 bg-white p-3.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Main Cash Book</p>
                  <p className="text-xl font-bold text-emerald-800 tabular-nums">{formatINR(hqCard.mainCashBook?.currentBalance ?? 0)}</p>
                  <p className="text-[10px] text-slate-400">Opening: {formatINR(hqCard.mainCashBook?.openingBalance ?? 0)}</p>
                  {hqCard.mainCashBook && (
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => setPassbookBook(hqCard.mainCashBook)} className="text-[11px] font-semibold text-blue-800 hover:underline cursor-pointer">Passbook</button>
                      {canWrite && <button type="button" onClick={() => setBankModal({ open: true, mode: "edit", collegeId: hqCard.mainCashBook!.collegeId, collegeName: "AMKA HQ", isTrustHq: true, book: hqCard.mainCashBook })} className="text-[11px] font-semibold text-slate-600 hover:underline cursor-pointer">Edit</button>}
                    </div>
                  )}
                </div>

                {/* HQ Bank Accounts */}
                <div className="rounded-xl border border-blue-100 bg-white p-3.5 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">HQ Bank / UPI Accounts ({hqCard.bankAccounts.length})</p>
                  {hqCard.bankAccounts.length === 0 ? (
                    <p className="text-[11px] text-slate-500">No HQ bank added yet — click <strong>+ Add HQ Bank</strong>.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {hqCard.bankAccounts.map((b) => (
                        <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{b.name}</p>
                            <p className="text-[10px] text-slate-500 truncate">{[b.bankName, b.accountNoMask, b.ifscCode].filter(Boolean).join(" · ") || b.bookType}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-bold text-blue-900 tabular-nums">{formatINR(b.currentBalance)}</p>
                            <div className="flex justify-end gap-1.5">
                              <button type="button" onClick={() => setPassbookBook(b)} className="text-[10px] text-blue-700 hover:underline cursor-pointer">Passbook</button>
                              {canWrite && <button type="button" onClick={() => setBankModal({ open: true, mode: "edit", collegeId: b.collegeId, collegeName: "AMKA HQ", isTrustHq: true, book: b })} className="text-[10px] text-slate-600 hover:underline cursor-pointer">Edit</button>}
                              {isSuperAdmin && <button type="button" onClick={() => void deleteBankBook(b)} className="text-[10px] text-red-600 hover:underline cursor-pointer">Del</button>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* HQ Petty Cash */}
                <div className="rounded-xl border border-blue-100 bg-white p-3.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">HQ Office Petty Cash</p>
                  <p className="text-xl font-bold text-indigo-800 tabular-nums">{formatINR(hqCard.pettyCashWallet?.currentBalance ?? 0)}</p>
                  <p className="text-[10px] text-slate-500">Issued (mo): {formatINR(hqCard.pettyCashWallet?.issuedThisMonth ?? 0)} · Verified Spent: {formatINR(hqCard.pettyCashWallet?.spentAndVerified ?? 0)}</p>
                  <Link href="/day-book" className="inline-block text-[11px] font-semibold text-blue-800 hover:underline pt-1">View Day Book →</Link>
                </div>
              </div>
            </div>
          )}

          {/* Section B: Every Active Affiliated College Card */}
          <div className="space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Affiliated Colleges ({collegeCards.length})
            </h2>
            {loading && collegeCards.length === 0 ? (
              <TableSkeleton rows={4} cols={4} />
            ) : (
              collegeCards.map((cc) => (
                <Card key={cc.college.id} className="overflow-hidden border-slate-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80 border-b border-slate-200 px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Building2 className="h-5 w-5 text-blue-900 shrink-0" />
                      <h3 className="text-base font-bold text-slate-900">{cc.college.name}</h3>
                      <Badge variant="muted">{cc.college.code}</Badge>
                      <Badge variant="info">Total Liquidity: {formatINR(cc.totalLiquidity)}</Badge>
                    </div>
                    {canWrite && (
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => setBankModal({ open: true, mode: "add", collegeId: cc.college.id, collegeName: cc.college.name, isTrustHq: false, book: null })}>
                          <Plus className="h-3.5 w-3.5" /> Add Bank
                        </Button>
                        <Button size="sm" onClick={() => setIssueModal({ open: true, targetCollegeId: cc.college.id })}>
                          <Banknote className="h-3.5 w-3.5" /> Issue Cash
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 text-xs">
                    {/* Col 1: Main Cash Book */}
                    <div className="p-4 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">1. Main Cash Book</p>
                      <p className="text-xl font-bold text-emerald-800 tabular-nums">{formatINR(cc.mainCashBook?.currentBalance ?? 0)}</p>
                      <p className="text-[10px] text-slate-400">Opening: {formatINR(cc.mainCashBook?.openingBalance ?? 0)}</p>
                      {cc.mainCashBook && (
                        <div className="flex gap-3 pt-1">
                          <button type="button" onClick={() => setPassbookBook(cc.mainCashBook)} className="text-[11px] font-semibold text-blue-800 hover:underline cursor-pointer">Passbook</button>
                          {canWrite && (
                            <button type="button" onClick={() => setBankModal({ open: true, mode: "edit", collegeId: cc.college.id, collegeName: cc.college.name, isTrustHq: false, book: cc.mainCashBook })} className="text-[11px] font-semibold text-slate-600 hover:underline cursor-pointer inline-flex items-center gap-0.5"><Pencil className="h-3 w-3" /> Edit</button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Col 2: Bank Accounts */}
                    <div className="p-4 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">2. Bank / UPI Accounts ({cc.bankAccounts.length})</p>
                      {cc.bankAccounts.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => canWrite && setBankModal({ open: true, mode: "add", collegeId: cc.college.id, collegeName: cc.college.name, isTrustHq: false, book: null })}
                          className="w-full rounded-lg border border-dashed border-slate-300 px-3 py-3 text-left text-[11px] text-slate-500 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer"
                        >
                          No bank account added yet — <span className="font-bold text-blue-800">+ Add Bank Account</span>
                        </button>
                      ) : (
                        <div className="space-y-1.5">
                          {cc.bankAccounts.map((b) => (
                            <div key={b.id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 truncate">{b.name} {b.isDefaultFeeAccount && <Badge variant="success" className="ml-1 text-[9px] py-0">Default Fee A/C</Badge>}</p>
                                <p className="text-[10px] text-slate-500 truncate">{[b.bankName, b.accountNoMask, b.ifscCode, b.upiId].filter(Boolean).join(" · ") || b.bookType}</p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-bold text-blue-900 tabular-nums">{formatINR(b.currentBalance)}</p>
                                <div className="flex justify-end gap-1.5 mt-0.5">
                                  <button type="button" onClick={() => setPassbookBook(b)} className="text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer">Passbook</button>
                                  {canWrite && <button type="button" onClick={() => setBankModal({ open: true, mode: "edit", collegeId: cc.college.id, collegeName: cc.college.name, isTrustHq: false, book: b })} className="text-[10px] text-slate-600 hover:underline cursor-pointer">Edit</button>}
                                  {isSuperAdmin && <button type="button" onClick={() => void deleteBankBook(b)} className="text-[10px] text-red-600 hover:underline cursor-pointer">Del</button>}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Col 3: Petty Cash / Issued Cash */}
                    <div className="p-4 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">3. Petty Cash / Issued Cash Wallet</p>
                      <p className="text-xl font-bold text-indigo-800 tabular-nums">{formatINR(cc.pettyCashWallet?.currentBalance ?? 0)}</p>
                      <p className="text-[10px] text-slate-500">
                        Issued (mo): <strong>{formatINR(cc.pettyCashWallet?.issuedThisMonth ?? 0)}</strong> · Spent &amp; Verified: <strong>{formatINR(cc.pettyCashWallet?.spentAndVerified ?? 0)}</strong>
                      </p>
                      {cc.cashIssuesSummary.unspentAdvance > 0 && (
                        <p className="text-[10px] text-amber-800 font-semibold">Open Cash Advances: {formatINR(cc.cashIssuesSummary.unspentAdvance)}</p>
                      )}
                      <Link href={`/day-book?collegeId=${cc.college.id}`} className="inline-block text-[11px] font-semibold text-blue-800 hover:underline pt-1">View Day Book →</Link>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-t border-slate-100 px-5 py-2.5 text-[11px]">
                    <div className="flex flex-wrap gap-4 tabular-nums">
                      <span>Income ({fyLabel}): <strong className="text-emerald-700">{formatINR(cc.income)}</strong></span>
                      <span>Expenses &amp; Payouts: <strong className="text-amber-800">{formatINR(cc.expensePayout)}</strong></span>
                      <span>Net Surplus: <strong className={cc.netSurplus >= 0 ? "text-blue-900" : "text-red-700"}>{formatINR(cc.netSurplus)}</strong></span>
                    </div>
                    <button type="button" onClick={() => { setScope(cc.college.id); setTab("statements"); }} className="font-bold text-blue-800 hover:underline cursor-pointer">
                      Open College Ledger →
                    </button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COLLEGE-WISE CASH ISSUE & TRANSFERS */}
      {tab === "cash-issue" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">College-Wise Cash Issue Summary</h2>
              <p className="text-xs text-slate-500">Issue Petty Cash Float, Advances, or Inspection Cash to any college and track live balances.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canExport && (
                <a href={`/api/exports/accounts?type=cash-issues&${scopeQs}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold">
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
                </a>
              )}
              {canWrite && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setContraOpen(true)}><ArrowLeftRight className="h-3.5 w-3.5" /> Contra Transfer</Button>
                  <Button size="sm" onClick={() => setIssueModal({ open: true, targetCollegeId: scope !== "ALL" && scope !== "HQ" ? scope : "" })}><Plus className="h-3.5 w-3.5" /> Issue Cash to College</Button>
                </>
              )}
            </div>
          </div>

          <Card className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr>
                  <th className="px-4 py-3">College Name</th>
                  <th className="px-4 py-3 text-right">Total Cash Issued</th>
                  <th className="px-4 py-3 text-right">Verified Spent (Day Book)</th>
                  <th className="px-4 py-3 text-right">Cash Returned</th>
                  <th className="px-4 py-3 text-right">Current Cash in Hand</th>
                  {canWrite && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashSummary.map((r) => (
                  <tr key={r.collegeId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.collegeName} <span className="text-[10px] text-slate-500">({r.collegeCode})</span></td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium">{formatINR(r.totalIssued)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-amber-800">{formatINR(r.verifiedSpent)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-800">{formatINR(r.cashReturned)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-800">{formatINR(r.currentCashInHand)}</td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => setIssueModal({ open: true, targetCollegeId: r.collegeId })}>+ Issue Cash</Button>
                      </td>
                    )}
                  </tr>
                ))}
                {cashSummary.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">No colleges found.</td></tr>}
              </tbody>
            </table>
          </Card>

          <Card className="overflow-x-auto">
            <CardHeader>
              <CardTitle className="text-base">Cash Issue Voucher Register</CardTitle>
              <CardDescription>Download printable Cash Issue Slip PDFs or settle/return unspent cash.</CardDescription>
            </CardHeader>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-y text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Voucher / Date</th>
                  <th className="px-3 py-2.5">Target College</th>
                  <th className="px-3 py-2.5">Source &amp; Type</th>
                  <th className="px-3 py-2.5">Issued To &amp; Purpose</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashIssues.map((ci) => {
                  const sm = CASH_ISSUE_STATUS_META[ci.status] ?? CASH_ISSUE_STATUS_META.ISSUED;
                  return (
                    <tr key={ci.id}>
                      <td className="px-3 py-2.5 whitespace-nowrap"><span className="font-mono font-bold text-blue-800 block">{ci.issueVoucherNo}</span><span className="text-[10px] text-slate-500">{ci.issueDate}</span></td>
                      <td className="px-3 py-2.5 font-semibold">{ci.targetCollege.name}</td>
                      <td className="px-3 py-2.5"><span className="block font-medium">{ci.sourceLabel}</span><span className="text-[10px] text-indigo-700">{CASH_ISSUE_TYPE_LABELS[ci.issueType] || ci.issueType}</span></td>
                      <td className="px-3 py-2.5"><span className="block font-semibold">{ci.issuedToName}</span><span className="text-[10px] text-slate-500">{ci.purpose}</span></td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold">{formatINR(ci.amount)}{(ci.settledAmount > 0 || ci.returnedCashAmount > 0) && <span className="block text-[10px] font-normal text-slate-500">S:{formatINR(ci.settledAmount)} R:{formatINR(ci.returnedCashAmount)}</span>}</td>
                      <td className="px-3 py-2.5 text-center"><span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", sm.badgeClass)}>{sm.label}</span></td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                        <a href={`/api/pdf/accounts?type=cash-issue-slip&id=${ci.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded bg-blue-900 px-2 py-1 text-[10px] font-semibold text-white"><Download className="h-3 w-3" /> Slip PDF</a>
                        {canWrite && ci.status !== "CANCELLED" && ci.status !== "SETTLED" && (
                          <button type="button" onClick={() => setSettleIssue(ci)} className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer">Settle/Return</button>
                        )}
                        {isSuperAdmin && ci.status !== "CANCELLED" && (
                          <button type="button" onClick={() => void handleIssueAction(ci.id, "CANCEL")} className="rounded border border-amber-300 text-amber-800 px-1.5 py-1 text-[10px] font-semibold cursor-pointer">Rev</button>
                        )}
                        {isSuperAdmin && (
                          <button type="button" onClick={() => void handleIssueAction(ci.id, "DELETE")} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {cashIssues.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-500">No cash issue vouchers yet. Click &ldquo;Issue Cash to College&rdquo; above.</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* TAB 3: VOUCHERS & DAY BOOK APPROVALS */}
      {tab === "vouchers" && (
        <div className="space-y-4">
          {pendingClosings.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Pending Day Book Verifications ({pendingClosings.length})</CardTitle>
                  <CardDescription>Verify Admission Handler closings to post expenses into Main Accounts.</CardDescription>
                </div>
                <Link href="/day-book" className="text-xs font-bold text-blue-800 hover:underline">Open Full Day Book →</Link>
              </CardHeader>
              <CardContent className="space-y-2">
                {pendingClosings.map((pc) => (
                  <div key={pc.id} className="rounded-xl border border-amber-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{pc.walletName} · {pc.collegeName} ({pc.closingDate})</p>
                      <p className="text-slate-600">Cash: {formatINR(pc.totalSpentCash)} · UPI: {formatINR(pc.totalSpentUpi)} · Diff: {formatINR(pc.difference)} · {pc.billCount} bill(s)</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void verifyClosing(pc.id, "VERIFY")}><CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Post</Button>
                      <Button size="sm" variant="outline" onClick={() => void verifyClosing(pc.id, "RETURN")}><RotateCcw className="h-3.5 w-3.5" /> Return</Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
              <div className="flex flex-wrap gap-2">
                <Select value={txnBookFilter} onChange={(e) => { setTxnBookFilter(e.target.value); setTxnPage(1); }} className="w-56 h-8 text-xs">
                  <option value="">All Cash / Bank Accounts</option>
                  {allBooks.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.isTrustHq ? "HQ" : b.college.code})</option>)}
                </Select>
                <Select value={txnDirFilter} onChange={(e) => { setTxnDirFilter(e.target.value); setTxnPage(1); }} className="w-36 h-8 text-xs">
                  <option value="">All Types</option>
                  <option value="INCOME">Income</option>
                  <option value="EXPENSE">Expense</option>
                  <option value="PAYOUT">Payout</option>
                </Select>
              </div>
              {canWrite && (
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setVoucherModal({ open: true, direction: "INCOME" })}>+ Income</Button>
                  <Button size="sm" variant="outline" onClick={() => setVoucherModal({ open: true, direction: "EXPENSE" })}>+ Expense</Button>
                  <Button size="sm" variant="outline" onClick={() => setVoucherModal({ open: true, direction: "PAYOUT" })}>+ Payout</Button>
                </div>
              )}
            </div>

            {txnLoading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : txns.length === 0 ? (
              <EmptyState title="No vouchers found" description="Fee collections, verified Day Book expenses, payouts, and manual entries appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b">
                    <tr>
                      <th className="px-4 py-3">Date / Voucher</th>
                      <th className="px-4 py-3">Particulars</th>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {txns.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="block text-slate-700">{formatDate(t.txnDate)}</span>
                          {t.voucherNo && <span className="font-mono text-[10px] text-blue-700">{t.voucherNo}</span>}
                        </td>
                        <td className="px-4 py-2.5"><span className="font-medium text-slate-900 block">{t.description}</span><span className="text-[10px] text-slate-500">{t.category?.name || t.referenceType || "—"} · {t.accountBook.isTrustHq ? "AMKA HQ" : t.college.code}</span></td>
                        <td className="px-4 py-2.5 text-slate-600">{t.accountBook.name}</td>
                        <td className="px-4 py-2.5"><Badge variant={t.direction === "INCOME" ? "success" : t.direction === "PAYOUT" ? "info" : "warning"}>{t.direction}</Badge></td>
                        <td className={cn("px-4 py-2.5 text-right font-bold tabular-nums", t.direction === "INCOME" ? "text-emerald-700" : "text-slate-900")}>
                          {t.direction === "INCOME" ? "+" : "−"}{formatINR(t.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                          <a href={`/api/pdf/accounts?type=voucher&id=${t.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold hover:bg-slate-50"><Download className="h-3 w-3" /> PDF</a>
                          {isSuperAdmin && (
                            <button type="button" onClick={() => void deleteVoucher(t.id)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationBar page={txnPage} totalPages={txnTotalPages} total={txnTotal} onPageChange={setTxnPage} />
          </Card>
        </div>
      )}

      {/* TAB 4: BRS */}
      {tab === "brs" && (
        <Card>
          <div className="p-4 border-b flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-[260px]">
              <Label>Bank / Cash Account</Label>
              <Select value={brsBookId} onChange={(e) => setBrsBookId(e.target.value)} className="mt-1">
                {allBooks.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.isTrustHq ? "HQ" : b.college.code})</option>)}
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="rounded-lg bg-slate-50 px-3 py-1.5 border">Book: <strong>{formatINR(brsSummary.bookBalance)}</strong></div>
              <div className="rounded-lg bg-amber-50 px-3 py-1.5 border border-amber-200">Uncleared Dep: <strong>{formatINR(brsSummary.unclearedDeposits)}</strong></div>
              <div className="rounded-lg bg-blue-50 px-3 py-1.5 border border-blue-200">Uncleared Pay: <strong>{formatINR(brsSummary.unclearedPayments)}</strong></div>
              <div className="rounded-lg bg-emerald-50 px-3 py-1.5 border border-emerald-200">Reconciled: <strong>{formatINR(brsSummary.reconciledBalance)}</strong></div>
              {brsBookId && (
                <a href={`/api/pdf/accounts?type=brs&bookId=${brsBookId}&fy=${encodeURIComponent(fyLabel)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white"><Download className="h-3.5 w-3.5" /> BRS PDF</a>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b">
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
                    <td className="px-4 py-2.5"><input type="checkbox" checked={r.isReconciled} disabled={!canWrite} onChange={(e) => void toggleBrs(r.id, e.target.checked)} className="h-4 w-4 rounded cursor-pointer" /></td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{r.txnDate}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.description}</td>
                    <td className="px-4 py-2.5 text-slate-500">{r.bankClearedDate ?? "Pending"}</td>
                    <td className={cn("px-4 py-2.5 text-right font-semibold tabular-nums", r.direction === "INCOME" ? "text-emerald-700" : "text-slate-900")}>{r.direction === "INCOME" ? "+" : "−"}{formatINR(r.amount)}</td>
                  </tr>
                ))}
                {brsRows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">No entries to reconcile for this account.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 5: LEDGERS & CA STATEMENTS */}
      {tab === "statements" && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {[
              { t: "Trial Balance PDF", href: `/api/pdf/accounts?type=trial-balance&${scopeQs}` },
              { t: "Income & Expenditure PDF", href: `/api/pdf/accounts?type=income-expenditure&${scopeQs}` },
              { t: "Receipt & Payment PDF", href: `/api/pdf/accounts?type=receipt-payment&${scopeQs}` },
              { t: "Balance Sheet PDF", href: `/api/pdf/accounts?type=balance-sheet&${scopeQs}` },
            ].map((it) => (
              <a key={it.t} href={it.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">
                <Download className="h-3.5 w-3.5" /> {it.t}
              </a>
            ))}
            {canExport && (
              <a href={`/api/exports/accounts?${scopeQs}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <Card>
              <CardHeader><CardTitle className="text-sm">Income &amp; Expenditure ({fyLabel})</CardTitle></CardHeader>
              <CardContent className="space-y-1.5">
                <div className="flex justify-between"><span>Income:</span><strong className="text-emerald-700">{formatINR(ie.totalIncome)}</strong></div>
                <div className="flex justify-between"><span>Expenses:</span><strong className="text-amber-700">{formatINR(ie.totalExpense)}</strong></div>
                <div className="flex justify-between"><span>Payouts:</span><strong className="text-blue-700">{formatINR(ie.totalPayout)}</strong></div>
                <div className="flex justify-between border-t pt-2 text-sm"><span>Net Surplus:</span><strong>{formatINR(ie.netSurplus)}</strong></div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-sm">Receipt &amp; Payment Summary</CardTitle></CardHeader>
              <CardContent className="space-y-1.5">
                <div className="flex justify-between"><span>Opening Cash/Bank:</span><strong>{formatINR(rp.openingCashBank)}</strong></div>
                <div className="flex justify-between"><span>Receipt Heads:</span><strong>{rp.receipts.length} ({formatINR(rp.receipts.reduce((s, r) => s + r.amount, 0))})</strong></div>
                <div className="flex justify-between"><span>Payment Heads:</span><strong>{rp.payments.length} ({formatINR(rp.payments.reduce((s, p) => s + p.amount, 0))})</strong></div>
                <div className="flex justify-between border-t pt-2 text-sm"><span>Closing Cash/Bank:</span><strong className="text-emerald-700">{formatINR(rp.closingCashBank)}</strong></div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-sm">Balance Sheet Snapshot</CardTitle></CardHeader>
              <CardContent className="space-y-1.5">
                <div className="flex justify-between"><span>Trust Corpus / Opening:</span><strong>{formatINR(bs.trustFund)}</strong></div>
                <div className="flex justify-between"><span>Current Period Surplus:</span><strong>{formatINR(bs.currentSurplus)}</strong></div>
                <div className="flex justify-between border-t pt-2 text-sm"><span>Closing Assets:</span><strong className="text-blue-900">{formatINR(bs.closingCashBank)}</strong></div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-6">
              <CardHeader className="flex flex-row items-center justify-between">
                <div><CardTitle className="text-sm">Trial Balance &amp; Chart of Accounts</CardTitle><CardDescription>Click a head to inspect its ledger.</CardDescription></div>
                <Badge variant={tbTotals.balanced ? "success" : "danger"}>{tbTotals.balanced ? "Balanced (Dr = Cr)" : "Variance"}</Badge>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-y text-slate-600">
                    <tr><th className="px-3 py-2">Code / Account</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {coaRows.map((c) => (
                      <tr key={c.id} onClick={() => setSelectedCoaCode(c.code)} className={cn("hover:bg-blue-50/50 cursor-pointer", selectedCoaCode === c.code && "bg-blue-50")}>
                        <td className="px-3 py-2"><span className="font-mono text-slate-500 mr-1.5">{c.code}</span><strong className="text-slate-900">{c.name}</strong></td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatINR(c.debit)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatINR(c.credit)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-bold">
                      <td className="px-3 py-2">TOTAL</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(tbTotals.debit)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(tbTotals.credit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-1.5"><BookOpen className="h-4 w-4" /> {selectedCoaCode ? `Ledger Statement (${selectedCoaCode})` : "Account Ledger Statement"}</CardTitle>
                <CardDescription>{selectedCoaCode ? `Chronological double-entry statement for ${fyLabel}.` : "Click any account row in Trial Balance to view its statement."}</CardDescription>
              </CardHeader>
              {ledgerStatement.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No posted journal entries for the selected account and period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-y text-slate-600">
                      <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Voucher / Narration</th><th className="px-3 py-2 text-right">Dr</th><th className="px-3 py-2 text-right">Cr</th><th className="px-3 py-2 text-right">Bal</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ledgerStatement.map((l, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 whitespace-nowrap">{l.date}</td>
                          <td className="px-3 py-2"><span className="font-mono text-blue-700">{l.voucherNo}</span> · {l.narration}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{l.debit ? formatINR(l.debit) : "—"}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{l.credit ? formatINR(l.credit) : "—"}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold">{formatINR(l.runningBalance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      <AddEditBankModal
        open={bankModal.open}
        onClose={() => setBankModal((m) => ({ ...m, open: false }))}
        mode={bankModal.mode}
        collegeId={bankModal.collegeId}
        collegeName={bankModal.collegeName}
        isTrustHq={bankModal.isTrustHq}
        bookToEdit={bankModal.book}
        colleges={allCollegesList}
        onSaved={refreshAll}
      />
      <IssueCashModal
        open={issueModal.open}
        onClose={() => setIssueModal({ open: false, targetCollegeId: "" })}
        defaultTargetCollegeId={issueModal.targetCollegeId}
        colleges={allCollegesList}
        allBooks={allBooks}
        workers={workers}
        onIssued={async (createdId) => {
          await refreshAll();
          if (createdId) {
            toast.success("Cash Issue Slip PDF ready in Tab 2!");
          }
        }}
      />
      <SettleCashIssueModal
        issue={settleIssue}
        allBooks={allBooks}
        onClose={() => setSettleIssue(null)}
        onSaved={refreshAll}
      />
      <RecordVoucherModal
        open={voucherModal.open}
        onClose={() => setVoucherModal((m) => ({ ...m, open: false }))}
        defaultDirection={voucherModal.direction}
        allBooks={allBooks}
        categories={categories}
        onSaved={refreshAll}
      />
      <ContraTransferModal
        open={contraOpen}
        onClose={() => setContraOpen(false)}
        allBooks={allBooks}
        onSaved={refreshAll}
      />
      <PassbookDrawer book={passbookBook} fyLabel={fyLabel} onClose={() => setPassbookBook(null)} />
    </div>
  );
}
