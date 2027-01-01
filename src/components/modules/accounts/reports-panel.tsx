"use client";

import * as React from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Landmark,
  RefreshCw,
  Scale,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { cn, formatINR } from "@/lib/utils";

type ReportSubTab =
  | "dashboard"
  | "trial-balance"
  | "general-ledger"
  | "financial-statements"
  | "student-aging"
  | "coa-brs";

interface FinancialYearOpt {
  id: string;
  code: string;
  name: string;
  isCurrent: boolean;
}

interface Props {
  scopeCollegeId: string;
  canWrite: boolean;
  canExport: boolean;
  initialSubTab?: ReportSubTab;
}

export function DoubleEntryReportsPanel({
  scopeCollegeId,
  canWrite,
  canExport,
  initialSubTab = "trial-balance",
}: Props) {
  const [subTab, setSubTab] = React.useState<ReportSubTab>(initialSubTab);
  const [financialYears, setFinancialYears] = React.useState<FinancialYearOpt[]>([]);
  const [financialYearId, setFinancialYearId] = React.useState<string>("");
  const [startDate, setStartDate] = React.useState<string>("");
  const [endDate, setEndDate] = React.useState<string>("");
  const [eliminateInterEntity, setEliminateInterEntity] = React.useState<boolean>(true);
  const [accountId, setAccountId] = React.useState<string>("");

  const [loading, setLoading] = React.useState<boolean>(false);
  const [dashboardData, setDashboardData] = React.useState<any>(null);
  const [tbData, setTbData] = React.useState<any>(null);
  const [glData, setGlData] = React.useState<any>(null);
  const [registersData, setRegistersData] = React.useState<any>(null);
  const [pnlData, setPnlData] = React.useState<any>(null);
  const [bsData, setBsData] = React.useState<any>(null);
  const [cfData, setCfData] = React.useState<any>(null);
  const [agingData, setAgingData] = React.useState<any>(null);

  // COA BRS state
  const [brsAccounts, setBrsAccounts] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [brsAccountId, setBrsAccountId] = React.useState<string>("");
  const [brsRows, setBrsRows] = React.useState<any[]>([]);
  const [brsSummary, setBrsSummary] = React.useState({
    bookBalance: 0,
    unclearedDeposits: 0,
    unclearedPayments: 0,
    reconciledBalance: 0,
  });
  const [statementBalanceInput, setStatementBalanceInput] = React.useState<string>("");
  const [csvMatches, setCsvMatches] = React.useState<string[]>([]);

  React.useEffect(() => {
    fetch("/api/v1/accounting-master?section=financial-years", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        const list = (res?.financialYears || []) as FinancialYearOpt[];
        setFinancialYears(list);
        const cur = list.find((f) => f.isCurrent) || list[0];
        if (cur) setFinancialYearId(cur.id);
      })
      .catch(() => {});
  }, []);

  const buildQs = React.useCallback(
    (type: string) => {
      const p = new URLSearchParams();
      p.set("type", type);
      if (scopeCollegeId && scopeCollegeId !== "CONSOLIDATED") {
        p.set("collegeId", scopeCollegeId);
      } else {
        p.set("collegeId", "CONSOLIDATED");
      }
      if (financialYearId) p.set("financialYearId", financialYearId);
      if (startDate) p.set("startDate", startDate);
      if (endDate) p.set("endDate", endDate);
      if (eliminateInterEntity) p.set("eliminateInterEntity", "true");
      if (accountId && type === "general-ledger") p.set("accountId", accountId);
      return p.toString();
    },
    [scopeCollegeId, financialYearId, startDate, endDate, eliminateInterEntity, accountId]
  );

  const loadBrs = React.useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ mode: "coa" });
      if (brsAccountId) p.set("accountId", brsAccountId);
      const res = await fetch(`/api/accounts/reconcile?${p.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to load COA BRS");
      setBrsAccounts(json.accounts || []);
      if (!brsAccountId && json.account?.id) setBrsAccountId(json.account.id);
      setBrsRows(json.data || []);
      setBrsSummary(
        json.summary || {
          bookBalance: 0,
          unclearedDeposits: 0,
          unclearedPayments: 0,
          reconciledBalance: 0,
        }
      );
    } catch (e: any) {
      toast.error(e?.message || "Could not load Bank Reconciliation");
    } finally {
      setLoading(false);
    }
  }, [brsAccountId]);

  const loadActiveReport = React.useCallback(async () => {
    if (subTab === "coa-brs") {
      await loadBrs();
      return;
    }
    setLoading(true);
    try {
      if (subTab === "dashboard") {
        const res = await fetch(`/api/v1/accounting-reports?${buildQs("dashboard")}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Failed to load dashboard");
        setDashboardData(json.data);
      } else if (subTab === "trial-balance") {
        const res = await fetch(`/api/v1/accounting-reports?${buildQs("trial-balance")}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Failed to load Trial Balance");
        setTbData(json.data);
      } else if (subTab === "general-ledger") {
        const [glRes, regRes] = await Promise.all([
          fetch(`/api/v1/accounting-reports?${buildQs("general-ledger")}`, { cache: "no-store" }),
          fetch(`/api/v1/accounting-reports?${buildQs("registers")}`, { cache: "no-store" }),
        ]);
        const glJson = await glRes.json();
        const regJson = await regRes.json();
        if (!glRes.ok) throw new Error(glJson?.error || "Failed to load General Ledger");
        setGlData(glJson.data);
        setRegistersData(regJson.data);
        if (!accountId && glJson.data?.selectedAccount?.id) {
          setAccountId(glJson.data.selectedAccount.id);
        }
      } else if (subTab === "financial-statements") {
        const [pnlRes, bsRes, cfRes] = await Promise.all([
          fetch(`/api/v1/accounting-reports?${buildQs("pnl")}`, { cache: "no-store" }),
          fetch(`/api/v1/accounting-reports?${buildQs("balance-sheet")}`, { cache: "no-store" }),
          fetch(`/api/v1/accounting-reports?${buildQs("cash-flow")}`, { cache: "no-store" }),
        ]);
        const [pnlJson, bsJson, cfJson] = await Promise.all([pnlRes.json(), bsRes.json(), cfRes.json()]);
        if (!pnlRes.ok) throw new Error(pnlJson?.error || "Failed to load Financial Statements");
        setPnlData(pnlJson.data);
        setBsData(bsJson.data);
        setCfData(cfJson.data);
      } else if (subTab === "student-aging") {
        const res = await fetch(`/api/v1/accounting-reports?${buildQs("student-aging")}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Failed to load Student Aging");
        setAgingData(json.data);
      }
    } catch (e: any) {
      toast.error(e?.message || "Failed to load report");
    } finally {
      setLoading(false);
    }
  }, [subTab, buildQs, loadBrs, accountId]);

  React.useEffect(() => {
    void loadActiveReport();
  }, [loadActiveReport]);

  const toggleCoaBrsLine = async (lineId: string, isReconciled: boolean) => {
    try {
      const res = await fetch("/api/accounts/reconcile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lineId,
          isReconciled,
          bankClearedDate: new Date().toISOString().slice(0, 10),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Update failed");
      }
      toast.success(isReconciled ? "Marked cleared in Bank" : "Marked uncleared");
      await loadBrs();
    } catch (e: any) {
      toast.error(e?.message || "BRS update failed");
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const matchedIds: string[] = [];

    for (const row of brsRows) {
      if (row.isReconciled) continue;
      const amtStr = Number(row.amount).toFixed(2);
      const amtPlain = String(Math.round(Number(row.amount)));
      const found = lines.some((csvLine) => csvLine.includes(amtStr) || csvLine.includes(amtPlain));
      if (found) matchedIds.push(row.lineId || row.id);
    }

    setCsvMatches(matchedIds);
    if (matchedIds.length === 0) {
      toast.info("No uncleared voucher lines matched the uploaded CSV amounts.");
    } else {
      toast.success(`Found ${matchedIds.length} matching uncleared bank line(s) in CSV.`);
    }
  };

  const applyCsvMatches = async () => {
    if (csvMatches.length === 0) return;
    try {
      const res = await fetch("/api/accounts/reconcile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lineIds: csvMatches,
          isReconciled: true,
          bankClearedDate: new Date().toISOString().slice(0, 10),
        }),
      });
      if (!res.ok) throw new Error("Batch reconciliation failed");
      toast.success(`Reconciled ${csvMatches.length} matched line(s).`);
      setCsvMatches([]);
      await loadBrs();
    } catch (err: any) {
      toast.error(err?.message || "Could not apply CSV matches");
    }
  };

  const exportType =
    subTab === "financial-statements"
      ? "balance-sheet"
      : subTab === "dashboard"
        ? "college-breakdown"
        : subTab === "coa-brs"
          ? "trial-balance"
          : subTab;

  return (
    <div className="space-y-4">
      {/* Shared Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label className="text-[11px]">Financial Year</Label>
              <Select
                value={financialYearId}
                onChange={(e) => setFinancialYearId(e.target.value)}
                className="mt-1 h-8 text-xs w-44"
              >
                <option value="">All Dates</option>
                {financialYears.map((fy) => (
                  <option key={fy.id} value={fy.id}>
                    {fy.name} {fy.isCurrent ? "(Current)" : ""}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="text-[11px]">Start Date</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 h-8 text-xs w-36"
              />
            </div>
            <div>
              <Label className="text-[11px]">End Date</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 h-8 text-xs w-36"
              />
            </div>
            {(!scopeCollegeId || scopeCollegeId === "CONSOLIDATED") && (
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 pb-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={eliminateInterEntity}
                  onChange={(e) => setEliminateInterEntity(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                Eliminate Inter-Entity
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void loadActiveReport()} disabled={loading}>
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
            </Button>
            {canExport && subTab !== "coa-brs" && (
              <>
                <a
                  href={`/api/v1/accounting-reports/export?${buildQs(exportType)}&format=pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Download className="h-3.5 w-3.5" /> Export PDF
                </a>
                <a
                  href={`/api/v1/accounting-reports/export?${buildQs(exportType)}&format=xlsx`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
                </a>
              </>
            )}
          </div>
        </div>

        {/* Report Sub-tabs */}
        <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-100">
          {(
            [
              ["dashboard", "Dashboard Overview"],
              ["trial-balance", "Trial Balance"],
              ["general-ledger", "General Ledger & Registers"],
              ["financial-statements", "P&L, Balance Sheet & Cash Flow"],
              ["student-aging", "Student Aging"],
              ["coa-brs", "Bank Reconciliation (COA BRS)"],
            ] as Array<[ReportSubTab, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition",
                subTab === k
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      {/* 1. DASHBOARD OVERVIEW */}
      {subTab === "dashboard" && dashboardData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="p-3.5">
              <p className="text-[11px] text-slate-500">Total Assets</p>
              <p className="text-lg font-bold text-slate-900 tabular-nums">{formatINR(dashboardData.kpis.totalAssets)}</p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-slate-500">Cash &amp; Bank Balance</p>
              <p className="text-lg font-bold text-blue-900 tabular-nums">{formatINR(dashboardData.kpis.cashAndBankBalance)}</p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-slate-500">Income / Surplus</p>
              <p className="text-lg font-bold text-emerald-700 tabular-nums">{formatINR(dashboardData.kpis.netSurplus)}</p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-slate-500">Trial Balance Status</p>
              <div className="mt-1">
                <Badge variant={dashboardData.kpis.isTrialBalanceBalanced ? "success" : "danger"}>
                  {dashboardData.kpis.isTrialBalanceBalanced ? "Dr = Cr Balanced ✓" : "Unbalanced"}
                </Badge>
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Institution Breakdown (Double-Entry)</CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Institution</th>
                    <th className="px-4 py-2.5 text-right">Income</th>
                    <th className="px-4 py-2.5 text-right">Expenses</th>
                    <th className="px-4 py-2.5 text-right">Net Surplus</th>
                    <th className="px-4 py-2.5 text-right">Cash &amp; Bank</th>
                    <th className="px-4 py-2.5 text-right">Receivable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(dashboardData.institutionBreakdown || []).map((r: any) => (
                    <tr key={r.collegeId}>
                      <td className="px-4 py-2 font-medium text-slate-900">
                        {r.collegeName} <span className="text-slate-400">({r.collegeCode})</span>
                      </td>
                      <td className="px-4 py-2 text-right text-emerald-700 tabular-nums">{formatINR(r.income)}</td>
                      <td className="px-4 py-2 text-right text-amber-700 tabular-nums">{formatINR(r.expenses)}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums">{formatINR(r.netSurplus)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatINR(r.cashAndBank)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatINR(r.studentReceivable)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* 2. TRIAL BALANCE */}
      {subTab === "trial-balance" && tbData && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2">
              <Scale className="h-4 w-4 text-blue-800" /> Trial Balance ({tbData.meta?.financialYearName})
            </CardTitle>
            <Badge variant={tbData.totals?.isClosingBalanced ? "success" : "danger"}>
              {tbData.totals?.isClosingBalanced ? "Balanced (Dr = Cr) ✓" : "Out of Balance"}
            </Badge>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Ledger Account</th>
                  <th className="px-4 py-2.5">Group</th>
                  <th className="px-4 py-2.5 text-right">Opening Dr</th>
                  <th className="px-4 py-2.5 text-right">Opening Cr</th>
                  <th className="px-4 py-2.5 text-right">Period Dr</th>
                  <th className="px-4 py-2.5 text-right">Period Cr</th>
                  <th className="px-4 py-2.5 text-right">Closing Dr</th>
                  <th className="px-4 py-2.5 text-right">Closing Cr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(tbData.rows || []).map((r: any) => (
                  <tr key={r.accountId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2 font-mono text-slate-600">{r.code}</td>
                    <td className="px-4 py-2 font-medium text-slate-900">{r.name}</td>
                    <td className="px-4 py-2"><Badge variant="muted">{r.group}</Badge></td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.openingDebit > 0 ? formatINR(r.openingDebit) : "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.openingCredit > 0 ? formatINR(r.openingCredit) : "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.periodDebit > 0 ? formatINR(r.periodDebit) : "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.periodCredit > 0 ? formatINR(r.periodCredit) : "—"}</td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">{r.closingDebit > 0 ? formatINR(r.closingDebit) : "—"}</td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">{r.closingCredit > 0 ? formatINR(r.closingCredit) : "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t">
                <tr>
                  <td colSpan={3} className="px-4 py-2.5">TOTAL</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(tbData.totals?.openingDebit ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(tbData.totals?.openingCredit ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(tbData.totals?.periodDebit ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(tbData.totals?.periodCredit ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(tbData.totals?.closingDebit ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(tbData.totals?.closingCredit ?? 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {/* 3. GENERAL LEDGER & REGISTERS */}
      {subTab === "general-ledger" && glData && (
        <div className="space-y-4">
          {registersData?.registers?.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {registersData.registers.map((reg: any) => (
                <Card key={reg.accountId} className="p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{reg.code} · {reg.name}</span>
                    <Badge variant="info">{reg.kind}</Badge>
                  </div>
                  <p className="text-base font-bold text-blue-900 mt-1 tabular-nums">{formatINR(reg.closingBalance)}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Receipts: {formatINR(reg.receiptsDebit)} · Payments: {formatINR(reg.paymentsCredit)}
                  </p>
                </Card>
              ))}
            </div>
          )}

          <Card>
            <div className="p-4 border-b flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Label className="text-xs">Ledger Account:</Label>
                <Select
                  value={accountId || glData.selectedAccount?.id || ""}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="h-8 text-xs w-72"
                >
                  {(glData.accounts || []).map((a: any) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name} ({a.group})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-3 text-xs">
                <span>Opening: <strong>{formatINR(glData.openingBalance?.amount ?? 0)} {glData.openingBalance?.drCr}</strong></span>
                <span>Closing: <strong className="text-blue-900">{formatINR(glData.closingBalance?.amount ?? 0)} {glData.closingBalance?.drCr}</strong></span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Voucher</th>
                    <th className="px-4 py-2.5">Narration</th>
                    <th className="px-4 py-2.5 text-right">Debit</th>
                    <th className="px-4 py-2.5 text-right">Credit</th>
                    <th className="px-4 py-2.5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(glData.entries || []).map((e: any) => (
                    <tr key={e.lineId}>
                      <td className="px-4 py-2 whitespace-nowrap">{e.voucherDate}</td>
                      <td className="px-4 py-2 font-mono text-blue-700">{e.voucherNo}</td>
                      <td className="px-4 py-2 text-slate-800">{e.narration}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{e.debit > 0 ? formatINR(e.debit) : "—"}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{e.credit > 0 ? formatINR(e.credit) : "—"}</td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums">
                        {formatINR(e.runningBalance)} {e.runningDrCr}
                      </td>
                    </tr>
                  ))}
                  {(!glData.entries || glData.entries.length === 0) && (
                    <tr><td colSpan={6} className="py-8 text-center text-slate-500">No posted journal lines for this account in the selected window.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* 4. FINANCIAL STATEMENTS (P&L, BALANCE SHEET, CASH FLOW) */}
      {subTab === "financial-statements" && pnlData && bsData && cfData && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <Card>
            <CardHeader><CardTitle className="text-sm">Income &amp; Expenditure (P&amp;L)</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="font-bold text-emerald-700 uppercase text-[10px] mb-1">Income</p>
                {(pnlData.income || []).map((r: any) => (
                  <div key={r.accountId} className="flex justify-between py-0.5">
                    <span>{r.code} · {r.name}</span>
                    <strong className="tabular-nums">{formatINR(r.amount)}</strong>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-1 mt-1 font-bold">
                  <span>Total Income</span>
                  <span>{formatINR(pnlData.totals.totalIncome)}</span>
                </div>
              </div>
              <div>
                <p className="font-bold text-amber-700 uppercase text-[10px] mb-1">Expenses</p>
                {(pnlData.expenses || []).map((r: any) => (
                  <div key={r.accountId} className="flex justify-between py-0.5">
                    <span>{r.code} · {r.name}</span>
                    <strong className="tabular-nums">{formatINR(r.amount)}</strong>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-1 mt-1 font-bold">
                  <span>Total Expenses</span>
                  <span>{formatINR(pnlData.totals.totalExpense)}</span>
                </div>
              </div>
              <div className="flex justify-between border-t-2 border-slate-200 pt-2 text-sm font-bold text-blue-900">
                <span>Net {pnlData.totals.status}</span>
                <span>{formatINR(pnlData.totals.netSurplus)}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-sm">Balance Sheet</CardTitle>
              <Badge variant={bsData.totals.isBalanced ? "success" : "danger"}>
                {bsData.totals.isBalanced ? "A = L+E ✓" : "Diff"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="font-bold text-blue-800 uppercase text-[10px] mb-1">Assets</p>
                {(bsData.assets || []).map((r: any) => (
                  <div key={r.accountId} className="flex justify-between py-0.5">
                    <span>{r.code} · {r.name}</span>
                    <strong className="tabular-nums">{formatINR(r.amount)}</strong>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-1 mt-1 font-bold">
                  <span>Total Assets</span>
                  <span>{formatINR(bsData.totals.totalAssets)}</span>
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-700 uppercase text-[10px] mb-1">Liabilities &amp; Equity</p>
                {[...(bsData.liabilities || []), ...(bsData.equity || [])].map((r: any) => (
                  <div key={r.accountId} className="flex justify-between py-0.5">
                    <span>{r.code} · {r.name}</span>
                    <strong className="tabular-nums">{formatINR(r.amount)}</strong>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-1 mt-1 font-bold">
                  <span>Total Liabilities &amp; Equity</span>
                  <span>{formatINR(bsData.totals.totalLiabilitiesAndEquity)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-sm">Cash Flow Statement</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between"><span>Operating Net:</span><strong className="tabular-nums">{formatINR(cfData.operating.net)}</strong></div>
              <div className="flex justify-between"><span>Investing Net:</span><strong className="tabular-nums">{formatINR(cfData.investing.net)}</strong></div>
              <div className="flex justify-between"><span>Financing Net:</span><strong className="tabular-nums">{formatINR(cfData.financing.net)}</strong></div>
              <div className="border-t pt-2 space-y-1">
                <div className="flex justify-between"><span>Opening Cash &amp; Bank:</span><strong className="tabular-nums">{formatINR(cfData.summary.openingCash)}</strong></div>
                <div className="flex justify-between"><span>Net Change:</span><strong className="tabular-nums">{formatINR(cfData.summary.netChangeInCash)}</strong></div>
                <div className="flex justify-between text-sm font-bold text-blue-900"><span>Closing Cash &amp; Bank:</span><span className="tabular-nums">{formatINR(cfData.summary.closingCash)}</span></div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 5. STUDENT AGING */}
      {subTab === "student-aging" && agingData && (
        <Card>
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm">Student Fee Outstanding Aging ({agingData.summary.studentCount} Students)</CardTitle>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="muted">0-30d: {formatINR(agingData.summary.bucket0to30)}</Badge>
              <Badge variant="info">31-60d: {formatINR(agingData.summary.bucket31to60)}</Badge>
              <Badge variant="warning">61-90d: {formatINR(agingData.summary.bucket61to90)}</Badge>
              <Badge variant="danger">90+d: {formatINR(agingData.summary.bucket90Plus)}</Badge>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Reg No</th>
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-4 py-2.5">College</th>
                  <th className="px-4 py-2.5 text-right">Total Fee</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5 text-right">Pending</th>
                  <th className="px-4 py-2.5">Bucket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(agingData.rows || []).slice(0, 100).map((r: any) => (
                  <tr key={r.studentId}>
                    <td className="px-4 py-2 font-mono">{r.registrationNo}</td>
                    <td className="px-4 py-2 font-medium text-slate-900">{r.fullName}</td>
                    <td className="px-4 py-2 text-slate-600">{r.collegeName}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatINR(r.totalFee)}</td>
                    <td className="px-4 py-2 text-right text-emerald-700 tabular-nums">{formatINR(r.paidFee)}</td>
                    <td className="px-4 py-2 text-right font-bold text-red-700 tabular-nums">{formatINR(r.pendingFee)}</td>
                    <td className="px-4 py-2"><Badge variant={r.bucket === "90+" ? "danger" : "warning"}>{r.bucket} days</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* 6. COA DOUBLE-ENTRY BRS */}
      {subTab === "coa-brs" && (
        <Card>
          <div className="p-4 border-b space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <Label className="text-xs">Bank / Cash COA Ledger</Label>
                  <Select
                    value={brsAccountId}
                    onChange={(e) => setBrsAccountId(e.target.value)}
                    className="mt-1 h-8 text-xs w-64"
                  >
                    {brsAccounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Bank Statement Balance (₹)</Label>
                  <Input
                    type="number"
                    placeholder="Optional comparison"
                    value={statementBalanceInput}
                    onChange={(e) => setStatementBalanceInput(e.target.value)}
                    className="mt-1 h-8 text-xs w-44"
                  />
                </div>
                {canWrite && (
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold cursor-pointer hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" /> CSV Statement Match
                    <input type="file" accept=".csv,.txt" className="hidden" onChange={handleCsvUpload} />
                  </label>
                )}
                {csvMatches.length > 0 && canWrite && (
                  <Button size="sm" onClick={() => void applyCsvMatches()}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark {csvMatches.length} Matched
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <div className="rounded-lg bg-slate-50 px-3 py-1.5 border">Book: <strong>{formatINR(brsSummary.bookBalance)}</strong></div>
                <div className="rounded-lg bg-amber-50 px-3 py-1.5 border border-amber-200">Uncleared Dep: <strong>{formatINR(brsSummary.unclearedDeposits)}</strong></div>
                <div className="rounded-lg bg-blue-50 px-3 py-1.5 border border-blue-200">Uncleared Pay: <strong>{formatINR(brsSummary.unclearedPayments)}</strong></div>
                <div className="rounded-lg bg-emerald-50 px-3 py-1.5 border border-emerald-200">Reconciled: <strong>{formatINR(brsSummary.reconciledBalance)}</strong></div>
                {statementBalanceInput !== "" && (
                  <div className="rounded-lg bg-indigo-50 px-3 py-1.5 border border-indigo-200">
                    Diff: <strong>{formatINR(Number(statementBalanceInput) - brsSummary.reconciledBalance)}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Cleared</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Voucher</th>
                  <th className="px-4 py-2.5">Particulars</th>
                  <th className="px-4 py-2.5">Cleared Date</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {brsRows.map((r) => (
                  <tr
                    key={r.id}
                    className={cn(
                      r.isReconciled ? "bg-emerald-50/40" : "",
                      csvMatches.includes(r.id) ? "bg-amber-50/60" : ""
                    )}
                  >
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={r.isReconciled}
                        disabled={!canWrite}
                        onChange={(e) => void toggleCoaBrsLine(r.id, e.target.checked)}
                        className="h-4 w-4 rounded cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">{r.txnDate}</td>
                    <td className="px-4 py-2 font-mono text-blue-700">{r.voucherNo}</td>
                    <td className="px-4 py-2 font-medium text-slate-900">{r.description}</td>
                    <td className="px-4 py-2 text-slate-500">{r.bankClearedDate || "Pending"}</td>
                    <td className={cn("px-4 py-2 text-right font-semibold tabular-nums", r.debit > 0 ? "text-emerald-700" : "text-slate-900")}>
                      {r.debit > 0 ? `+${formatINR(r.debit)}` : `-${formatINR(r.credit)}`}
                    </td>
                  </tr>
                ))}
                {brsRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      <Landmark className="h-5 w-5 mx-auto mb-1 text-slate-400" />
                      No posted journal lines for this Bank/Cash COA ledger yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
