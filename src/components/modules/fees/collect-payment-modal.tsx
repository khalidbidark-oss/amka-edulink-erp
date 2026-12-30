"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  Printer,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { CollegeAccountSelector } from "@/components/shared/CollegeAccountSelector";
import { formatINR } from "@/lib/utils";
import {
  buildWhatsAppShareUrl,
  getAssignmentMetrics,
  todayIsoDate,
  type AssignmentRow,
  type PaymentModeOption,
} from "./types";

interface OpenHeadLine {
  installmentId: string;
  title: string;
  label: string;
  yearNumber: number;
  yearLabel: string | null;
  isArrear: boolean;
  remaining: number;
  selected: boolean;
  amount: string;
}

export function CollectPaymentModal({
  open,
  onClose,
  studentName,
  enrollmentNo,
  assignments,
  defaultAssignmentId,
  collectorName,
  canOfflinePay,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  studentName: string;
  enrollmentNo: string;
  assignments: AssignmentRow[];
  defaultAssignmentId?: string | null;
  collectorName: string;
  canOfflinePay: boolean;
  onSuccess: () => Promise<void>;
}) {
  const [lines, setLines] = React.useState<OpenHeadLine[]>([]);
  const [lumpSumInput, setLumpSumInput] = React.useState("");
  const [payDate, setPayDate] = React.useState(todayIsoDate());
  const [method, setMethod] = React.useState<PaymentModeOption>(canOfflinePay ? "CASH" : "RAZORPAY");
  const [accountBookId, setAccountBookId] = React.useState("");
  const [refNo, setRefNo] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [receiptInfo, setReceiptInfo] = React.useState<{
    receiptNo: string;
    receiptPdfUrl: string;
    receiptBothUrl: string;
    studentPhone?: string | null;
    whatsappMessage: string;
    amountPaidNow: number;
    remainingBalance: number;
  } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setReceiptInfo(null);
    setLumpSumInput("");
    setPayDate(todayIsoDate());
    setMethod(canOfflinePay ? "CASH" : "RAZORPAY");
    setRefNo("");
    setNotes("");

    const openLines: OpenHeadLine[] = [];
    for (const a of assignments) {
      const m = getAssignmentMetrics(a);
      if (m.remaining <= 0.01 || !m.targetInstallment) continue;
      const isDefault = defaultAssignmentId
        ? a.id === defaultAssignmentId
        : true;
      const currentYr = a.student.currentYear ?? 1;
      const yrNum = a.yearNumber ?? 0;
      openLines.push({
        installmentId: m.targetInstallment.id,
        title: a.title,
        label: m.targetInstallment.label,
        yearNumber: yrNum,
        yearLabel: a.yearLabel ?? (yrNum > 0 ? `${yrNum === 1 ? "1st" : yrNum === 2 ? "2nd" : yrNum === 3 ? "3rd" : `${yrNum}th`} Year` : null),
        isArrear: yrNum > 0 && yrNum < currentYr,
        remaining: m.remaining,
        selected: isDefault,
        amount: "",
      });
    }
    // Sort previous-year arrears FIRST, then by yearNumber ascending
    openLines.sort((x, y) => {
      if (x.isArrear !== y.isArrear) return x.isArrear ? -1 : 1;
      const ax = x.yearNumber || 99;
      const ay = y.yearNumber || 99;
      if (ax !== ay) return ax - ay;
      return x.title.localeCompare(y.title);
    });
    setLines(openLines);
  }, [open, assignments, defaultAssignmentId, canOfflinePay]);

  function applyLumpSumAllocation() {
    const budget = Number(lumpSumInput);
    if (!Number.isFinite(budget) || budget <= 0) {
      setError("Enter a valid lump-sum amount greater than ₹0 to auto-allocate.");
      return;
    }
    setError(null);
    let left = Math.round(budget * 100) / 100;
    setLines((prev) =>
      prev.map((l) => {
        if (left <= 0.009) return { ...l, selected: false, amount: "" };
        const take = Math.min(l.remaining, left);
        left = Math.round((left - take) * 100) / 100;
        return {
          ...l,
          selected: take > 0.009,
          amount: take > 0.009 ? String(Math.round(take * 100) / 100) : "",
        };
      })
    );
  }

  const totalPendingAll = lines.reduce((s, l) => s + l.remaining, 0);
  const totalSelectedAmount = lines.reduce(
    (s, l) => s + (l.selected ? Number(l.amount) || 0 : 0),
    0
  );

  function fillRemainingSelected() {
    setLines((prev) =>
      prev.map((l) =>
        l.selected ? { ...l, amount: String(Math.round(l.remaining * 100) / 100) } : l
      )
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const chosen = lines
      .filter((l) => l.selected && (Number(l.amount) || 0) > 0)
      .map((l) => ({
        installmentId: l.installmentId,
        amount: Number(l.amount),
        title: l.title,
        remaining: l.remaining,
      }));

    if (chosen.length === 0) {
      setError("Select at least one Fee Head and enter a positive amount greater than ₹0.");
      return;
    }

    for (const c of chosen) {
      if (!Number.isFinite(c.amount) || c.amount <= 0) {
        setError(`Enter a valid positive amount for "${c.title}".`);
        return;
      }
      if (c.amount > c.remaining + 0.01) {
        setError(
          `Amount ${formatINR(c.amount)} exceeds pending balance ${formatINR(c.remaining)} for "${c.title}".`
        );
        return;
      }
    }

    setSaving(true);
    try {
      if (method === "RAZORPAY") {
        const first = chosen[0];
        const orderRes = await fetch("/api/payments/razorpay/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ installmentId: first.installmentId, amount: first.amount }),
        });
        const order = await orderRes.json();
        if (!orderRes.ok) {
          setError(order.error || "Could not create Razorpay order.");
          return;
        }
        if (order.testSimulation) {
          const verifyRes = await fetch("/api/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              paymentId: order.paymentId,
              razorpayOrderId: order.orderId,
              razorpayPaymentId: order.testSimulation.razorpayPaymentId,
              razorpaySignature: order.testSimulation.razorpaySignature,
            }),
          });
          const vJson = await verifyRes.json();
          if (!verifyRes.ok) {
            setError(vJson.error || "Verification failed.");
            return;
          }
          toast.success(`Payment captured! Receipt ${vJson.receiptNo} ready.`);
          await onSuccess();
          onClose();
          return;
        }
        toast.info("Razorpay order created. Complete payment in Checkout modal.");
        return;
      }

      const res = await fetch("/api/payments/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocations: chosen.map((c) => ({
            installmentId: c.installmentId,
            amount: c.amount,
          })),
          method,
          paidAt: payDate,
          referenceNo: refNo.trim(),
          notes: notes.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `Payment failed (HTTP ${res.status}).`);
        toast.error(json.error || "Could not save payment.");
        return;
      }

      toast.success(`Payment saved! Receipt ${json.receiptNo} generated.`);
      setReceiptInfo({
        receiptNo: json.receiptNo,
        receiptPdfUrl: json.receiptPdfUrl,
        receiptBothUrl: json.receiptBothUrl,
        studentPhone: json.studentPhone,
        whatsappMessage: json.whatsappMessage,
        amountPaidNow: json.amountPaidNow,
        remainingBalance: json.remainingBalance,
      });
      await onSuccess();
    } catch {
      setError("Network error while saving payment. Please try again.");
      toast.error("Network error.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={receiptInfo ? "Payment Saved & Receipt Ready" : `Collect Payment — ${studentName}`}
      description={
        receiptInfo
          ? `Official Receipt No: ${receiptInfo.receiptNo}`
          : `${enrollmentNo} · Unlimited flexible partial payments & multi-head combined receipt supported.`
      }
      size="lg"
    >
      {receiptInfo ? (
        <div className="space-y-5 py-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <p className="text-lg font-bold text-slate-900">
              {formatINR(receiptInfo.amountPaidNow)} Collected!
            </p>
            <p className="font-mono text-sm font-semibold text-blue-800">
              {receiptInfo.receiptNo}
            </p>
            <p className="text-xs text-slate-500">
              Remaining balance on selected fee(s):{" "}
              <strong className="text-amber-700">
                {formatINR(receiptInfo.remainingBalance)}
              </strong>
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <a
              href={receiptInfo.receiptPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Printer className="h-4 w-4" /> Download Dual-Copy A4 PDF
            </a>
            <a
              href={receiptInfo.receiptPdfUrl.replace("/api/pdf/receipts/", "/receipts/") + "/print"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" /> Print A4 Page
            </a>
            <a
              href={buildWhatsAppShareUrl(receiptInfo.studentPhone, receiptInfo.whatsappMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" /> Share on WhatsApp
            </a>
          </div>
          <Button type="button" variant="outline" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs">
            <div>
              <p className="text-slate-500">Total Pending (Open Heads)</p>
              <p className="mt-0.5 text-base font-bold text-amber-700">
                {formatINR(totalPendingAll)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Collecting Now</p>
              <p className="mt-0.5 text-base font-bold text-emerald-700">
                {formatINR(totalSelectedAmount)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 flex items-center sm:justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={fillRemainingSelected}
              >
                Fill Remaining Balance
              </Button>
            </div>
          </div>

          {/* Lump-Sum Auto-Allocate Bar (Arrears First) */}
          {lines.length > 1 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
              <div className="flex-1">
                <p className="font-semibold text-emerald-900">Quick Lump-Sum Auto-Allocate</p>
                <p className="text-[11px] text-emerald-800/80">
                  Prioritizes previous-year arrears first. You can still edit any row below.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  max={totalPendingAll}
                  placeholder="Enter total ₹"
                  value={lumpSumInput}
                  onChange={(e) => setLumpSumInput(e.target.value)}
                  className="h-8 w-32 bg-white text-xs font-semibold"
                />
                <Button type="button" size="sm" variant="secondary" onClick={applyLumpSumAllocation}>
                  Auto-Split
                </Button>
              </div>
            </div>
          )}

          {/* Fee Head Allocation Checkboxes */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Select Fee Head(s) &amp; Enter Amount(s) to Collect:
            </p>
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {lines.map((line, idx) => (
                <div
                  key={line.installmentId}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border p-3 text-xs ${
                    line.selected
                      ? line.isArrear
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-blue-300 bg-blue-50/40"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={line.selected}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, selected: e.target.checked, amount: e.target.checked ? row.amount : "" }
                              : row
                          )
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-slate-900 truncate">{line.title}</p>
                        {line.yearLabel && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              line.isArrear
                                ? "bg-amber-100 text-amber-800 border border-amber-200"
                                : "bg-blue-100 text-blue-800 border border-blue-200"
                            }`}
                          >
                            {line.yearLabel}
                            {line.isArrear ? " · Arrear" : ""}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {line.label} · Pending:{" "}
                        <strong className="text-amber-700">{formatINR(line.remaining)}</strong>
                      </p>
                    </div>
                  </label>
                  <div className="flex items-center gap-1.5 sm:w-44 shrink-0">
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      max={line.remaining}
                      placeholder="Amount (₹)"
                      disabled={!line.selected}
                      value={line.amount}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, amount: e.target.value } : row
                          )
                        )
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Payment Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Payment Date *</Label>
              <Input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentModeOption)}
              >
                {canOfflinePay && (
                  <>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer / NEFT / IMPS</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CARD">Card</option>
                  </>
                )}
                <option value="RAZORPAY">Razorpay Online</option>
              </Select>
            </div>
            {canOfflinePay && method !== "RAZORPAY" && (
              <div className="sm:col-span-2">
                <CollegeAccountSelector
                  collegeId={assignments[0]?.college?.id ?? null}
                  paymentMode={method}
                  value={accountBookId}
                  onChange={(id) => setAccountBookId(id)}
                  label="Deposit Into Cash / Bank Account"
                />
              </div>
            )}
            <div>
              <Label>
                Transaction / UTR / Cheque No.{" "}
                <span className="text-slate-400 font-normal">
                  ({method === "CASH" ? "optional" : "recommended"})
                </span>
              </Label>
              <Input
                placeholder="UTR / Cheque / Card ref"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
              />
            </div>
            <div>
              <Label>Received By</Label>
              <Input
                value={collectorName}
                readOnly
                disabled
                className="bg-slate-100 text-slate-500 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Remarks / Note (optional)</Label>
              <Input
                placeholder="e.g. Partial payment received at accounts counter"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || totalSelectedAmount <= 0}>
              {saving ? "Saving Receipt..." : "Save Payment & Generate Receipt"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
