"use client";

import * as React from "react";
import { Download, FileSpreadsheet, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  amountToIndianWords,
  CASH_ISSUE_TYPE_LABELS,
  PAYMENT_MODE_LABELS,
} from "@/lib/accounts-2026";
import { getIstDateKey } from "@/lib/ist-date";
import { cn, formatINR } from "@/lib/utils";
import type { AccountBookType, LedgerDirection } from "@prisma/client";

export interface AccBookItem {
  id: string;
  collegeId: string;
  name: string;
  bookType: AccountBookType;
  bankName: string | null;
  accountNumber: string | null;
  accountNoMask: string | null;
  ifscCode: string | null;
  branch: string | null;
  upiId: string | null;
  accountHolderName: string | null;
  isTrustHq: boolean;
  openingBalance: number;
  currentBalance: number;
  isDefault: boolean;
  isDefaultFeeAccount: boolean;
  txnCount: number;
  college: { id: string; code: string; name: string };
  scopeLabel: string;
}

export interface WalletMini {
  id: string;
  name: string;
  currentBalance: number;
  issuedThisMonth: number;
  spentAndVerified: number;
}

export interface HqCardData {
  label: string;
  mainCashBook: AccBookItem | null;
  bankAccounts: AccBookItem[];
  pettyCashWallet: WalletMini | null;
  income: number;
  expensePayout: number;
  netSurplus: number;
  totalLiquidity: number;
}

export interface CollegeCardData {
  college: { id: string; name: string; code: string; city: string };
  mainCashBook: AccBookItem | null;
  bankAccounts: AccBookItem[];
  pettyCashWallet: WalletMini | null;
  cashIssuesSummary: {
    totalIssued: number;
    settledAmount: number;
    returnedAmount: number;
    unspentAdvance: number;
  };
  income: number;
  expensePayout: number;
  netSurplus: number;
  totalLiquidity: number;
}

export interface CashIssueRow {
  id: string;
  issueVoucherNo: string;
  issueDate: string;
  targetCollegeId: string;
  sourceAccountId: string;
  issueType: string;
  issuedToName: string;
  amount: number;
  paymentMode: string;
  referenceNo: string | null;
  purpose: string;
  status: string;
  settledAmount: number;
  returnedCashAmount: number;
  remarks: string | null;
  sourceLabel: string;
  targetCollege: { id: string; name: string; code: string };
}

export interface CollegeCashSummaryRow {
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  totalIssued: number;
  verifiedSpent: number;
  cashReturned: number;
  currentCashInHand: number;
  issueCount: number;
}

export interface WorkerOpt {
  id: string;
  fullName: string;
  role: string;
  collegeId: string | null;
  workTitle: string | null;
}

export interface CategoryOpt {
  id: string;
  name: string;
  collegeId: string;
}

