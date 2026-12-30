"use client";

import * as React from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lock,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { CollegeAccountSelector } from "@/components/shared/CollegeAccountSelector";
import { EmptyState, ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { getIstDateKey } from "@/lib/ist-date";
import { formatINR } from "@/lib/utils";

interface WalletRow {
  id: string;
  name: string;
  collegeId: string | null;
  openingFloat: number;
  currentBalance: number;
  billMandatoryAbove: number;
  college: { name: string; code: string } | null;
}

interface PettyTxnRow {
  id: string;
  voucherNo: string;
  txnDate: string;
  txnType: string;
  category: string;
  partyName: string;
  amount: number;
  mode: string;
  billNo: string | null;
  remarks: string | null;
  billStorageKey: string | null;
  billOriginalName: string | null;
  status: string;
}

interface ClosingRow {
  id: string;
  closingDate: string;
  expectedCash: number;
  physicalCash: number;
  difference: number;
  totalSpentCash: number;
  totalSpentUpi: number;
  status: string;
  remarks: string | null;
  wallet?: { id: string; name: string };
  college?: { name: string; code: string } | null;
  transactions?: PettyTxnRow[];
}

export function DayBookClient({
  isSuperAdmin,
  canWrite,
  canVerify,
  accountBooks,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
  canVerify: boolean;
  role: string;
  accountBooks: Array<{ id: string; name: string; bookType: string; label: string }>;
}) {
  const [date, setDate] = React.useState(getIstDateKey());
  const [wallets, setWallets] = React.useState<WalletRow[]>([]);
  const [walletId, setWalletId] = React.useState("");
  const [activeWallet, setActiveWallet] = React.useState<WalletRow | null>(null);
  const [categories, setCategories] = React.useState<string[]>([]);
  const [kpis, setKpis] = React.useState({
    openingCashFloat: 0,
    spentToday: 0,
    currentPettyCashInHand: 0,
    pendingVerificationBills: 0,
  });
  const [txns, setTxns] = React.useState<PettyTxnRow[]>([]);
  const [closing, setClosing] = React.useState<ClosingRow | null>(null);
  const [pendingClosings, setPendingClosings] = React.useState<ClosingRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Add Expense modal
  const [expModal, setExpModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [category, setCategory] = React.useState("Stationery & Printing");
  const [partyName, setPartyName] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [mode, setMode] = React.useState<"PETTY_CASH" | "OFFICE_UPI">("PETTY_CASH");
  const [billNo, setBillNo] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [billFile, setBillFile] = React.useState<File | null>(null);

  // Closing Denomination Modal
  const [closeModal, setCloseModal] = React.useState(false);
  const [denoms, setDenoms] = React.useState({
    d500: "0", d200: "0", d100: "0", d50: "0", d20: "0", d10: "0", coins: "0",
  });
  const [closeRemarks, setCloseRemarks] = React.useState("");

  // Float Modal (Accountant / Super Admin)
  const [floatModal, setFloatModal] = React.useState(false);
  const [floatBookId, setFloatBookId] = React.useState(accountBooks[0]?.id ?? "");
  const [floatAmount, setFloatAmount] = React.useState("");
  const [floatRemarks, setFloatRemarks] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ date, ...(walletId ? { walletId } : {}) });
      const res = await fetch(`/api/day-book?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load Day Book");
      setWallets(json.wallets ?? []);
      setActiveWallet(json.activeWallet ?? null);
      if (!walletId && json.activeWallet?.id) setWalletId(json.activeWallet.id);
      setCategories(json.categories ?? []);
      setKpis(json.kpis ?? { openingCashFloat: 0, spentToday: 0, currentPettyCashInHand: 0, pendingVerificationBills: 0 });
      setTxns(json.transactions ?? []);
      setClosing(json.closing ?? null);
      setPendingClosings(json.pendingClosings ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [date, walletId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const countedCash =
    Number(denoms.d500 || 0) * 500 +
    Number(denoms.d200 || 0) * 200 +
    Number(denoms.d100 || 0) * 100 +
    Number(denoms.d50 || 0) * 50 +
    Number(denoms.d20 || 0) * 20 +
    Number(denoms.d10 || 0) * 10 +
    Number(denoms.coins || 0);
  const expectedCash = kpis.currentPettyCashInHand;
  const diff = Math.round((countedCash - expectedCash) * 100) / 100;

  const dayLocked =
    !isSuperAdmin &&
    (closing?.status === "SUBMITTED" || closing?.status === "VERIFIED");

  async function saveExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWallet) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("walletId", activeWallet.id);
      fd.set("txnDate", date);
      fd.set("category", category);
      fd.set("partyName", partyName.trim());
      fd.set("amount", amount);
      fd.set("mode", mode);
      fd.set("billNo", billNo.trim());
      fd.set("remarks", remarks.trim());
      if (billFile) fd.set("bill", billFile);

      const res = await fetch("/api/day-book", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Failed to record expense"); return; }
      toast.success(json.message || "Petty cash expense saved!");
      setExpModal(false);
      setPartyName("");
      setAmount("");
      setBillNo("");
      setRemarks("");
      setBillFile(null);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitClosing(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWallet) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/day-book/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletId: activeWallet.id,
          date,
          denominations: {
            d500: Number(denoms.d500 || 0),
            d200: Number(denoms.d200 || 0),
            d100: Number(denoms.d100 || 0),
            d50: Number(denoms.d50 || 0),
            d20: Number(denoms.d20 || 0),
            d10: Number(denoms.d10 || 0),
            coins: Number(denoms.coins || 0),
          },
          remarks: closeRemarks.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Could not submit closing"); return; }
      toast.success(json.message || "Day Book closing submitted!");
      setCloseModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyAction(closingId: string, action: "VERIFY" | "RETURN" | "UNLOCK") {
    const remarksText =
      action === "VERIFY"
        ? "Verified by Accounts"
        : window.prompt(action === "RETURN" ? "Reason to return for clarification:" : "Reason to unlock closing:") ?? "";
    if ((action === "RETURN" || action === "UNLOCK") && !remarksText.trim()) return;

    const res = await fetch("/api/day-book/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closingId, action, remarks: remarksText }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(json.error || "Action failed"); return; }
    toast.success(json.message || "Updated!");
    load();
  }

  async function submitFloat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWallet) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/day-book/issue-float", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletId: activeWallet.id,
          sourceBookId: floatBookId,
          amount: Number(floatAmount),
          txnDate: date,
          remarks: floatRemarks.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Could not issue float"); return; }
      toast.success(json.message || "Petty cash float issued!");
      setFloatModal(false);
      setFloatAmount("");
      setFloatRemarks("");
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteVoucher(id: string, voucherNo: string) {
    if (!confirm(`Delete petty cash voucher ${voucherNo}?`)) return;
    const res = await fetch(`/api/day-book/voucher/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(json.error || "Could not delete voucher"); return; }
    toast.success(json.message || "Deleted.");
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Day Book &amp; Petty Cash
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Maker–Checker daily office expense register, bill receipts, denomination counter &amp; evening cash closing.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canVerify && accountBooks.length > 0 && (
            <Button variant="outline" onClick={() => setFloatModal(true)}>
              <Wallet className="h-4 w-4" /> Issue Petty Cash Float
            </Button>
          )}
          {canWrite && !dayLocked && (
            <>
              <Button variant="outline" onClick={() => setCloseModal(true)}>
                <ClipboardCheck className="h-4 w-4" /> Close &amp; Submit Day Book
              </Button>
              <Button onClick={() => setExpModal(true)}>
                <Plus className="h-4 w-4" /> Add Petty Cash Expense
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <Label>Office / College Petty Cash Wallet</Label>
          <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} {w.college ? `(${w.college.name})` : "(AMKA EduLink HQ)"}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Date (IST)</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {closing && (
          <Badge
            variant={
              closing.status === "VERIFIED"
                ? "success"
                : closing.status === "SUBMITTED"
                  ? "info"
                  : closing.status === "RETURNED"
                    ? "danger"
                    : "muted"
            }
            className="h-9 px-3 text-xs"
          >
            Day Status: {closing.status}
          </Badge>
        )}
      </Card>

      {/* 4 Petty Cash ONLY KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Opening Cash Float" value={formatINR(kpis.openingCashFloat)} hint="Imprest wallet limit" icon={<Wallet className="h-5 w-5" />} accent="blue" />
        <StatCard label="Spent Today" value={formatINR(kpis.spentToday)} hint="Petty cash + office UPI" icon={<FileText className="h-5 w-5" />} accent="amber" />
        <StatCard label="Current Cash in Hand" value={formatINR(kpis.currentPettyCashInHand)} hint="Live imprest balance" icon={<CheckCircle2 className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Pending Verification Bills" value={kpis.pendingVerificationBills} hint="Awaiting Accounts sign-off" icon={<Lock className="h-5 w-5" />} accent="indigo" />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* Accountant / Super Admin Verification Queue */}
      {canVerify && pendingClosings.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader>
            <CardTitle className="text-base">
              Pending Day Book Closings Verification ({pendingClosings.length})
            </CardTitle>
            <CardDescription>
              Inspect submitted bills &amp; denomination counts, then Verify &amp; Post to Main Accounts or Return.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingClosings.map((pc) => (
              <div key={pc.id} className="rounded-xl border border-amber-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="text-xs space-y-1">
                  <p className="font-bold text-slate-900 text-sm">
                    {pc.wallet?.name ?? "Petty Cash"} · {pc.closingDate}
                  </p>
                  <p className="text-slate-600">
                    Spent Cash: <strong>{formatINR(pc.totalSpentCash)}</strong> · Office UPI: <strong>{formatINR(pc.totalSpentUpi)}</strong> · Physical Cash: <strong>{formatINR(pc.physicalCash)}</strong>{" "}
                    (Diff:{" "}
                    <span className={pc.difference === 0 ? "text-emerald-700 font-bold" : "text-red-700 font-bold"}>
                      {formatINR(pc.difference)}
                    </span>
                    )
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => handleVerifyAction(pc.id, "VERIFY")}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Post to Accounts
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleVerifyAction(pc.id, "RETURN")}>
                    <RotateCcw className="h-3.5 w-3.5" /> Return
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Daily Entries Table */}
      <Card>
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Vouchers for {date} ({txns.length})
            </h2>
            <p className="text-xs text-slate-500">
              Bill upload is mandatory for expenses of ₹{activeWallet?.billMandatoryAbove ?? 500} and above.
            </p>
          </div>
          {isSuperAdmin && closing && (closing.status === "SUBMITTED" || closing.status === "VERIFIED") && (
            <Button size="sm" variant="outline" onClick={() => handleVerifyAction(closing.id, "UNLOCK")}>
              <Unlock className="h-3.5 w-3.5" /> Unlock Day Book
            </Button>
          )}
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : txns.length === 0 ? (
          <EmptyState
            title="No petty cash entries on this date"
            description="Click + Add Petty Cash Expense to record tea, stationery, courier, or utility bills."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Voucher</th>
                  <th className="px-4 py-3">Category &amp; Paid To</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {txns.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono font-semibold text-blue-700 whitespace-nowrap">
                      {t.voucherNo}
                      {t.billNo && <p className="text-[10px] text-slate-400">Bill: {t.billNo}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{t.category}</p>
                      <p className="text-slate-500">{t.partyName}{t.remarks ? ` · ${t.remarks}` : ""}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={t.txnType === "FLOAT_TOPUP" ? "success" : "muted"}>
                        {t.txnType === "FLOAT_TOPUP" ? "FLOAT IN" : t.mode.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className={`px-4 py-3 text-right tabular-nums font-bold ${t.txnType === "FLOAT_TOPUP" ? "text-emerald-700" : "text-slate-900"}`}>
                      {t.txnType === "FLOAT_TOPUP" ? "+" : "−"}{formatINR(t.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={t.status === "VERIFIED" ? "success" : t.status === "SUBMITTED" ? "info" : t.status === "RETURNED" ? "danger" : "default"}>
                        {t.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <a href={`/api/day-book/voucher/${t.id}`} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="outline">PDF</Button>
                        </a>
                        {t.billStorageKey && (
                          <a href={`/api/day-book/voucher/${t.id}?file=1`} target="_blank" rel="noopener noreferrer">
                            <Button size="sm" variant="outline" title="View uploaded bill">
                              <Paperclip className="h-3.5 w-3.5" />
                            </Button>
                          </a>
                        )}
                        {(isSuperAdmin || (canWrite && (t.status === "OPEN" || t.status === "RETURNED"))) &&
                          t.txnType === "EXPENSE" && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50"
                              onClick={() => deleteVoucher(t.id, t.voucherNo)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add Petty Cash Expense Modal */}
      <Modal open={expModal} onClose={() => setExpModal(false)} title="Add Petty Cash Expense">
        <form onSubmit={saveExpense} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Expense Category *</Label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)} required>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={mode} onChange={(e) => setMode(e.target.value as "PETTY_CASH" | "OFFICE_UPI")}>
                <option value="PETTY_CASH">Petty Cash</option>
                <option value="OFFICE_UPI">Office UPI</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Paid To (Vendor / Person) *</Label>
            <Input value={partyName} onChange={(e) => setPartyName(e.target.value)} placeholder="e.g. Sri Lakshmi Stationery" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Amount (INR) *</Label>
              <Input type="number" step="0.01" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div>
              <Label>Bill / Voucher No.</Label>
              <Input value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="Optional" />
            </div>
          </div>
          <div>
            <Label>
              Bill / Receipt Upload (JPG/PNG/PDF{Number(amount || 0) >= (activeWallet?.billMandatoryAbove ?? 500) && !isSuperAdmin ? " — MANDATORY" : ""})
            </Label>
            <Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setBillFile(e.target.files?.[0] ?? null)} />
          </div>
          <div>
            <Label>Remarks</Label>
            <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setExpModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Expense"}</Button>
          </div>
        </form>
      </Modal>

      {/* Evening Cash Closing Modal */}
      <Modal open={closeModal} onClose={() => setCloseModal(false)} title="Evening Cash Closing & Denomination Counter">
        <form onSubmit={submitClosing} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {(
              [
                ["d500", "₹500 Notes"],
                ["d200", "₹200 Notes"],
                ["d100", "₹100 Notes"],
                ["d50", "₹50 Notes"],
                ["d20", "₹20 Notes"],
                ["d10", "₹10 Notes"],
                ["coins", "Coins (₹ Total)"],
              ] as const
            ).map(([k, lbl]) => (
              <div key={k}>
                <Label>{lbl}</Label>
                <Input
                  type="number"
                  min={0}
                  value={denoms[k]}
                  onChange={(e) => setDenoms({ ...denoms, [k]: e.target.value })}
                />
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
            <div className="flex justify-between"><span>Expected Petty Cash in Hand:</span><strong>{formatINR(expectedCash)}</strong></div>
            <div className="flex justify-between"><span>Physical Cash Counted:</span><strong>{formatINR(countedCash)}</strong></div>
            <div className="flex justify-between border-t border-slate-200 pt-1">
              <span>Excess / Shortage:</span>
              <strong className={diff === 0 ? "text-emerald-700" : "text-red-700"}>{formatINR(diff)}</strong>
            </div>
          </div>
          <div>
            <Label>Closing Remarks</Label>
            <Textarea rows={2} value={closeRemarks} onChange={(e) => setCloseRemarks(e.target.value)} placeholder="Explain any shortage/excess if applicable" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCloseModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Submitting..." : "Submit Day Closing for Verification"}</Button>
          </div>
        </form>
      </Modal>

      {/* Issue Petty Cash Float Modal */}
      {canVerify && (
        <Modal open={floatModal} onClose={() => setFloatModal(false)} title="Issue Petty Cash Float / Imprest Top-Up">
          <form onSubmit={submitFloat} className="space-y-4">
            <div>
              <CollegeAccountSelector
                value={floatBookId}
                onChange={(id) => setFloatBookId(id)}
                label="From Main Cash / Bank Account"
                required
              />
            </div>
            <div>
              <Label>Amount (INR) *</Label>
              <Input type="number" min={1} step="0.01" value={floatAmount} onChange={(e) => setFloatAmount(e.target.value)} required />
            </div>
            <div>
              <Label>Remarks</Label>
              <Input value={floatRemarks} onChange={(e) => setFloatRemarks(e.target.value)} placeholder="e.g. Monthly office imprest float" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFloatModal(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Issuing..." : "Issue Float"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
