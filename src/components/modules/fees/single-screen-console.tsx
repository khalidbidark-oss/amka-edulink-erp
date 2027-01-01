"use client";

import * as React from "react";
import {
  AlertCircle,
  Banknote,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  AcademicCascadeSelector,
  type AcademicCascadeValue,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";
import { StudentPaymentTimelinePanel } from "@/components/shared/StudentPaymentTimelinePanel";
import { doesStudentCourseMatchFilter } from "@/lib/master-course-resolver";
import { formatINR } from "@/lib/utils";
import { getAssignmentMetrics, todayIsoDate, type PaymentModeOption, type StudentGroup } from "./types";

export function SingleScreenFeeConsole({
  studentGroups,
  canCollect,
  canManage,
  onRefresh,
  onOpenLegacyModal,
}: {
  studentGroups: StudentGroup[];
  canCollect: boolean;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onOpenLegacyModal?: (group: StudentGroup) => void;
}) {
  const [masterOptions, setMasterOptions] = React.useState<MasterOptionsPayload | null>(null);
  const [sourceFilter, setSourceFilter] = React.useState<"ALL" | "AMKA_DIRECT" | "COLLEGE_DIRECT">("ALL");
  const [cascade, setCascade] = React.useState<AcademicCascadeValue>({
    collegeId: "ALL",
    sessionId: "ALL",
    courseId: "ALL",
    department: "",
    year: "ALL",
    subjectId: "",
  });
  const [quickQuery, setQuickQuery] = React.useState("");
  const [selectedStudentId, setSelectedStudentId] = React.useState("");

  // Inline Collect Form
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState<PaymentModeOption>("CASH");
  const [referenceNo, setReferenceNo] = React.useState("");
  const [paidAt, setPaidAt] = React.useState(todayIsoDate());
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [lastReceiptUrl, setLastReceiptUrl] = React.useState<string | null>(null);

  // Adjustment & Refund modals
  const [adjModal, setAdjModal] = React.useState(false);
  const [adjType, setAdjType] = React.useState<"SCHOLARSHIP" | "DISCOUNT" | "WAIVER" | "EXTRA_CHARGE">("DISCOUNT");
  const [adjAmount, setAdjAmount] = React.useState("");
  const [adjReason, setAdjReason] = React.useState("");

  const [refundModal, setRefundModal] = React.useState(false);
  const [refundAmount, setRefundAmount] = React.useState("");
  const [refundMethod, setRefundMethod] = React.useState<"BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE">("BANK_TRANSFER");
  const [refundRef, setRefundRef] = React.useState("");
  const [refundReason, setRefundReason] = React.useState("");

  const filteredStudents = React.useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    return studentGroups.filter((g) => {
      const col = masterOptions?.colleges.find((c) => c.id === g.college.id);
      if (sourceFilter === "AMKA_DIRECT" && !col?.is_central_intake) return false;
      if (sourceFilter === "COLLEGE_DIRECT" && col?.is_central_intake) return false;
      if (cascade.collegeId && cascade.collegeId !== "ALL" && g.college.id !== cascade.collegeId) {
        return false;
      }
      if (
        cascade.courseId &&
        cascade.courseId !== "ALL" &&
        !doesStudentCourseMatchFilter({
          studentCourseId: g.student.course?.id || "",
          studentCourseCode: g.student.course.code,
          selectedCourseId: cascade.courseId,
          collegeId: cascade.collegeId || "ALL",
          allCourses: masterOptions?.college_courses ?? [],
        })
      ) {
        return false;
      }
      if (q) {
        const hit =
          g.student.fullName.toLowerCase().includes(q) ||
          g.student.enrollmentNo.toLowerCase().includes(q) ||
          (g.student.phone || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [studentGroups, masterOptions, sourceFilter, cascade, quickQuery]);

  React.useEffect(() => {
    if (!selectedStudentId && filteredStudents.length > 0) {
      setSelectedStudentId(filteredStudents[0].studentId);
    } else if (
      selectedStudentId &&
      filteredStudents.length > 0 &&
      !filteredStudents.some((s) => s.studentId === selectedStudentId)
    ) {
      setSelectedStudentId(filteredStudents[0].studentId);
    }
  }, [filteredStudents, selectedStudentId]);

  const activeGroup = React.useMemo(
    () => studentGroups.find((g) => g.studentId === selectedStudentId) ?? null,
    [studentGroups, selectedStudentId]
  );

  const activeCollegeMeta = React.useMemo(
    () => masterOptions?.colleges.find((c) => c.id === activeGroup?.college.id) ?? null,
    [masterOptions, activeGroup]
  );

  const totalDiscount = React.useMemo(
    () =>
      activeGroup
        ? activeGroup.assignments.reduce((s, a) => s + Number(a.discountAmount || 0), 0)
        : 0,
    [activeGroup]
  );

  async function handleInlineCollect(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGroup) return;
    const payAmt = Number(amount);
    if (!Number.isFinite(payAmt) || payAmt <= 0) {
      return void toast.error("Enter a valid positive payment amount.");
    }

    // Allocate across open installments FIFO
    let left = Math.round(payAmt * 100) / 100;
    const allocations: Array<{ installmentId: string; amount: number }> = [];
    for (const a of activeGroup.assignments) {
      const m = getAssignmentMetrics(a);
      for (const inst of a.installments) {
        if (left <= 0) break;
        const due = Math.max(0, Number(inst.amountDue) + Number(inst.lateFine) - Number(inst.amountPaid));
        if (due <= 0.009) continue;
        const slice = Math.min(left, due);
        allocations.push({ installmentId: inst.id, amount: Math.round(slice * 100) / 100 });
        left = Math.round((left - slice) * 100) / 100;
      }
      if (left <= 0 && m.remaining >= 0) break;
    }

    // If overpayment or zero open installments, attach remaining to first installment so advance splitting handles it
    if (left > 0) {
      const firstInst = activeGroup.assignments[0]?.installments[0];
      if (!firstInst) {
        return void toast.error("No fee assignment found for this student. Assign a fee plan first.");
      }
      const existing = allocations.find((x) => x.installmentId === firstInst.id);
      if (existing) {
        existing.amount = Math.round((existing.amount + left) * 100) / 100;
      } else {
        allocations.push({ installmentId: firstInst.id, amount: left });
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/payments/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocations,
          method,
          paidAt,
          referenceNo: referenceNo.trim(),
          notes: notes.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not save fee collection.");
      toast.success(`Fee collected! Receipt ${json.receiptNo} generated.`);
      setLastReceiptUrl(json.receiptBothUrl || json.receiptPdfUrl || null);
      setAmount("");
      setReferenceNo("");
      setNotes("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGroup) return;
    setSaving(true);
    try {
      const res = await fetch("/api/fees/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: activeGroup.studentId,
          adjustmentType: adjType,
          amount: Number(adjAmount),
          reason: adjReason.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Adjustment failed.");
      toast.success(json.message || "Adjustment applied!");
      setAdjModal(false);
      setAdjAmount("");
      setAdjReason("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGroup) return;
    setSaving(true);
    try {
      const res = await fetch("/api/fees/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: activeGroup.studentId,
          amount: Number(refundAmount),
          method: refundMethod,
          referenceNo: refundRef.trim(),
          reason: refundReason.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Refund failed.");
      toast.success(json.message || "Refund posted!");
      setRefundModal(false);
      setRefundAmount("");
      setRefundReason("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Unified Lookup Bar (Agent-Free) */}
      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <Label>Quick Student Search</Label>
            <div className="relative mt-1">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                placeholder="Name, Reg No. or Mobile..."
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                className="pl-8 text-xs"
              />
            </div>
          </div>
          <div className="lg:col-span-2">
            <Label>Source</Label>
            <Select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as "ALL" | "AMKA_DIRECT" | "COLLEGE_DIRECT")}
              className="mt-1 text-xs"
            >
              <option value="ALL">All Sources</option>
              <option value="AMKA_DIRECT">AMKA EduLink Direct</option>
              <option value="COLLEGE_DIRECT">Affiliated College</option>
            </Select>
          </div>
          <div className="lg:col-span-7">
            <AcademicCascadeSelector
              showCollege
              showSession
              showCourse
              allowAllOption
              onOptionsLoaded={setMasterOptions}
              value={cascade}
              onChange={setCascade}
              gridClassName="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
          <div className="flex-1">
            <Label>Select Student ({filteredStudents.length} matched)</Label>
            <Select
              value={selectedStudentId}
              onChange={(e) => {
                setSelectedStudentId(e.target.value);
                setLastReceiptUrl(null);
              }}
              className="mt-1 text-xs font-semibold"
            >
              {filteredStudents.length === 0 ? (
                <option value="">No matching students</option>
              ) : (
                filteredStudents.map((g) => (
                  <option key={g.studentId} value={g.studentId}>
                    {g.student.fullName} ({g.student.enrollmentNo}) · {g.college.code} · Due: {formatINR(g.totalPending)}
                  </option>
                ))
              )}
            </Select>
          </div>
          {activeGroup && onOpenLegacyModal && (
            <Button size="sm" variant="outline" onClick={() => onOpenLegacyModal(activeGroup)}>
              Head-Wise Split Collector
            </Button>
          )}
        </div>
      </Card>

      {activeGroup && (
        <>
          {/* Live Summary Strip */}
          <Card className="p-4 space-y-3 border-blue-200 bg-gradient-to-r from-blue-50/60 via-white to-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">{activeGroup.student.fullName}</h3>
                <Badge variant="info">{activeGroup.student.enrollmentNo}</Badge>
                <Badge variant="muted">{activeGroup.college.name}</Badge>
                {activeCollegeMeta?.is_central_intake ? (
                  <Badge variant="warning">
                    AMKA EduLink Central Intake — Payments Post to Advance Liability
                  </Badge>
                ) : (
                  <Badge variant="success">Allocated College</Badge>
                )}
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setAdjModal(true)}>
                    <Plus className="h-3.5 w-3.5" /> Scholarship / Discount / Extra
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setRefundModal(true)}>
                    <RotateCcw className="h-3.5 w-3.5" /> Issue Refund
                  </Button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-slate-500">Agreed Net Fee</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{formatINR(activeGroup.totalBilled)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-slate-500">Discount / Waiver</p>
                <p className="text-sm font-bold text-indigo-700 mt-0.5">{formatINR(totalDiscount)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-slate-500">Total Paid</p>
                <p className="text-sm font-bold text-emerald-700 mt-0.5">{formatINR(activeGroup.totalPaid)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-slate-500">Pending Due</p>
                <p className="text-sm font-bold text-amber-700 mt-0.5">{formatINR(activeGroup.totalPending)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-slate-500">Channel</p>
                <p className="text-sm font-bold text-blue-900 mt-0.5">
                  {activeCollegeMeta?.is_central_intake ? "AMKA Direct" : "College Direct"}
                </p>
              </div>
            </div>
          </Card>

          {/* Inline Collect Form */}
          {canCollect && (
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Banknote className="h-4 w-4 text-emerald-700" /> Collect Fee (Single-Screen Entry)
                </h4>
                {lastReceiptUrl && (
                  <a
                    href={lastReceiptUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Last Receipt PDF
                  </a>
                )}
              </div>
              <form onSubmit={handleInlineCollect} className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs">
                <div>
                  <Label>Amount (₹) *</Label>
                  <Input
                    type="number"
                    min={1}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={String(activeGroup.totalPending || 5000)}
                    className="mt-1"
                    required
                  />
                </div>
                <div>
                  <Label>Payment Mode *</Label>
                  <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentModeOption)} className="mt-1">
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI / QR</option>
                    <option value="BANK_TRANSFER">NEFT / RTGS / IMPS</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="DD">Demand Draft</option>
                  </Select>
                </div>
                <div>
                  <Label>UTR / Reference No.</Label>
                  <Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="Optional UTR" className="mt-1" />
                </div>
                <div>
                  <Label>Payment Date *</Label>
                  <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className="mt-1" required />
                </div>
                <div>
                  <Label>Remarks</Label>
                  <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Counter remarks" className="mt-1" />
                </div>
                <div>
                  <Button type="submit" disabled={saving} className="w-full">
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
                    Save &amp; PDF Receipt
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Live Student Pay Record Directly Underneath */}
          <StudentPaymentTimelinePanel studentId={activeGroup.studentId} showInternalStrip={false} />
        </>
      )}

      {/* Adjustment Modal */}
      <Modal open={adjModal} onClose={() => setAdjModal(false)} title="Fee Adjustment (Scholarship / Discount / Extra Charge)">
        <form onSubmit={submitAdjustment} className="space-y-3 text-xs">
          <div>
            <Label>Adjustment Type *</Label>
            <Select value={adjType} onChange={(e) => setAdjType(e.target.value as typeof adjType)} className="mt-1">
              <option value="DISCOUNT">Discount / Concession (Cr Receivable)</option>
              <option value="SCHOLARSHIP">Scholarship (Cr Receivable)</option>
              <option value="WAIVER">Fee Waiver (Cr Receivable)</option>
              <option value="EXTRA_CHARGE">Extra Charge (Dr Receivable)</option>
            </Select>
          </div>
          <div>
            <Label>Amount (₹) *</Label>
            <Input type="number" min={1} step="0.01" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} className="mt-1" required />
          </div>
          <div>
            <Label>Reason *</Label>
            <Input value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Merit scholarship / approved concession..." className="mt-1" required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdjModal(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Post Adjustment"}</Button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal open={refundModal} onClose={() => setRefundModal(false)} title="Issue Student Fee Refund">
        <form onSubmit={submitRefund} className="space-y-3 text-xs">
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-amber-900 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Refunds are validated against available Student Advance Fee Liability (`2020`).
          </div>
          <div>
            <Label>Refund Amount (₹) *</Label>
            <Input type="number" min={1} step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} className="mt-1" required />
          </div>
          <div>
            <Label>Refund Mode *</Label>
            <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as typeof refundMethod)} className="mt-1">
              <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="CHEQUE">Cheque</option>
            </Select>
          </div>
          <div>
            <Label>UTR / Cheque Reference</Label>
            <Input value={refundRef} onChange={(e) => setRefundRef(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label>Reason *</Label>
            <Input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Admission cancelled / excess advance..." className="mt-1" required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRefundModal(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Posting..." : "Post Refund Voucher"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