export function AddEditBankModal({
  open,
  onClose,
  mode,
  collegeId,
  collegeName,
  isTrustHq,
  bookToEdit,
  colleges,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  mode: "add" | "edit";
  collegeId: string;
  collegeName: string;
  isTrustHq: boolean;
  bookToEdit?: AccBookItem | null;
  colleges: Array<{ id: string; name: string; code: string }>;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    collegeId: "",
    isTrustHq: false,
    bookType: "BANK" as AccountBookType,
    name: "",
    bankName: "",
    accountNumber: "",
    ifscCode: "",
    branch: "",
    upiId: "",
    accountHolderName: "",
    openingBalance: "0",
    isDefaultFeeAccount: false,
  });

  React.useEffect(() => {
    if (!open) return;
    if (mode === "edit" && bookToEdit) {
      setForm({
        collegeId: bookToEdit.collegeId,
        isTrustHq: bookToEdit.isTrustHq,
        bookType: bookToEdit.bookType,
        name: bookToEdit.name,
        bankName: bookToEdit.bankName || "",
        accountNumber: bookToEdit.accountNumber || "",
        ifscCode: bookToEdit.ifscCode || "",
        branch: bookToEdit.branch || "",
        upiId: bookToEdit.upiId || "",
        accountHolderName: bookToEdit.accountHolderName || "",
        openingBalance: String(bookToEdit.openingBalance ?? 0),
        isDefaultFeeAccount: bookToEdit.isDefaultFeeAccount,
      });
    } else {
      setForm({
        collegeId: collegeId || colleges[0]?.id || "",
        isTrustHq,
        bookType: "BANK",
        name: "",
        bankName: "",
        accountNumber: "",
        ifscCode: "",
        branch: "",
        upiId: "",
        accountHolderName: "",
        openingBalance: "0",
        isDefaultFeeAccount: false,
      });
    }
  }, [open, mode, collegeId, isTrustHq, bookToEdit, colleges]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = mode === "edit" && bookToEdit ? `/api/accounts/books/${bookToEdit.id}` : "/api/accounts/books";
      const method = mode === "edit" ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          openingBalance: Number(form.openingBalance || 0),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not save account.");
      toast.success(json.message || "Account saved!");
      onClose();
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  const titleText =
    mode === "edit"
      ? `Edit Account — ${bookToEdit?.name || ""}`
      : isTrustHq
        ? "Add AMKA EduLink HQ Bank / UPI Account"
        : `Add Bank / UPI Account — ${collegeName}`;

  return (
    <Modal open={open} onClose={onClose} title={titleText} size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {mode === "add" && !isTrustHq && collegeName && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-blue-950 font-semibold">
            College: {collegeName}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Account Type *</Label>
            <Select disabled={mode === "edit"} value={form.bookType} onChange={(e) => setForm((f) => ({ ...f, bookType: e.target.value as AccountBookType }))} className="mt-1">
              <option value="BANK">Bank Account</option>
              <option value="UPI_MERCHANT">UPI Merchant Account</option>
              <option value="CASH">Cash Book</option>
            </Select>
          </div>
          <div>
            <Label>Opening Balance (₹)</Label>
            <Input type="number" step="0.01" min={0} value={form.openingBalance} onChange={(e) => setForm((f) => ({ ...f, openingBalance: e.target.value }))} className="mt-1" />
          </div>
          <div className="col-span-2">
            <Label>Account Display Name *</Label>
            <Input required placeholder="e.g. HDFC Trust Current A/C" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="mt-1" />
          </div>
          {form.bookType !== "CASH" && (
            <>
              <div>
                <Label>Bank Name</Label>
                <Input placeholder="HDFC / SBI / Kotak" value={form.bankName} onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Account Number</Label>
                <Input placeholder="Full or last 4 digits" value={form.accountNumber} onChange={(e) => setForm((f) => ({ ...f, accountNumber: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>IFSC Code</Label>
                <Input placeholder="HDFC0001234" value={form.ifscCode} onChange={(e) => setForm((f) => ({ ...f, ifscCode: e.target.value.toUpperCase() }))} className="mt-1 font-mono" />
              </div>
              <div>
                <Label>Branch Name</Label>
                <Input placeholder="e.g. Bidar Main" value={form.branch} onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>UPI ID (Optional)</Label>
                <Input placeholder="college@hdfcbank" value={form.upiId} onChange={(e) => setForm((f) => ({ ...f, upiId: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Account Holder Name</Label>
                <Input placeholder="Trust / College Name" value={form.accountHolderName} onChange={(e) => setForm((f) => ({ ...f, accountHolderName: e.target.value }))} className="mt-1" />
              </div>
            </>
          )}
        </div>
        {!form.isTrustHq && (
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input type="checkbox" checked={form.isDefaultFeeAccount} onChange={(e) => setForm((f) => ({ ...f, isDefaultFeeAccount: e.target.checked }))} />
            <span className="font-medium text-slate-700">Set as Default Fee Collection Account for this College</span>
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : mode === "edit" ? "Update Account" : "Save Account"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function IssueCashModal({
  open,
  onClose,
  defaultTargetCollegeId,
  colleges,
  allBooks,
  workers,
  onIssued,
}: {
  open: boolean;
  onClose: () => void;
  defaultTargetCollegeId: string;
  colleges: Array<{ id: string; name: string; code: string }>;
  allBooks: AccBookItem[];
  workers: WorkerOpt[];
  onIssued: (createdId?: string) => Promise<void>;
}) {
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    issueDate: getIstDateKey(),
    targetCollegeId: "",
    issueType: "PETTY_CASH_FLOAT",
    issuedToUserId: "",
    issuedToName: "",
    sourceAccountId: "",
    paymentMode: "CASH",
    amount: "",
    referenceNo: "",
    purpose: "",
    remarks: "",
  });

  React.useEffect(() => {
    if (!open) return;
    const hqCash = allBooks.find((b) => b.isTrustHq && b.bookType === "CASH");
    setForm({
      issueDate: getIstDateKey(),
      targetCollegeId: defaultTargetCollegeId || colleges[0]?.id || "",
      issueType: "PETTY_CASH_FLOAT",
      issuedToUserId: "",
      issuedToName: "",
      sourceAccountId: hqCash?.id || allBooks[0]?.id || "",
      paymentMode: "CASH",
      amount: "",
      referenceNo: "",
      purpose: "",
      remarks: "",
    });
  }, [open, defaultTargetCollegeId, colleges, allBooks]);

  const sourceBook = allBooks.find((b) => b.id === form.sourceAccountId) ?? null;
  const numericAmount = Number(form.amount || 0);
  const collegeWorkers = workers.filter((w) => !w.collegeId || w.collegeId === form.targetCollegeId);
  const overdraw = sourceBook && numericAmount > sourceBook.currentBalance;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.targetCollegeId || !form.sourceAccountId) return void toast.error("Select target college and source account.");
    if (!form.issuedToName.trim()) return void toast.error("Enter or select recipient name.");
    setSaving(true);
    try {
      const res = await fetch("/api/accounts/cash-issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          amount: numericAmount,
          issuedToUserId: form.issuedToUserId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not issue cash.");
      toast.success(json.message || "Cash issued!");
      onClose();
      await onIssued(json.data?.id);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Issue Cash to College" size="lg">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Issue Date *</Label>
            <Input type="date" required value={form.issueDate} onChange={(e) => setForm((f) => ({ ...f, issueDate: e.target.value }))} className="mt-1" />
          </div>
          <div>
            <Label>Target College *</Label>
            <Select required value={form.targetCollegeId} onChange={(e) => setForm((f) => ({ ...f, targetCollegeId: e.target.value }))} className="mt-1">
              <option value="">Select college…</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          </div>
          <div>
            <Label>Issue Type *</Label>
            <Select value={form.issueType} onChange={(e) => setForm((f) => ({ ...f, issueType: e.target.value }))} className="mt-1">
              {Object.entries(CASH_ISSUE_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </div>
          <div>
            <Label>Payment Mode *</Label>
            <Select value={form.paymentMode} onChange={(e) => setForm((f) => ({ ...f, paymentMode: e.target.value }))} className="mt-1">
              {Object.entries(PAYMENT_MODE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label>Source Account (Cash / Bank to Debit) *</Label>
            <Select required value={form.sourceAccountId} onChange={(e) => setForm((f) => ({ ...f, sourceAccountId: e.target.value }))} className="mt-1">
              {allBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {b.isTrustHq ? "AMKA HQ" : b.college.code} (Bal: {formatINR(b.currentBalance)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Select Staff / Handler (Optional)</Label>
            <Select
              value={form.issuedToUserId}
              onChange={(e) => {
                const u = workers.find((w) => w.id === e.target.value);
                setForm((f) => ({ ...f, issuedToUserId: e.target.value, issuedToName: u ? u.fullName : f.issuedToName }));
              }}
              className="mt-1"
            >
              <option value="">— Custom recipient —</option>
              {collegeWorkers.map((w) => (
                <option key={w.id} value={w.id}>{w.fullName} ({w.workTitle || w.role})</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Issued To Name *</Label>
            <Input required placeholder="Recipient name" value={form.issuedToName} onChange={(e) => setForm((f) => ({ ...f, issuedToName: e.target.value }))} className="mt-1" />
          </div>
          <div>
            <Label>Amount (INR) *</Label>
            <Input type="number" step="0.01" min={1} required placeholder="e.g. 10000" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className="mt-1 font-bold" />
            {numericAmount > 0 && <p className="mt-1 text-[10px] text-blue-800 font-medium">{amountToIndianWords(numericAmount)}</p>}
            {overdraw && <p className="mt-0.5 text-[10px] text-amber-700 font-semibold">⚠ Exceeds current book balance ({formatINR(sourceBook.currentBalance)}).</p>}
          </div>
          <div>
            <Label>Ref / Cheque No.</Label>
            <Input placeholder="Optional UTR / Cheque No." value={form.referenceNo} onChange={(e) => setForm((f) => ({ ...f, referenceNo: e.target.value }))} className="mt-1" />
          </div>
          <div className="sm:col-span-2">
            <Label>Purpose *</Label>
            <Input required placeholder="e.g. Monthly office petty cash float / inspection arrangements" value={form.purpose} onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))} className="mt-1" />
          </div>
        </div>
        {form.issueType === "PETTY_CASH_FLOAT" && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
            <strong>Auto-Sync:</strong> This cash will immediately debit the source account AND credit the target college&apos;s <strong>/day-book Petty Cash Wallet</strong>.
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Issuing…" : "Issue Cash & Generate Slip"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function SettleCashIssueModal({
  issue,
  allBooks,
  onClose,
  onSaved,
}: {
  issue: CashIssueRow | null;
  allBooks: AccBookItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [settledAmount, setSettledAmount] = React.useState("0");
  const [returnedCashAmount, setReturnedCashAmount] = React.useState("0");
  const [returnAccountId, setReturnAccountId] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!issue) return;
    setSettledAmount(String(issue.settledAmount || 0));
    setReturnedCashAmount(String(issue.returnedCashAmount || 0));
    setReturnAccountId(issue.sourceAccountId);
    setRemarks(issue.remarks || "");
  }, [issue]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!issue) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/accounts/cash-issues/${issue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SETTLE",
          settledAmount: Number(settledAmount || 0),
          returnedCashAmount: Number(returnedCashAmount || 0),
          returnAccountId,
          remarks,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Settlement failed.");
      toast.success(json.message || "Settled!");
      onClose();
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(issue)} onClose={onClose} title={`Settle / Return Cash — ${issue?.issueVoucherNo || ""}`} size="md">
      {issue && (
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <p className="text-slate-600">Issued <strong>{formatINR(issue.amount)}</strong> to <strong>{issue.issuedToName}</strong> ({issue.targetCollege.name}).</p>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Verified Spent / Settled (₹)</Label><Input type="number" step="0.01" min={0} value={settledAmount} onChange={(e) => setSettledAmount(e.target.value)} className="mt-1" /></div>
            <div><Label>Unspent Cash Returned (₹)</Label><Input type="number" step="0.01" min={0} value={returnedCashAmount} onChange={(e) => setReturnedCashAmount(e.target.value)} className="mt-1" /></div>
          </div>
          {Number(returnedCashAmount) > 0 && (
            <div>
              <Label>Credit Returned Cash Into</Label>
              <Select value={returnAccountId} onChange={(e) => setReturnAccountId(e.target.value)} className="mt-1">
                {allBooks.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.isTrustHq ? "HQ" : b.college.code}</option>)}
              </Select>
            </div>
          )}
          <div><Label>Remarks</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1" placeholder="Bills verified & balance returned" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Settlement"}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function RecordVoucherModal({
  open,
  onClose,
  defaultDirection,
  allBooks,
  categories,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  defaultDirection: LedgerDirection;
  allBooks: AccBookItem[];
  categories: CategoryOpt[];
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = React.useState(false);
  const [direction, setDirection] = React.useState<LedgerDirection>(defaultDirection);
  const [accountBookId, setAccountBookId] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [partyName, setPartyName] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [txnDate, setTxnDate] = React.useState(getIstDateKey());
  const [description, setDescription] = React.useState("");
  const [billFile, setBillFile] = React.useState<File | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setDirection(defaultDirection);
    setAccountBookId(allBooks[0]?.id || "");
    setCategoryId("");
    setPartyName("");
    setAmount("");
    setTxnDate(getIstDateKey());
    setDescription("");
    setBillFile(null);
  }, [open, defaultDirection, allBooks]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("direction", direction);
      fd.append("accountBookId", accountBookId);
      if (categoryId) fd.append("categoryId", categoryId);
      fd.append("partyName", partyName);
      fd.append("amount", amount);
      fd.append("txnDate", txnDate);
      fd.append("description", description);
      if (billFile) fd.append("bill", billFile);

      const res = await fetch("/api/accounts/transactions", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not post voucher.");
      toast.success(json.message || "Voucher posted!");
      onClose();
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Record Voucher Entry" size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Voucher Type *</Label>
            <Select value={direction} onChange={(e) => setDirection(e.target.value as LedgerDirection)} className="mt-1">
              <option value="INCOME">Receipt / Income</option>
              <option value="EXPENSE">Payment / Expense</option>
              <option value="PAYOUT">Payout</option>
            </Select>
          </div>
          <div><Label>Date *</Label><Input type="date" required value={txnDate} onChange={(e) => setTxnDate(e.target.value)} className="mt-1" /></div>
        </div>
        <div>
          <Label>Cash / Bank Account *</Label>
          <Select required value={accountBookId} onChange={(e) => setAccountBookId(e.target.value)} className="mt-1">
            {allBooks.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.isTrustHq ? "AMKA HQ" : b.college.code} ({formatINR(b.currentBalance)})</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Amount (INR) *</Label><Input type="number" step="0.01" min={1} required value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1" /></div>
          <div>
            <Label>Account Head / Category</Label>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="mt-1">
              <option value="">General</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
        </div>
        <div><Label>Party / Vendor / Student Name</Label><Input value={partyName} onChange={(e) => setPartyName(e.target.value)} className="mt-1" /></div>
        <div><Label>Description / Narration *</Label><Input required value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1" /></div>
        <div>
          <Label>Attach Bill / Receipt (Optional)</Label>
          <input type="file" accept="image/*,.pdf" onChange={(e) => setBillFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Posting…" : "Post Voucher"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ContraTransferModal({
  open,
  onClose,
  allBooks,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  allBooks: AccBookItem[];
  onSaved: () => Promise<void>;
}) {
  const [fromBookId, setFromBookId] = React.useState("");
  const [toBookId, setToBookId] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [txnDate, setTxnDate] = React.useState(getIstDateKey());
  const [remarks, setRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setFromBookId(allBooks[0]?.id || "");
    setToBookId(allBooks[1]?.id || allBooks[0]?.id || "");
    setAmount("");
    setTxnDate(getIstDateKey());
    setRemarks("");
  }, [open, allBooks]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/accounts/contra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromBookId, toBookId, amount: Number(amount), txnDate, remarks }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Transfer failed.");
      toast.success(json.message || "Contra transfer posted!");
      onClose();
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Contra Transfer (Cash ↔ Bank / HQ ↔ College)" size="md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <Label>From Account *</Label>
          <Select required value={fromBookId} onChange={(e) => setFromBookId(e.target.value)} className="mt-1">
            {allBooks.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.isTrustHq ? "HQ" : b.college.code} (Bal: {formatINR(b.currentBalance)})</option>)}
          </Select>
        </div>
        <div>
          <Label>To Account *</Label>
          <Select required value={toBookId} onChange={(e) => setToBookId(e.target.value)} className="mt-1">
            {allBooks.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.isTrustHq ? "HQ" : b.college.code} (Bal: {formatINR(b.currentBalance)})</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Amount (INR) *</Label><Input type="number" step="0.01" min={1} required value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1" /></div>
          <div><Label>Date *</Label><Input type="date" required value={txnDate} onChange={(e) => setTxnDate(e.target.value)} className="mt-1" /></div>
        </div>
        <div><Label>Remarks</Label><Input placeholder="e.g. Cash deposited to HDFC / HQ transfer to college" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1" /></div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Transferring…" : "Post Transfer"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function PassbookDrawer({
  book,
  fyLabel,
  onClose,
}: {
  book: AccBookItem | null;
  fyLabel: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [entries, setEntries] = React.useState<Array<{ id: string; date: string; voucherNo: string; partyName: string; particulars: string; debit: number; credit: number; runningBalance: number }>>([]);
  const [summary, setSummary] = React.useState({ broughtForward: 0, totalCredit: 0, totalDebit: 0, closingBalance: 0 });

  React.useEffect(() => {
    if (!book) return;
    setLoading(true);
    fetch(`/api/accounts/books/${book.id}/passbook?fy=${encodeURIComponent(fyLabel)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        setEntries(j.entries || []);
        if (j.summary) setSummary(j.summary);
      })
      .catch(() => toast.error("Failed to load passbook."))
      .finally(() => setLoading(false));
  }, [book, fyLabel]);

  if (!book) return null;
  const qs = `bookId=${encodeURIComponent(book.id)}&fy=${encodeURIComponent(fyLabel)}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b p-5 bg-slate-50">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{book.name} — Passbook</h2>
            <p className="text-xs text-slate-600">
              {book.scopeLabel} {book.bankName ? `· ${book.bankName}` : ""} {book.accountNoMask ? `· ${book.accountNoMask}` : ""} · {fyLabel}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href={`/api/pdf/accounts?type=passbook&${qs}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white"><Download className="h-3.5 w-3.5" /> PDF</a>
            <a href={`/api/exports/accounts?type=passbook&${qs}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"><FileSpreadsheet className="h-3.5 w-3.5" /> Excel</a>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-4 border-b text-xs">
          <div className="rounded-lg border bg-slate-50 p-2.5"><span className="text-slate-500 block text-[10px]">Opening / B/F</span><strong className="text-sm">{formatINR(summary.broughtForward)}</strong></div>
          <div className="rounded-lg border bg-emerald-50 border-emerald-200 p-2.5"><span className="text-emerald-700 block text-[10px]">Total Credit (In)</span><strong className="text-sm text-emerald-800">{formatINR(summary.totalCredit)}</strong></div>
          <div className="rounded-lg border bg-amber-50 border-amber-200 p-2.5"><span className="text-amber-700 block text-[10px]">Total Debit (Out)</span><strong className="text-sm text-amber-800">{formatINR(summary.totalDebit)}</strong></div>
          <div className="rounded-lg border bg-blue-50 border-blue-200 p-2.5"><span className="text-blue-700 block text-[10px]">Closing Balance</span><strong className="text-sm text-blue-900">{formatINR(summary.closingBalance)}</strong></div>
        </div>

        <div className="flex-1 overflow-auto p-4">
          {loading ? (
            <p className="py-12 text-center text-sm text-slate-500">Loading passbook entries…</p>
          ) : entries.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">No transactions recorded in {fyLabel}.</p>
          ) : (
            <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50 text-slate-600 border-b sticky top-0">
                <tr>
                  <th className="px-3 py-2">Date / Voucher</th>
                  <th className="px-3 py-2">Particulars</th>
                  <th className="px-3 py-2 text-right">Debit (Out)</th>
                  <th className="px-3 py-2 text-right">Credit (In)</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 whitespace-nowrap"><span className="block text-slate-700">{e.date}</span><span className="font-mono text-[10px] text-blue-700">{e.voucherNo}</span></td>
                    <td className="px-3 py-2"><span className="font-medium text-slate-900 block">{e.particulars}</span>{e.partyName && e.partyName !== "—" && <span className="text-[10px] text-slate-500">{e.partyName}</span>}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-800">{e.debit > 0 ? formatINR(e.debit) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{e.credit > 0 ? formatINR(e.credit) : "—"}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums font-bold", e.runningBalance < 0 ? "text-red-700" : "text-slate-900")}>{formatINR(e.runningBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="border-t p-3 flex justify-end bg-slate-50">
          <Badge variant="muted">{entries.length} entries in {fyLabel}</Badge>
        </div>
      </div>
    </div>
  );
}
