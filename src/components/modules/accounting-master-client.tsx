"use client";

import * as React from "react";
import {
  BookOpen,
  Calendar,
  CreditCard,
  FileText,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { AcademicCascadeSelector } from "@/components/shared/AcademicCascadeSelector";
import { EntityMappingPanel } from "@/components/modules/accounting-master-entity-mapping";
import { cn } from "@/lib/utils";

type TabId = "coa" | "ledgers" | "vouchers" | "periods" | "modes" | "settings" | "entity-mapping";

interface CoaRow {
  id: string;
  code: string;
  name: string;
  group: "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE" | "TRUST_FUND";
  accountType: string;
  parentAccountId: string | null;
  collegeId: string | null;
  openingBalance: string;
  openingDrCr: string;
  accountBookId: string | null;
  allowManualPosting: boolean;
  isSystem: boolean;
  isActive: boolean;
  college?: { id: string; name: string; code: string } | null;
  parentAccount?: { id: string; code: string; name: string } | null;
}

interface VoucherTypeRow {
  id: string;
  code: string;
  name: string;
  prefix: string;
  requiresApproval: boolean;
  isSystem: boolean;
  isActive: boolean;
}

interface FyRow {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isLocked: boolean;
}

interface PeriodLockRow {
  id: string;
  collegeId: string | null;
  financialYearId: string;
  periodMonth: string;
  isLocked: boolean;
  remarks: string | null;
}

interface CostCentreRow {
  id: string;
  code: string;
  name: string;
  collegeId: string | null;
  centreType: string;
  isActive: boolean;
}

interface PaymentModeRow {
  id: string;
  code: string;
  name: string;
  defaultAccountBookId: string | null;
  requiresReference: boolean;
  isActive: boolean;
}

export function AccountingMasterClient() {
  const [tab, setTab] = React.useState<TabId>("coa");
  const [loading, setLoading] = React.useState(true);
  const [accounts, setAccounts] = React.useState<CoaRow[]>([]);
  const [accountBooks, setAccountBooks] = React.useState<
    Array<{ id: string; name: string; bookType: string; college?: { code: string } | null }>
  >([]);
  const [financialYears, setFinancialYears] = React.useState<FyRow[]>([]);
  const [periodLocks, setPeriodLocks] = React.useState<PeriodLockRow[]>([]);
  const [voucherTypes, setVoucherTypes] = React.useState<VoucherTypeRow[]>([]);
  const [costCentres, setCostCentres] = React.useState<CostCentreRow[]>([]);
  const [paymentModes, setPaymentModes] = React.useState<PaymentModeRow[]>([]);
  const [settingsForm, setSettingsForm] = React.useState({
    openingBalanceAsOf: "",
    enforceMakerChecker: false,
    requireCostCentre: false,
    defaultReceivableCode: "1100",
    defaultAdvanceCode: "2020",
    defaultFeeIncomeCode: "3001",
    defaultDiscountCode: "4010",
    defaultInterEntityCode: "1150",
    defaultOpeningEquity: "2090",
  });

  // Modals / Inline Forms
  const [coaModal, setCoaModal] = React.useState(false);
  const [coaForm, setCoaForm] = React.useState({
    id: "",
    code: "",
    name: "",
    group: "EXPENSE" as CoaRow["group"],
    accountType: "LEDGER" as "GROUP" | "LEDGER",
    parentAccountId: "",
    collegeId: "",
    openingBalance: "0",
    openingDrCr: "DR" as "DR" | "CR",
    allowManualPosting: true,
    isActive: true,
  });
  const [saving, setSaving] = React.useState(false);

  const [lockMonth, setLockMonth] = React.useState(() => new Date().toISOString().slice(0, 7));
  const [lockCollegeId, setLockCollegeId] = React.useState("");

  const [ccForm, setCcForm] = React.useState({
    code: "",
    name: "",
    collegeId: "",
    centreType: "COLLEGE" as "ORGANIZATION" | "COLLEGE" | "CAMPUS" | "DEPARTMENT",
  });
  const [backfillLoading, setBackfillLoading] = React.useState(false);
  const [backfillReport, setBackfillReport] = React.useState<{
    dryRun: boolean;
    openingBalanceAsOf: string | null;
    totals: Record<string, number>;
    reconciliation: {
      totalPostedDebit: number;
      totalPostedCredit: number;
      debitCreditDiff: number;
      accountBooks: Array<{
        id: string;
        name: string;
        collegeCode: string;
        legacyBalance: number;
        coaBalance: number;
        variance: number;
      }>;
    };
    errors: string[];
  } | null>(null);

  async function runBackfill(dryRun: boolean) {
    if (
      !dryRun &&
      !confirm(
        "Execute idempotent Historical Accounting Backfill? Existing linked vouchers will not be duplicated."
      )
    ) {
      return;
    }
    setBackfillLoading(true);
    try {
      const res = await fetch("/api/v1/accounting-master/backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun, confirmExecute: !dryRun }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Backfill request failed.");
      setBackfillReport(json);
      toast.success(
        dryRun
          ? `Dry-Run complete: ${json.totals?.toCreate ?? 0} voucher(s) ready to backfill.`
          : `Backfill executed: ${json.totals?.created ?? 0} voucher(s) posted.`
      );
    } finally {
      setBackfillLoading(false);
    }
  }

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/accounting-master", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return void toast.error(json.error || "Failed to load Accounting Master.");
      setAccounts(json.accounts || []);
      setAccountBooks(json.accountBooks || []);
      setFinancialYears(json.financialYears || []);
      setPeriodLocks(json.periodLocks || []);
      setVoucherTypes(json.voucherTypes || []);
      setCostCentres(json.costCentres || []);
      setPaymentModes(json.paymentModes || []);
      if (json.settings) {
        setSettingsForm({
          openingBalanceAsOf: json.settings.openingBalanceAsOf
            ? String(json.settings.openingBalanceAsOf).slice(0, 10)
            : "",
          enforceMakerChecker: Boolean(json.settings.enforceMakerChecker),
          requireCostCentre: Boolean(json.settings.requireCostCentre),
          defaultReceivableCode: json.settings.defaultReceivableCode || "1100",
          defaultAdvanceCode: json.settings.defaultAdvanceCode || "2020",
          defaultFeeIncomeCode: json.settings.defaultFeeIncomeCode || "3001",
          defaultDiscountCode: json.settings.defaultDiscountCode || "4010",
          defaultInterEntityCode: json.settings.defaultInterEntityCode || "1150",
          defaultOpeningEquity: json.settings.defaultOpeningEquity || "2090",
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function postMasterAction(payload: Record<string, unknown>, okMsg: string) {
    setSaving(true);
    try {
      const res = await fetch("/api/v1/accounting-master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Action failed.");
      toast.success(okMsg);
      await loadAll();
      return true;
    } finally {
      setSaving(false);
    }
  }

  const groupAccounts = accounts.filter((a) => a.accountType === "GROUP");
  const ledgerAccounts = accounts.filter((a) => a.accountType !== "GROUP");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Accounting Master</h1>
          <p className="text-xs text-slate-500">
            Configure Chart of Accounts, Ledgers, Voucher Types, Financial Years, Period Locks &amp; Cost Centres once in Master.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setCoaForm({
                id: "",
                code: "",
                name: "",
                group: "EXPENSE",
                accountType: "LEDGER",
                parentAccountId: "",
                collegeId: "",
                openingBalance: "0",
                openingDrCr: "DR",
                allowManualPosting: true,
                isActive: true,
              });
              setCoaModal(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add Ledger / Group
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "coa", label: "1. Chart of Accounts", icon: Layers },
            { id: "ledgers", label: "2. Ledger Master & Books", icon: BookOpen },
            { id: "vouchers", label: "3. Voucher Types", icon: FileText },
            { id: "periods", label: "4. FY & Period Locks", icon: Calendar },
            { id: "modes", label: "5. Payment Modes & Cost Centres", icon: CreditCard },
            { id: "settings", label: "6. Accounting Settings", icon: Settings },
            { id: "entity-mapping", label: "7. Colleges & Agents Mapping", icon: Layers },
          ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer",
                tab === t.id
                  ? "bg-blue-900 text-white"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 7: Colleges & Agents Mapping */}
      {tab === "entity-mapping" && <EntityMappingPanel onCreatedLedger={() => void loadAll()} />}

      {/* TAB 1: Chart of Accounts */}
      {tab === "coa" && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(["ASSET", "LIABILITY", "TRUST_FUND", "INCOME", "EXPENSE"] as const).map((grp) => {
              const rows = accounts.filter((a) => a.group === grp);
              return (
                <div key={grp} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-800">{grp.replace("_", " ")}</p>
                    <Badge variant="info">{rows.length}</Badge>
                  </div>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {rows.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className={cn("truncate", a.accountType === "GROUP" ? "font-bold text-blue-900" : "font-medium text-slate-800")}>
                            <span className="font-mono text-[11px] text-slate-500 mr-1.5">{a.code}</span>
                            {a.name}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {a.accountType} {a.isSystem ? "· System" : ""} {a.college ? `· ${a.college.code}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCoaForm({
                              id: a.id,
                              code: a.code,
                              name: a.name,
                              group: a.group,
                              accountType: a.accountType === "GROUP" ? "GROUP" : "LEDGER",
                              parentAccountId: a.parentAccountId || "",
                              collegeId: a.collegeId || "",
                              openingBalance: a.openingBalance,
                              openingDrCr: a.openingDrCr === "CR" ? "CR" : "DR",
                              allowManualPosting: a.allowManualPosting,
                              isActive: a.isActive,
                            });
                            setCoaModal(true);
                          }}
                          className="text-[10px] font-semibold text-blue-700 hover:underline shrink-0 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* TAB 2: Ledger Master & AccountBook Links */}
      {tab === "ledgers" && (
        <Card className="p-5 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Ledger Name</th>
                <th className="px-3 py-2">Group</th>
                <th className="px-3 py-2">Scope / Book Link</th>
                <th className="px-3 py-2 text-right">Opening Balance</th>
                <th className="px-3 py-2 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledgerAccounts.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono font-bold text-blue-900">{a.code}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{a.name}</td>
                  <td className="px-3 py-2">{a.group}</td>
                  <td className="px-3 py-2">
                    {a.accountBookId ? (
                      <Badge variant="success">Linked AccountBook</Badge>
                    ) : a.college ? (
                      a.college.code
                    ) : (
                      "Global / HQ"
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    ₹{Number(a.openingBalance).toLocaleString("en-IN")} {a.openingDrCr}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <Badge variant={a.isActive ? "success" : "danger"}>
                      {a.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 3: Voucher Types */}
      {tab === "vouchers" && (
        <Card className="p-5 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Voucher Name</th>
                <th className="px-3 py-2">Prefix</th>
                <th className="px-3 py-2 text-center">Maker-Checker Approval</th>
                <th className="px-3 py-2 text-right">Toggle Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {voucherTypes.map((vt) => (
                <tr key={vt.id}>
                  <td className="px-3 py-2 font-mono font-bold text-blue-900">{vt.code}</td>
                  <td className="px-3 py-2 font-semibold">{vt.name}</td>
                  <td className="px-3 py-2 font-mono">{vt.prefix}</td>
                  <td className="px-3 py-2 text-center">
                    <Badge variant={vt.requiresApproval ? "warning" : "muted"}>
                      {vt.requiresApproval ? "Required" : "Direct Post"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() =>
                        postMasterAction(
                          {
                            action: "UPDATE_VOUCHER_TYPE",
                            id: vt.id,
                            name: vt.name,
                            prefix: vt.prefix,
                            requiresApproval: !vt.requiresApproval,
                            isActive: vt.isActive,
                          },
                          `Updated ${vt.code} approval rule`
                        )
                      }
                    >
                      {vt.requiresApproval ? "Disable Approval" : "Require Approval"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 4: Financial Years & Period Locks */}
      {tab === "periods" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Financial Years (1 April – 31 March)</h3>
            <div className="space-y-2">
              {financialYears.map((fy) => (
                <div key={fy.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{fy.name}</p>
                    <p className="text-slate-500">
                      {fy.startDate.slice(0, 10)} → {fy.endDate.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {fy.isCurrent && <Badge variant="success">Current FY</Badge>}
                    <Badge variant={fy.isLocked ? "danger" : "muted"}>
                      {fy.isLocked ? "Locked" : "Open"}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Month-End Period Lock Control</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <Label>Period Month (YYYY-MM)</Label>
                <Input type="month" value={lockMonth} onChange={(e) => setLockMonth(e.target.value)} className="mt-1" />
              </div>
              <AcademicCascadeSelector
                showCollege
                showCourse={false}
                allowAllOption
                value={{ collegeId: lockCollegeId || "ALL" }}
                onChange={(next) => setLockCollegeId(next.collegeId === "ALL" ? "" : next.collegeId)}
                gridClassName="grid grid-cols-1"
              />
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={saving || !financialYears[0]}
                onClick={() =>
                  postMasterAction(
                    {
                      action: "TOGGLE_PERIOD_LOCK",
                      financialYearId: (financialYears.find((f) => f.isCurrent) ?? financialYears[0]).id,
                      collegeId: lockCollegeId || null,
                      periodMonth: lockMonth,
                      isLocked: true,
                    },
                    `Locked ${lockMonth}`
                  )
                }
              >
                <Lock className="h-3.5 w-3.5" /> Lock Period
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={saving || !financialYears[0]}
                onClick={() =>
                  postMasterAction(
                    {
                      action: "TOGGLE_PERIOD_LOCK",
                      financialYearId: (financialYears.find((f) => f.isCurrent) ?? financialYears[0]).id,
                      collegeId: lockCollegeId || null,
                      periodMonth: lockMonth,
                      isLocked: false,
                    },
                    `Unlocked ${lockMonth}`
                  )
                }
              >
                <Unlock className="h-3.5 w-3.5" /> Unlock Period
              </Button>
            </div>
            <div className="space-y-1.5 pt-2">
              {periodLocks.map((pl) => (
                <div key={pl.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 text-xs">
                  <span className="font-mono font-semibold">{pl.periodMonth}</span>
                  <Badge variant={pl.isLocked ? "danger" : "success"}>
                    {pl.isLocked ? "LOCKED" : "OPEN"}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 5: Payment Modes & Cost Centres */}
      {tab === "modes" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Payment Mode Master</h3>
            <div className="space-y-2">
              {paymentModes.map((pm) => (
                <div key={pm.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{pm.name} ({pm.code})</p>
                    <p className="text-slate-500">UTR/Ref Required: {pm.requiresReference ? "Yes" : "No"}</p>
                  </div>
                  <Select
                    value={pm.defaultAccountBookId || ""}
                    onChange={(e) =>
                      postMasterAction(
                        {
                          action: "UPSERT_PAYMENT_MODE",
                          id: pm.id,
                          code: pm.code,
                          name: pm.name,
                          defaultAccountBookId: e.target.value || null,
                          requiresReference: pm.requiresReference,
                          isActive: pm.isActive,
                        },
                        `Updated default book for ${pm.code}`
                      )
                    }
                    className="w-48 h-8 text-xs"
                  >
                    <option value="">No Default Book</option>
                    {accountBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.college?.code ?? "HQ"})
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Cost Centres (Org / College / Campus)</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Input
                placeholder="Code (e.g. DEPT-NUR)"
                value={ccForm.code}
                onChange={(e) => setCcForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              />
              <Input
                placeholder="Cost Centre Name"
                value={ccForm.name}
                onChange={(e) => setCcForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <Button
              size="sm"
              disabled={saving || !ccForm.code || !ccForm.name}
              onClick={async () => {
                const ok = await postMasterAction(
                  { action: "UPSERT_COST_CENTRE", ...ccForm, collegeId: ccForm.collegeId || null },
                  "Cost Centre added"
                );
                if (ok) setCcForm({ code: "", name: "", collegeId: "", centreType: "COLLEGE" });
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Add Cost Centre
            </Button>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {costCentres.map((cc) => (
                <div key={cc.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 text-xs">
                  <span>
                    <strong className="font-mono text-blue-900 mr-1.5">{cc.code}</strong>
                    {cc.name}
                  </span>
                  <Badge variant="muted">{cc.centreType}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 6: Accounting Settings & Historical Backfill */}
      {tab === "settings" && (
        <div className="space-y-5 max-w-4xl">
        <Card className="p-5 max-w-2xl space-y-4 text-xs">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <ShieldCheck className="h-4 w-4 text-blue-800" /> Global Accounting Rules &amp; Default System Ledgers
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Opening Balance Cut-Off Date</Label>
              <Input
                type="date"
                value={settingsForm.openingBalanceAsOf}
                onChange={(e) => setSettingsForm((s) => ({ ...s, openingBalanceAsOf: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Student Receivable Code</Label>
              <Input
                value={settingsForm.defaultReceivableCode}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultReceivableCode: e.target.value }))}
                className="mt-1 font-mono"
              />
            </div>
            <div>
              <Label>Student Advance Liability Code</Label>
              <Input
                value={settingsForm.defaultAdvanceCode}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultAdvanceCode: e.target.value }))}
                className="mt-1 font-mono"
              />
            </div>
            <div>
              <Label>Fee Income Code</Label>
              <Input
                value={settingsForm.defaultFeeIncomeCode}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultFeeIncomeCode: e.target.value }))}
                className="mt-1 font-mono"
              />
            </div>
            <div>
              <Label>Discount / Waiver Expense Code</Label>
              <Input
                value={settingsForm.defaultDiscountCode}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultDiscountCode: e.target.value }))}
                className="mt-1 font-mono"
              />
            </div>
            <div>
              <Label>Inter-Entity Clearing Code</Label>
              <Input
                value={settingsForm.defaultInterEntityCode}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultInterEntityCode: e.target.value }))}
                className="mt-1 font-mono"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-5 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.enforceMakerChecker}
                onChange={(e) => setSettingsForm((s) => ({ ...s, enforceMakerChecker: e.target.checked }))}
              />
              Enforce Maker ≠ Checker on Vouchers
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.requireCostCentre}
                onChange={(e) => setSettingsForm((s) => ({ ...s, requireCostCentre: e.target.checked }))}
              />
              Require Cost Centre on Expense Lines
            </label>
          </div>
          <Button
            size="sm"
            disabled={saving}
            onClick={() =>
              postMasterAction(
                { action: "UPDATE_SETTINGS", ...settingsForm, openingBalanceAsOf: settingsForm.openingBalanceAsOf || null },
                "Accounting settings saved"
              )
            }
          >
            Save Accounting Settings
          </Button>
        </Card>

        <Card className="p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Historical Backfill &amp; Reconciliation (Super Admin Only)
              </h3>
              <p className="text-[11px] text-slate-500">
                Run Dry-Run Preview first to inspect cut-off (`openingBalanceAsOf`), skipped Central Intake rows &amp; AccountBook variances.
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={backfillLoading} onClick={() => runBackfill(true)}>
                {backfillLoading ? "Scanning..." : "Run Dry-Run Preview"}
              </Button>
              <Button size="sm" disabled={backfillLoading} onClick={() => runBackfill(false)}>
                Execute Backfill
              </Button>
            </div>
          </div>

          {backfillReport && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant="info">{backfillReport.dryRun ? "DRY RUN" : "EXECUTED"}</Badge>
                <Badge variant="muted">Cut-Off: {backfillReport.openingBalanceAsOf || "None"}</Badge>
                <Badge variant="success">To Create: {backfillReport.totals.toCreate}</Badge>
                <Badge variant="success">Created: {backfillReport.totals.created}</Badge>
                <Badge variant="muted">Already Linked: {backfillReport.totals.alreadyLinked}</Badge>
                <Badge variant="warning">Pre-Cutoff Skipped: {backfillReport.totals.preCutoffSkipped}</Badge>
                <Badge variant="warning">Central Intake Skipped: {backfillReport.totals.centralIntakeSkipped}</Badge>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex flex-wrap gap-4 font-mono">
                <span>Posted Debits: ₹{backfillReport.reconciliation.totalPostedDebit.toLocaleString("en-IN")}</span>
                <span>Posted Credits: ₹{backfillReport.reconciliation.totalPostedCredit.toLocaleString("en-IN")}</span>
                <span className={backfillReport.reconciliation.debitCreditDiff === 0 ? "text-emerald-700 font-bold" : "text-red-600 font-bold"}>
                  Diff: ₹{backfillReport.reconciliation.debitCreditDiff.toFixed(2)}
                </span>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-1.5">AccountBook</th>
                      <th className="px-2.5 py-1.5 text-right">Legacy Balance</th>
                      <th className="px-2.5 py-1.5 text-right">COA Balance</th>
                      <th className="px-2.5 py-1.5 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {backfillReport.reconciliation.accountBooks.map((ab) => (
                      <tr key={ab.id}>
                        <td className="px-2.5 py-1.5 font-medium">{ab.name} ({ab.collegeCode})</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">₹{ab.legacyBalance.toLocaleString("en-IN")}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">₹{ab.coaBalance.toLocaleString("en-IN")}</td>
                        <td className={`px-2.5 py-1.5 text-right font-mono font-bold ${ab.variance === 0 ? "text-emerald-700" : "text-amber-700"}`}>
                          ₹{ab.variance.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>
        </div>
      )}

      {/* Modal: Add/Edit COA Account */}
      <Modal open={coaModal} onClose={() => setCoaModal(false)} title={coaForm.id ? "Edit COA Account" : "Add COA Ledger / Group"}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await postMasterAction(
              {
                action: "UPSERT_ACCOUNT",
                ...coaForm,
                id: coaForm.id || undefined,
                openingBalance: Number(coaForm.openingBalance || 0),
                parentAccountId: coaForm.parentAccountId || null,
                collegeId: coaForm.collegeId || null,
              },
              coaForm.id ? "Account updated" : "Account created"
            );
            if (ok) setCoaModal(false);
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Code *</Label>
              <Input
                value={coaForm.code}
                onChange={(e) => setCoaForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                required
              />
            </div>
            <div>
              <Label>Group *</Label>
              <Select
                value={coaForm.group}
                onChange={(e) => setCoaForm((f) => ({ ...f, group: e.target.value as CoaRow["group"] }))}
              >
                <option value="ASSET">ASSET</option>
                <option value="LIABILITY">LIABILITY</option>
                <option value="TRUST_FUND">TRUST_FUND</option>
                <option value="INCOME">INCOME</option>
                <option value="EXPENSE">EXPENSE</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Account Name *</Label>
            <Input
              value={coaForm.name}
              onChange={(e) => setCoaForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Type</Label>
              <Select
                value={coaForm.accountType}
                onChange={(e) => setCoaForm((f) => ({ ...f, accountType: e.target.value as "GROUP" | "LEDGER" }))}
              >
                <option value="LEDGER">LEDGER</option>
                <option value="GROUP">GROUP</option>
              </Select>
            </div>
            <div>
              <Label>Parent Group</Label>
              <Select
                value={coaForm.parentAccountId}
                onChange={(e) => setCoaForm((f) => ({ ...f, parentAccountId: e.target.value }))}
              >
                <option value="">None (Root)</option>
                {groupAccounts.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code} — {g.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Opening Balance (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={coaForm.openingBalance}
                onChange={(e) => setCoaForm((f) => ({ ...f, openingBalance: e.target.value }))}
              />
            </div>
            <div>
              <Label>Dr / Cr</Label>
              <Select
                value={coaForm.openingDrCr}
                onChange={(e) => setCoaForm((f) => ({ ...f, openingDrCr: e.target.value as "DR" | "CR" }))}
              >
                <option value="DR">DR</option>
                <option value="CR">CR</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCoaModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Account"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
