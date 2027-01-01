"use client";

import * as React from "react";
import { CheckCircle2, Plus, RefreshCw, RotateCcw, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatDate, formatINR } from "@/lib/utils";

interface CoaOpt {
  id: string;
  code: string;
  name: string;
  group: string;
  accountType: string;
  isActive: boolean;
}

interface CostCentreOpt {
  id: string;
  code: string;
  name: string;
}

interface VoucherRow {
  id: string;
  voucherNo: string;
  voucherType: string;
  voucherDate: string;
  narration: string;
  status: string;
  totalDebit: string;
  totalCredit: string;
  isInterEntity: boolean;
  reversedByVoucherId: string | null;
  reversalOfVoucherId: string | null;
  college?: { id: string; name: string; code: string } | null;
  lines: Array<{
    id: string;
    debit: string;
    credit: string;
    lineNote: string | null;
    account: { id: string; code: string; name: string };
  }>;
}

export function VouchersPanel({
  canWrite,
  scopeCollegeId,
}: {
  canWrite: boolean;
  scopeCollegeId: string;
}) {
  const [loading, setLoading] = React.useState(true);
  const [vouchers, setVouchers] = React.useState<VoucherRow[]>([]);
  const [accounts, setAccounts] = React.useState<CoaOpt[]>([]);
  const [costCentres, setCostCentres] = React.useState<CostCentreOpt[]>([]);
  const [statusFilter, setStatusFilter] = React.useState("");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [voucherTypeCode, setVoucherTypeCode] = React.useState("JOURNAL");
  const [voucherDate, setVoucherDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = React.useState("");
  const [isInterEntity, setIsInterEntity] = React.useState(false);
  const [lines, setLines] = React.useState<
    Array<{ accountId: string; costCentreId: string; debit: string; credit: string; lineNote: string }>
  >([
    { accountId: "", costCentreId: "", debit: "", credit: "", lineNote: "" },
    { accountId: "", costCentreId: "", debit: "", credit: "", lineNote: "" },
  ]);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        ...(scopeCollegeId && scopeCollegeId !== "ALL" && scopeCollegeId !== "HQ"
          ? { collegeId: scopeCollegeId }
          : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const [vRes, mRes] = await Promise.all([
        fetch(`/api/v1/vouchers?${qs}`, { cache: "no-store" }),
        fetch("/api/v1/accounting-master", { cache: "no-store" }),
      ]);
      const vJson = await vRes.json().catch(() => ({}));
      const mJson = await mRes.json().catch(() => ({}));
      if (vRes.ok) setVouchers(vJson.data || []);
      if (mRes.ok) {
        setAccounts(
          (mJson.accounts || []).filter((a: CoaOpt) => a.isActive && a.accountType !== "GROUP")
        );
        setCostCentres(mJson.costCentres || []);
      }
    } finally {
      setLoading(false);
    }
  }, [scopeCollegeId, statusFilter]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const diff = Math.round((totalDebit - totalCredit) * 100) / 100;

  async function submitVoucher(e: React.FormEvent) {
    e.preventDefault();
    if (diff !== 0 || totalDebit <= 0) {
      return void toast.error("Total Debit must equal Total Credit and be greater than 0.");
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId:
            scopeCollegeId && scopeCollegeId !== "ALL" && scopeCollegeId !== "HQ"
              ? scopeCollegeId
              : null,
          voucherTypeCode,
          voucherDate,
          narration,
          isInterEntity,
          lines: lines.map((l) => ({
            accountId: l.accountId,
            costCentreId: l.costCentreId || null,
            debit: Number(l.debit || 0),
            credit: Number(l.credit || 0),
            lineNote: l.lineNote || null,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not post voucher.");
      toast.success(json.message || "Voucher saved!");
      setCreateOpen(false);
      setNarration("");
      setLines([
        { accountId: "", costCentreId: "", debit: "", credit: "", lineNote: "" },
        { accountId: "", costCentreId: "", debit: "", credit: "", lineNote: "" },
      ]);
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleAction(id: string, action: "approve" | "reject" | "reverse") {
    let body: Record<string, string> = {};
    if (action === "reject" || action === "reverse") {
      const reason = prompt(`Enter ${action} reason (min 3 chars):`);
      if (!reason || reason.trim().length < 3) return;
      body = { reason: reason.trim() };
    }
    const res = await fetch(`/api/v1/vouchers/${id}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || `Could not ${action} voucher.`);
    toast.success(json.message || `Voucher ${action}ed`);
    await loadData();
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Double-Entry Journal Vouchers &amp; Maker-Checker Approvals
          </h3>
          <p className="text-[11px] text-slate-500">
            Posted vouchers are immutable — corrections use Reversal Vouchers only.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 text-xs w-40"
          >
            <option value="">All Statuses</option>
            <option value="POSTED">POSTED</option>
            <option value="PENDING_APPROVAL">PENDING APPROVAL</option>
            <option value="REVERSED">REVERSED</option>
            <option value="REJECTED">REJECTED</option>
          </Select>
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          {canWrite && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New Double-Entry Voucher
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2">Voucher No.</th>
              <th className="px-3 py-2">Date / Type</th>
              <th className="px-3 py-2">Narration &amp; Lines</th>
              <th className="px-3 py-2 text-right">Amount (Dr = Cr)</th>
              <th className="px-3 py-2 text-center">Status</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {vouchers.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50/70">
                <td className="px-3 py-2 font-mono font-bold text-blue-900">
                  {v.voucherNo}
                  {v.college && <span className="block text-[10px] font-sans text-slate-500">{v.college.code}</span>}
                </td>
                <td className="px-3 py-2">
                  <p>{formatDate(v.voucherDate)}</p>
                  <span className="text-[10px] font-semibold text-slate-500">{v.voucherType}</span>
                </td>
                <td className="px-3 py-2 max-w-md">
                  <p className="font-medium text-slate-900">{v.narration}</p>
                  <div className="mt-1 space-y-0.5 text-[10px] text-slate-600">
                    {v.lines.map((l) => (
                      <p key={l.id}>
                        <span className="font-mono">{l.account.code}</span> {l.account.name}:{" "}
                        {Number(l.debit) > 0 ? `Dr ${formatINR(Number(l.debit))}` : `Cr ${formatINR(Number(l.credit))}`}
                      </p>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {formatINR(Number(v.totalDebit))}
                </td>
                <td className="px-3 py-2 text-center">
                  <Badge
                    variant={
                      v.status === "POSTED"
                        ? "success"
                        : v.status === "PENDING_APPROVAL"
                          ? "warning"
                          : v.status === "REVERSED" || v.status === "REJECTED"
                            ? "danger"
                            : "muted"
                    }
                  >
                    {v.status}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                  {canWrite && v.status === "PENDING_APPROVAL" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAction(v.id, "approve")}
                        className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction(v.id, "reject")}
                        className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 cursor-pointer"
                      >
                        <XCircle className="h-3 w-3" /> Reject
                      </button>
                    </>
                  )}
                  {canWrite && v.status === "POSTED" && !v.reversedByVoucherId && (
                    <button
                      type="button"
                      onClick={() => handleAction(v.id, "reverse")}
                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Reverse
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {vouchers.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No double-entry vouchers found for the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New Multi-Line Double-Entry Voucher" size="xl">
        <form onSubmit={submitVoucher} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Voucher Type *</Label>
              <Select value={voucherTypeCode} onChange={(e) => setVoucherTypeCode(e.target.value)} className="mt-1">
                <option value="JOURNAL">JOURNAL</option>
                <option value="RECEIPT">RECEIPT</option>
                <option value="PAYMENT">PAYMENT</option>
                <option value="CONTRA">CONTRA</option>
                <option value="CREDIT_NOTE">CREDIT_NOTE</option>
                <option value="DEBIT_NOTE">DEBIT_NOTE</option>
                <option value="OPENING_BALANCE">OPENING_BALANCE</option>
              </Select>
            </div>
            <div>
              <Label>Voucher Date *</Label>
              <Input type="date" value={voucherDate} onChange={(e) => setVoucherDate(e.target.value)} className="mt-1" required />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={isInterEntity} onChange={(e) => setIsInterEntity(e.target.checked)} />
                Internal Inter-Entity Transfer
              </label>
            </div>
          </div>

          <div>
            <Label>Narration *</Label>
            <Input value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="Describe the accounting entry..." className="mt-1" required />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Journal Lines (Total Debit must equal Total Credit)</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { accountId: "", costCentreId: "", debit: "", credit: "", lineNote: "" },
                  ])
                }
              >
                <Plus className="h-3 w-3" /> Add Line
              </Button>
            </div>

            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 p-2">
                <div className="col-span-4">
                  <Select
                    value={line.accountId}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, accountId: e.target.value } : x)))
                    }
                    required
                  >
                    <option value="">Select Ledger...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="col-span-2">
                  <Select
                    value={line.costCentreId}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, costCentreId: e.target.value } : x)))
                    }
                  >
                    <option value="">Cost Centre</option>
                    {costCentres.map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.code}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Debit ₹"
                    value={line.debit}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, debit: e.target.value, credit: e.target.value ? "" : x.credit } : x))
                      )
                    }
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Credit ₹"
                    value={line.credit}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, credit: e.target.value, debit: e.target.value ? "" : x.debit } : x))
                      )
                    }
                  />
                </div>
                <div className="col-span-2 flex items-center justify-end gap-1">
                  {lines.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 font-mono">
            <span>Total Debit: {formatINR(totalDebit)}</span>
            <span>Total Credit: {formatINR(totalCredit)}</span>
            <span className={diff === 0 && totalDebit > 0 ? "text-emerald-700 font-bold" : "text-red-600 font-bold"}>
              Difference: {formatINR(Math.abs(diff))}
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || diff !== 0 || totalDebit <= 0}>
              {saving ? "Posting..." : "Save Voucher"}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
