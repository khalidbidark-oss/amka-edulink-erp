"use client";

import * as React from "react";
import { AlertCircle, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatDate, formatINR } from "@/lib/utils";
import { formatMethodLabel } from "./types";

interface PaymentDetailAllocation {
  allocationId: string;
  installmentId: string;
  assignmentId: string;
  assignmentTitle: string;
  installmentLabel: string;
  amount: number;
  totalDue: number;
  otherPaid: number;
  maxAllowed: number;
}

interface PaymentDetailPayload {
  id: string;
  receiptId: string | null;
  receiptNo: string | null;
  status: string;
  amount: number;
  method: string;
  paidAt: string;
  referenceNo: string;
  notes: string;
  receivedByName: string;
  student: { id: string; fullName: string; enrollmentNo: string };
  college: { code: string; name: string };
  allocations: PaymentDetailAllocation[];
  totalMaxAllowed: number;
}

export interface PaymentActionTarget {
  paymentId: string;
  receiptNo?: string | null;
  studentName?: string;
  amount?: number;
  method?: string;
  paidAt?: string | null;
}

export function EditPaymentModal({
  target,
  onClose,
  onSuccess,
}: {
  target: PaymentActionTarget | null;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [detail, setDetail] = React.useState<PaymentDetailPayload | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [amount, setAmount] = React.useState("");
  const [paidAt, setPaidAt] = React.useState("");
  const [method, setMethod] = React.useState("CASH");
  const [referenceNo, setReferenceNo] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [correctionReason, setCorrectionReason] = React.useState("");
  const [allocDrafts, setAllocDrafts] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!target) {
      setDetail(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCorrectionReason("");

    fetch(`/api/fees/payments/${target.paymentId}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to load payment details.");
        return json.data as PaymentDetailPayload;
      })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setAmount(String(data.amount));
        setPaidAt(data.paidAt);
        setMethod(data.method);
        setReferenceNo(data.referenceNo ?? "");
        setNotes(data.notes ?? "");
        const map: Record<string, string> = {};
        for (const al of data.allocations) {
          map[al.allocationId] = String(al.amount);
        }
        setAllocDrafts(map);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Could not load payment.";
          setError(msg);
          toast.error(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target]);

  const isMultiHead = (detail?.allocations.length ?? 0) > 1;
  const computedTotal = isMultiHead
    ? Math.round(
        (detail?.allocations ?? []).reduce((s, a) => s + (Number(allocDrafts[a.allocationId]) || 0), 0) * 100
      ) / 100
    : Math.round((Number(amount) || 0) * 100) / 100;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setError(null);

    if (computedTotal <= 0) {
      setError("Amount paid must be greater than zero.");
      return;
    }
    if (computedTotal > detail.totalMaxAllowed + 0.01) {
      setError(
        `Amount ${formatINR(computedTotal)} exceeds the fee's maximum allowed balance (${formatINR(detail.totalMaxAllowed)}).`
      );
      return;
    }
    if (correctionReason.trim().length < 3) {
      setError("Please enter a short Correction Reason (minimum 3 characters).");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        amount: computedTotal,
        paidAt,
        method,
        referenceNo: referenceNo.trim(),
        notes: notes.trim(),
        correctionReason: correctionReason.trim(),
        ...(isMultiHead
          ? {
              allocations: detail.allocations.map((al) => ({
                allocationId: al.allocationId,
                amount: Number(allocDrafts[al.allocationId]) || 0,
              })),
            }
          : {}),
      };

      const res = await fetch(`/api/fees/payments/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not update payment entry.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(json.message || "Payment entry updated cleanly.");
      onClose();
      await onSuccess();
    } catch {
      setError("Network error while saving changes.");
      toast.error("Network error while saving changes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(target)}
      onClose={() => !saving && onClose()}
      title="Edit Paid Fee Entry (Super Admin)"
      description={
        detail
          ? `Receipt ${detail.receiptNo ?? "—"} · ${detail.student.fullName} (${detail.student.enrollmentNo})`
          : "Loading recorded payment transaction..."
      }
      size="lg"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading payment details...
        </div>
      ) : !detail ? (
        <div className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
            <p>
              <strong>Receipt:</strong> {detail.receiptNo ?? "—"} &nbsp;|&nbsp;{" "}
              <strong>Original Amount:</strong> {formatINR(detail.amount)} &nbsp;|&nbsp;{" "}
              <strong>Max Allowed (Prevents Overpayment):</strong>{" "}
              <span className="font-bold">{formatINR(detail.totalMaxAllowed)}</span>
            </p>
            <p className="mt-1 text-[11px] text-blue-700">
              Saving automatically updates the student&apos;s balance/status, linked Accounts &amp; Ledgers entry, Receipt PDF, and Audit Logs.
            </p>
          </div>

          {isMultiHead ? (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-800">
                Combined Multi-Head Receipt Breakdown
              </p>
              {detail.allocations.map((al) => (
                <div
                  key={al.allocationId}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_140px] items-center gap-2 rounded bg-white border border-slate-200 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{al.assignmentTitle}</p>
                    <p className="text-[11px] text-slate-500">
                      Max allowed: {formatINR(al.maxAllowed)} (Fee Net: {formatINR(al.totalDue)})
                    </p>
                  </div>
                  <Input
                    type="number"
                    step="0.01"
                    min={0.01}
                    max={al.maxAllowed}
                    value={allocDrafts[al.allocationId] ?? ""}
                    onChange={(e) =>
                      setAllocDrafts((prev) => ({
                        ...prev,
                        [al.allocationId]: e.target.value,
                      }))
                    }
                    required
                  />
                </div>
              ))}
              <div className="text-right text-xs font-bold text-slate-900">
                Updated Total: {formatINR(computedTotal)}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Amount Paid (INR) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={detail.totalMaxAllowed}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Fee: {detail.allocations[0]?.assignmentTitle} · Max {formatINR(detail.totalMaxAllowed)}
                </p>
              </div>
              <div>
                <Label>Payment Date *</Label>
                <Input
                  type="date"
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isMultiHead && (
              <div>
                <Label>Payment Date *</Label>
                <Input
                  type="date"
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  required
                />
              </div>
            )}
            <div>
              <Label>Payment Mode *</Label>
              <Select value={method} onChange={(e) => setMethod(e.target.value)} required>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CARD">Card</option>
                {detail.method === "RAZORPAY" && (
                  <option value="RAZORPAY">Razorpay Online</option>
                )}
              </Select>
            </div>
            <div>
              <Label>Transaction / Reference No.</Label>
              <Input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="UTR / Cheque / Ref No. (optional)"
              />
            </div>
          </div>

          <div>
            <Label>Remarks / Note</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional receipt note..."
            />
          </div>

          <div>
            <Label>Correction Reason * (logged in Audit Logs)</Label>
            <Input
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="e.g. Wrong amount entered / mode was UPI instead of Cash"
              minLength={3}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || detail.status !== "CAPTURED"}>
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving Changes...
                </>
              ) : (
                "Save Updated Payment"
              )}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function DeletePaymentModal({
  target,
  onClose,
  onSuccess,
}: {
  target: PaymentActionTarget | null;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [detail, setDetail] = React.useState<PaymentDetailPayload | null>(null);
  const [reason, setReason] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!target) {
      setDetail(null);
      setReason("");
      setError(null);
      return;
    }
    let cancelled = false;
    setReason("");
    setError(null);

    fetch(`/api/fees/payments/${target.paymentId}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Could not load payment details.");
        return json.data as PaymentDetailPayload;
      })
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch(() => {
        // Fallback to passed summary fields if preview fetch is slow
      });

    return () => {
      cancelled = true;
    };
  }, [target]);

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);
    if (reason.trim().length < 3) {
      setError("Please enter a Reason for Deletion (minimum 3 characters).");
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(`/api/fees/payments/${target.paymentId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not delete payment entry.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(json.message || "Payment deleted cleanly.");
      onClose();
      await onSuccess();
    } catch {
      setError("Network error while deleting payment.");
      toast.error("Network error while deleting payment.");
    } finally {
      setDeleting(false);
    }
  }

  const receiptNo = detail?.receiptNo ?? target?.receiptNo ?? "—";
  const studentLabel = detail
    ? `${detail.student.fullName} (${detail.student.enrollmentNo})`
    : target?.studentName ?? "—";
  const amountVal = detail?.amount ?? target?.amount ?? 0;
  const dateVal = detail?.paidAt ?? target?.paidAt ?? null;
  const modeVal = detail?.method ?? target?.method ?? "—";

  return (
    <Modal
      open={Boolean(target)}
      onClose={() => !deleting && onClose()}
      title="Delete Wrong Paid Fee Entry"
      description="Permanently removes this payment, restores student pending balance, deletes the linked Accounts & Ledgers entry, and saves a full snapshot in Audit Logs."
    >
      <form onSubmit={handleConfirmDelete} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs space-y-1.5 text-red-950">
          <p className="font-bold text-red-800 uppercase tracking-wide text-[11px]">
            Confirm Permanent Deletion
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1">
            <p>
              <span className="text-red-700 font-medium">Receipt No:</span>{" "}
              <span className="font-mono font-semibold">{receiptNo}</span>
            </p>
            <p>
              <span className="text-red-700 font-medium">Amount:</span>{" "}
              <span className="font-bold">{formatINR(amountVal)}</span>
            </p>
            <p className="col-span-2">
              <span className="text-red-700 font-medium">Student:</span> {studentLabel}
            </p>
            <p>
              <span className="text-red-700 font-medium">Date:</span>{" "}
              {dateVal ? formatDate(dateVal) : "—"}
            </p>
            <p>
              <span className="text-red-700 font-medium">Mode:</span>{" "}
              {formatMethodLabel(modeVal)}
            </p>
            {detail && detail.allocations.length > 0 && (
              <p className="col-span-2 pt-0.5 text-[11px] text-red-800">
                <span className="font-medium">Fee Heads:</span>{" "}
                {detail.allocations
                  .map((a) => `${a.assignmentTitle} (${formatINR(a.amount)})`)
                  .join(" + ")}
              </p>
            )}
          </div>
        </div>

        <div>
          <Label>Reason for Deletion * (recorded in Audit Logs)</Label>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Duplicate entry / Wrong student selected"
            minLength={3}
            required
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={deleting}
            className="bg-red-600 hover:bg-red-700 text-white"
          >
            {deleting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting...
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" /> Delete Payment Entry
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
