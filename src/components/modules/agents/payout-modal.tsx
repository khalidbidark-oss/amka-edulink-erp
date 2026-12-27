"use client";

import * as React from "react";
import { CheckCircle2, FileDown, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatINR } from "@/lib/utils";
import type { AccountBookOption, AgentRow, StudentCommissionRow } from "./types";

interface PayoutModalProps {
  open: boolean;
  onClose: () => void;
  onPaid: () => void;
  agents: AgentRow[];
  initialAgentId?: string | null;
  commissions: StudentCommissionRow[];
  accountBooks: AccountBookOption[];
}

export function PayoutModal({
  open,
  onClose,
  onPaid,
  agents,
  initialAgentId,
  commissions,
  accountBooks,
}: PayoutModalProps) {
  const [agentId, setAgentId] = React.useState("");
  const [selectedMap, setSelectedMap] = React.useState<Record<string, number>>({});
  const [sourceAccountId, setSourceAccountId] = React.useState("");
  const [paymentMode, setPaymentMode] = React.useState<"BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE">("BANK_TRANSFER");
  const [referenceUtr, setReferenceUtr] = React.useState("");
  const [tdsAmount, setTdsAmount] = React.useState("0");
  const [payoutDate, setPayoutDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const [successData, setSuccessData] = React.useState<{
    payoutVoucherNo: string;
    netPaidAmount: number;
    pdfUrl: string;
    whatsappPhone: string;
    whatsappMessage: string;
  } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setSuccessData(null);
    setAgentId(initialAgentId || agents[0]?.id || "");
    setSelectedMap({});
    setSourceAccountId(accountBooks[0]?.id || "");
    setReferenceUtr("");
    setTdsAmount("0");
    setRemarks("");
    setPayoutDate(new Date().toISOString().slice(0, 10));
  }, [open, initialAgentId, agents, accountBooks]);

  const payableRows = React.useMemo(
    () =>
      commissions.filter(
        (c) =>
          c.agentId === agentId &&
          (c.status === "PAYABLE" || c.status === "PARTIALLY_PAID") &&
          c.balancePayableInr > 0
      ),
    [commissions, agentId]
  );

  React.useEffect(() => {
    const next: Record<string, number> = {};
    for (const row of payableRows) {
      next[row.id] = row.balancePayableInr;
    }
    setSelectedMap(next);
  }, [payableRows]);

  const grossSelected = React.useMemo(
    () =>
      Object.values(selectedMap).reduce((s, v) => s + (Number(v) || 0), 0),
    [selectedMap]
  );
  const netPayableNow = Math.max(0, grossSelected - (Number(tdsAmount) || 0));

  function toggleItem(row: StudentCommissionRow) {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (row.id in next) delete next[row.id];
      else next[row.id] = row.balancePayableInr;
      return next;
    });
  }

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    const items = Object.entries(selectedMap)
      .filter(([, amt]) => Number(amt) > 0)
      .map(([commissionId, amount]) => ({ commissionId, amount: Number(amount) }));

    if (items.length === 0) {
      toast.error("Select at least one payable student commission.");
      return;
    }
    if (!sourceAccountId) {
      toast.error("Please select a Source Cash / Bank Account.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/commissions/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          sourceAccountId,
          paymentMode,
          referenceUtr,
          payoutDate,
          tdsAmount: Number(tdsAmount || 0),
          remarks,
          items,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Payout failed.");
        return;
      }
      toast.success(`Payout ${json.data.payoutVoucherNo} posted to Accounts!`);
      setSuccessData({
        payoutVoucherNo: json.data.payoutVoucherNo,
        netPaidAmount: json.data.netPaidAmount,
        pdfUrl: json.data.pdfUrl,
        whatsappPhone: json.data.whatsappPhone || "",
        whatsappMessage: json.data.whatsappMessage || "",
      });
      onPaid();
    } catch {
      toast.error("Network error processing payout.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={successData ? "Commission Payout Recorded" : "Pay Agent Commission"}
      description={
        successData
          ? "Synced atomically with /accounts Journal Voucher & Cash/Bank book."
          : "Select payable student commissions and debit a live Cash/Bank book atomically."
      }
      size="lg"
    >
      {successData ? (
        <div className="space-y-4 py-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">
              {successData.payoutVoucherNo}
            </p>
            <p className="text-sm text-emerald-700 font-semibold mt-0.5">
              Net Disbursed: {formatINR(successData.netPaidAmount)}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <a
              href={successData.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              <FileDown className="h-4 w-4" /> Download Payout Slip PDF
            </a>
            <a
              href={`https://wa.me/${successData.whatsappPhone.replace(/\D/g, "")}?text=${encodeURIComponent(successData.whatsappMessage)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <MessageCircle className="h-4 w-4" /> Share on WhatsApp
            </a>
          </div>
          <div className="pt-2">
            <Button variant="outline" onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handlePay} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Partner Agent *</Label>
              <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} required>
                <option value="">Select agent...</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agentCode} — {a.agencyName} (Payable: {formatINR(a.stats.payableCommission)})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Source Cash / Bank Account *</Label>
              <Select value={sourceAccountId} onChange={(e) => setSourceAccountId(e.target.value)} required>
                <option value="">Select account book...</option>
                {accountBooks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} [{b.bookType}] — Bal: {formatINR(b.currentBalance)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as "BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE")}>
                <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS/RTGS)</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </Select>
            </div>
            <div>
              <Label>UTR / Reference No.</Label>
              <Input value={referenceUtr} onChange={(e) => setReferenceUtr(e.target.value)} placeholder="NEFT/UPI Ref..." />
            </div>
            <div>
              <Label>Payout Date (IST) *</Label>
              <Input type="date" value={payoutDate} onChange={(e) => setPayoutDate(e.target.value)} required />
            </div>
            <div>
              <Label>Additional TDS Deduction (₹)</Label>
              <Input type="number" step="0.01" min={0} value={tdsAmount} onChange={(e) => setTdsAmount(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Payable Student Commissions ({payableRows.length})</Label>
            {payableRows.length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                No unlocked payable commissions for this agent right now.
              </p>
            ) : (
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {payableRows.map((row) => {
                  const checked = row.id in selectedMap;
                  return (
                    <div key={row.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                        <input type="checkbox" checked={checked} onChange={() => toggleItem(row)} />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {row.student.fullName} ({row.student.enrollmentNo})
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {row.course.name} · {row.college.code} · Bal: {formatINR(row.balancePayableInr)}
                          </p>
                        </div>
                      </label>
                      {checked && (
                        <Input
                          type="number"
                          step="0.01"
                          min={1}
                          max={row.balancePayableInr}
                          value={selectedMap[row.id]}
                          onChange={(e) =>
                            setSelectedMap((prev) => ({
                              ...prev,
                              [row.id]: Number(e.target.value),
                            }))
                          }
                          className="h-7 w-28 text-right text-xs tabular-nums"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <Label>Remarks</Label>
            <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional payout note" />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
            <div>
              <p className="text-xs text-emerald-700">Gross Selected: {formatINR(grossSelected)} · TDS: {formatINR(Number(tdsAmount || 0))}</p>
              <p className="font-bold text-emerald-900">Net Disbursement: {formatINR(netPayableNow)}</p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={submitting || payableRows.length === 0 || grossSelected <= 0}>
                {submitting ? "Posting..." : "Confirm & Post Payout"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
