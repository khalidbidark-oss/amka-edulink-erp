"use client";

import * as React from "react";
import { FileDown, IndianRupee, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { CollegeAccountSelector } from "@/components/shared/CollegeAccountSelector";
import { formatINR } from "@/lib/utils";

interface InvoiceRow {
  id: string;
  invoiceNo: string;
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  billingPeriodLabel: string;
  invoiceDate: string;
  dueDate: string | null;
  baseAmountInr: number;
  gstAmountInr: number;
  totalAmountInr: number;
  paidAmountInr: number;
  paymentStatus: string;
  paymentMode: string | null;
  referenceUtr: string | null;
  depositAccountName: string | null;
  remarks: string | null;
}

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

const INV_BADGE: Record<string, "success" | "warning" | "danger" | "default"> = {
  PAID: "success",
  PARTIAL: "warning",
  UNPAID: "danger",
  VOID: "default",
};

export function InvoicesClient() {
  const [loading, setLoading] = React.useState(true);
  const [invoices, setInvoices] = React.useState<InvoiceRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [collegeFilter, setCollegeFilter] = React.useState("");

  // Create Invoice Modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [collegeId, setCollegeId] = React.useState("");
  const [billingPeriodLabel, setBillingPeriodLabel] = React.useState("");
  const [baseAmountInr, setBaseAmountInr] = React.useState("");
  const [gstAmountInr, setGstAmountInr] = React.useState("0");
  const [dueDate, setDueDate] = React.useState("");
  const [remarks, setRemarks] = React.useState("");

  // Pay Modal
  const [payTarget, setPayTarget] = React.useState<InvoiceRow | null>(null);
  const [payAmount, setPayAmount] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = React.useState<"BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE">(
    "BANK_TRANSFER"
  );
  const [referenceUtr, setReferenceUtr] = React.useState("");
  const [depositAccountId, setDepositAccountId] = React.useState("");
  const [payRemarks, setPayRemarks] = React.useState("");

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const url = collegeFilter
        ? `/api/subscriptions/invoices?collegeId=${encodeURIComponent(collegeFilter)}`
        : "/api/subscriptions/invoices";
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load rent invoices");
      setInvoices(data.invoices ?? []);
      setColleges(data.colleges ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [collegeFilter]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/subscriptions/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          billingPeriodLabel,
          baseAmountInr: Number(baseAmountInr),
          gstAmountInr: Number(gstAmountInr || 0),
          dueDate: dueDate || null,
          remarks: remarks || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create invoice");
      toast.success("Rent invoice generated");
      setCreateOpen(false);
      setBillingPeriodLabel("");
      setBaseAmountInr("");
      setGstAmountInr("0");
      setRemarks("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    if (!depositAccountId) {
      toast.error("Please select an AMKA Cash / Bank deposit account.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/subscriptions/invoices/${payTarget.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountInr: Number(payAmount),
          paymentDate,
          paymentMode,
          referenceUtr: referenceUtr || null,
          depositAccountId,
          remarks: payRemarks || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Payment failed");
      toast.success("Rent payment recorded & posted to AMKA Accounts");
      setPayTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">College Rent &amp; Invoices</h1>
          <p className="text-sm text-slate-500">
            Generate rental invoices, record rent receipts synced to AMKA Accounts, and download PDFs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setCollegeId(collegeFilter || colleges[0]?.id || "");
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Generate Rent Invoice
          </Button>
        </div>
      </div>

      <Card className="p-4">
        <Select
          value={collegeFilter}
          onChange={(e) => setCollegeFilter(e.target.value)}
          className="w-72"
        >
          <option value="">All Client Colleges</option>
          {colleges.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.code})
            </option>
          ))}
        </Select>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Invoice No</th>
                <th className="px-4 py-3 font-semibold">College</th>
                <th className="px-4 py-3 font-semibold">Period</th>
                <th className="px-4 py-3 font-semibold">Total / Paid / Due</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Deposit Book</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Loading invoices...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No rent invoices generated yet.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const due = Math.max(0, inv.totalAmountInr - inv.paidAmountInr);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{inv.invoiceNo}</p>
                        <p className="text-xs text-slate-500">{inv.invoiceDate}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{inv.collegeName}</p>
                        <p className="text-xs text-slate-500">{inv.collegeCode}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800">{inv.billingPeriodLabel}</p>
                        {inv.dueDate && (
                          <p className="text-xs text-slate-500">Due: {inv.dueDate}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs space-y-0.5">
                        <p className="font-semibold text-slate-900">
                          Total: {formatINR(inv.totalAmountInr)}
                        </p>
                        <p className="text-emerald-700">Paid: {formatINR(inv.paidAmountInr)}</p>
                        {due > 0 && <p className="text-rose-600 font-semibold">Due: {formatINR(due)}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={INV_BADGE[inv.paymentStatus] ?? "default"}>
                          {inv.paymentStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {inv.depositAccountName || "—"}
                        {inv.referenceUtr && <p>UTR: {inv.referenceUtr}</p>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {due > 0 && inv.paymentStatus !== "VOID" && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setPayTarget(inv);
                                setPayAmount(String(due));
                                setReferenceUtr("");
                                setPayRemarks("");
                              }}
                            >
                              <IndianRupee className="h-3.5 w-3.5 mr-1" />
                              Record Payment
                            </Button>
                          )}
                          <a
                            href={`/api/pdf/subscription-invoices/${inv.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button size="sm" variant="outline">
                              <FileDown className="h-3.5 w-3.5 mr-1" />
                              PDF
                            </Button>
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Generate Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate College Rent Invoice"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div>
            <Label>Client College *</Label>
            <Select value={collegeId} onChange={(e) => setCollegeId(e.target.value)} required>
              <option value="">Select College...</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Billing Period Label *</Label>
            <Input
              value={billingPeriodLabel}
              onChange={(e) => setBillingPeriodLabel(e.target.value)}
              placeholder="e.g. Annual ERP Subscription (2026-27)"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Base Rent (INR) *</Label>
              <Input
                type="number"
                min="1"
                value={baseAmountInr}
                onChange={(e) => setBaseAmountInr(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>GST (INR)</Label>
              <Input
                type="number"
                min="0"
                value={gstAmountInr}
                onChange={(e) => setGstAmountInr(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label>Due Date (Optional)</Label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div>
            <Label>Remarks</Label>
            <Textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Generating..." : "Generate Invoice"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Record Rent Payment — ${payTarget?.invoiceNo ?? ""}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Amount Received (INR) *</Label>
              <Input
                type="number"
                min="1"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Payment Date *</Label>
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Payment Mode *</Label>
              <Select
                value={paymentMode}
                onChange={(e) =>
                  setPaymentMode(
                    e.target.value as "BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE"
                  )
                }
              >
                <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </Select>
            </div>
            <div>
              <Label>UTR / Reference No.</Label>
              <Input
                value={referenceUtr}
                onChange={(e) => setReferenceUtr(e.target.value)}
              />
            </div>
          </div>
          <CollegeAccountSelector
            label="AMKA Deposit Cash / Bank Account *"
            paymentMode={paymentMode}
            value={depositAccountId}
            onChange={setDepositAccountId}
            includeHq={true}
            required
          />
          <div>
            <Label>Remarks</Label>
            <Input
              value={payRemarks}
              onChange={(e) => setPayRemarks(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Post Rent Payment"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
