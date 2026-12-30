"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  IndianRupee,
  Layers,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  StatCard,
  TableSkeleton,
} from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import type { UserRole } from "@prisma/client";
import { CollectPaymentModal } from "./fees/collect-payment-modal";
import { StudentPaymentTimelinePanel } from "@/components/shared/StudentPaymentTimelinePanel";
import { YearFeeBuilderModal } from "./courses/year-fee-builder-modal";
import {
  DeletePaymentModal,
  EditPaymentModal,
  type PaymentActionTarget,
} from "./fees/payment-admin-modals";
import {
  buildWhatsAppShareUrl,
  formatMethodLabel,
  getAssignmentMetrics,
  groupAssignmentsByStudent,
  groupAssignmentsByYear,
  todayIsoDate,
  type AssignmentRow,
  type StudentGroup,
} from "./fees/types";

interface FeeHeadRow {
  id: string;
  code: string;
  name: string;
  frequency?: "ANNUAL" | "ONE_TIME_YEAR_1" | "OPTIONAL";
  eligibilityScope?: string;
  isActive?: boolean;
  isRecurring: boolean;
  college: { id: string; code: string; name: string };
}

interface YearFeeTemplateRow {
  id: string;
  yearNumber: number;
  yearLabel: string;
  totalAmount: string;
  college: { id: string; code: string; name: string };
  course: { id: string; code: string; name: string; durationMonths: number };
  session: { id: string; label: string };
  items: Array<{ id: string; headName: string; amount: string; frequency: string }>;
}

interface FeeTemplateRow {
  id: string;
  title: string;
  totalAmount: string;
  installmentsCount: number;
  college: { id: string; code: string; name: string };
  course: { id: string; code: string; name: string };
  session: { id: string; label: string };
}

interface DayBookPaymentRow {
  id: string;
  amount: string;
  method: string;
  status: string;
  referenceNo: string | null;
  notes: string | null;
  receivedByName: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  college: { code: string };
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    course: { code: string; name: string };
  };
  receipt: { id: string; receiptNo: string } | null;
  allocations: Array<{
    amount: string;
    installment: { assignment: { title: string } };
  }>;
}

type FeesTab = "accounts" | "heads" | "receipts" | "dues" | "daybook";

export function FeesClient({
  role,
  isSuperAdmin,
  collectorName,
  canManage,
  canPay,
  canExport,
  colleges,
  courses,
  sessions,
  initialTab = "accounts",
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  collectorName: string;
  canManage: boolean;
  canPay: boolean;
  canExport: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{ id: string; name: string; code: string; collegeId: string }>;
  sessions: Array<{ id: string; label: string; collegeId: string | null }>;
  initialTab?: FeesTab;
}) {
  const [tab, setTab] = React.useState<FeesTab>(initialTab);
  const [minPendingFilter, setMinPendingFilter] = React.useState("");
  const [items, setItems] = React.useState<AssignmentRow[]>([]);
  const [heads, setHeads] = React.useState<FeeHeadRow[]>([]);
  const [templates, setTemplates] = React.useState<FeeTemplateRow[]>([]);
  const [yearTemplates, setYearTemplates] = React.useState<YearFeeTemplateRow[]>([]);
  const [builderCourse, setBuilderCourse] = React.useState<{
    id: string;
    name: string;
    code: string;
    collegeId: string;
    durationMonths: number;
  } | null>(null);
  const [editHeadTarget, setEditHeadTarget] = React.useState<FeeHeadRow | null>(null);
  const [daybook, setDaybook] = React.useState<DayBookPaymentRow[]>([]);
  const [daybookTotals, setDaybookTotals] = React.useState({
    cash: 0,
    upi: 0,
    bank: 0,
    cheque: 0,
    card: 0,
    online: 0,
    netCollected: 0,
    voidedTotal: 0,
    count: 0,
  });
  const [students, setStudents] = React.useState<
    Array<{ id: string; fullName: string; enrollmentNo: string; collegeId?: string }>
  >([]);
  const [summary, setSummary] = React.useState({
    totalBilled: 0,
    totalCollected: 0,
    totalPending: 0,
    todayTotal: 0,
    todayCash: 0,
    todayDigital: 0,
  });

  const [search, setSearch] = React.useState("");
  const [duesOnly, setDuesOnly] = React.useState(false);
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [expandedStudents, setExpandedStudents] = React.useState<Record<string, boolean>>({});
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Day Book filters
  const [dbFrom, setDbFrom] = React.useState(todayIsoDate());
  const [dbTo, setDbTo] = React.useState(todayIsoDate());
  const [dbMethod, setDbMethod] = React.useState("");
  const [dbCollector, setDbCollector] = React.useState("");
  const [dbLoading, setDbLoading] = React.useState(false);

  // Modals
  const [collectState, setCollectState] = React.useState<{
    studentName: string;
    enrollmentNo: string;
    assignments: AssignmentRow[];
    defaultAssignmentId?: string | null;
  } | null>(null);
  const [ledgerStudent, setLedgerStudent] = React.useState<StudentGroup | null>(null);
  const [assignModal, setAssignModal] = React.useState(false);
  const [bulkModal, setBulkModal] = React.useState(false);
  const [editFeeTarget, setEditFeeTarget] = React.useState<AssignmentRow | null>(null);
  const [headModal, setHeadModal] = React.useState(false);
  const [voidTarget, setVoidTarget] = React.useState<DayBookPaymentRow | null>(null);
  const [editPaymentTarget, setEditPaymentTarget] =
    React.useState<PaymentActionTarget | null>(null);
  const [deletePaymentTarget, setDeletePaymentTarget] =
    React.useState<PaymentActionTarget | null>(null);

  const strictSuperAdmin =
    isSuperAdmin && String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";

  const [submitting, setSubmitting] = React.useState(false);
  const [voidAction, setVoidAction] = React.useState<"VOID" | "REFUND">("VOID");
  const [voidReason, setVoidReason] = React.useState("");

  const [assignForm, setAssignForm] = React.useState({
    studentId: "",
    title: "Annual Tuition Fee 2025-26",
    grossAmount: "",
    discountAmount: "0",
    discountReason: "",
    paymentType: "FLEXIBLE" as "FLEXIBLE" | "FIXED",
    installmentsCount: "2",
    firstDueDate: "",
  });

  const [editFeeForm, setEditFeeForm] = React.useState({
    title: "",
    grossAmount: "",
    discountAmount: "0",
    discountReason: "",
    dueDate: "",
  });
  const [editFeeError, setEditFeeError] = React.useState<string | null>(null);

  const [bulkForm, setBulkForm] = React.useState({
    feeStructureId: "",
    collegeId: "",
    courseId: "",
    sessionId: "",
    title: "",
    grossAmount: "",
    discountAmount: "0",
    discountReason: "",
    dueDate: "",
  });

  const [headForm, setHeadForm] = React.useState({
    collegeId: "",
    name: "",
    code: "",
    frequency: "ANNUAL" as "ANNUAL" | "ONE_TIME_YEAR_1" | "OPTIONAL",
    eligibilityScope: "ALL" as "ALL" | "NON_KARNATAKA",
    isRecurring: true,
    isActive: true,
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        ...(search ? { search } : {}),
        ...(duesOnly ? { duesOnly: "true" } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
      });
      const [aRes, hRes, tRes, ytRes] = await Promise.all([
        fetch(`/api/fees/assignments?${qs}`, { cache: "no-store" }),
        fetch(`/api/fees/heads?includeInactive=true${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`, { cache: "no-store" }),
        fetch("/api/fee-structures?limit=100", { cache: "no-store" }),
        fetch(`/api/fee-structures/year-wise${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`, { cache: "no-store" }),
      ]);

      const aJson = await aRes.json();
      if (!aRes.ok) throw new Error(aJson.error || "Failed to load student fees");
      setItems(aJson.data ?? []);
      setSummary(
        aJson.summary ?? {
          totalBilled: 0,
          totalCollected: 0,
          totalPending: 0,
          todayTotal: 0,
          todayCash: 0,
          todayDigital: 0,
        }
      );

      const hJson = await hRes.json();
      if (hRes.ok) setHeads(hJson.data ?? []);

      const tJson = await tRes.json();
      if (tRes.ok) setTemplates(tJson.data ?? []);

      const ytJson = await ytRes.json();
      if (ytRes.ok) setYearTemplates(ytJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [search, duesOnly, collegeFilter]);

  const loadDayBook = React.useCallback(
    async (allDates = false) => {
      setDbLoading(true);
      try {
        const qs = new URLSearchParams({
          ...(collegeFilter ? { collegeId: collegeFilter } : {}),
          ...(dbMethod ? { method: dbMethod } : {}),
          ...(dbCollector ? { collector: dbCollector } : {}),
          ...(!allDates && dbFrom ? { from: dbFrom } : {}),
          ...(!allDates && dbTo ? { to: dbTo } : {}),
        });
        const res = await fetch(`/api/fees/daybook?${qs}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) {
          toast.error(json.error || "Failed to load payment register");
          return;
        }
        setDaybook(json.data ?? []);
        setDaybookTotals(
          json.totals ?? {
            cash: 0,
            upi: 0,
            bank: 0,
            cheque: 0,
            card: 0,
            online: 0,
            netCollected: 0,
            voidedTotal: 0,
            count: 0,
          }
        );
      } catch {
        toast.error("Network error while loading payments.");
      } finally {
        setDbLoading(false);
      }
    },
    [collegeFilter, dbFrom, dbTo, dbMethod, dbCollector]
  );

  React.useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (tab === "receipts") {
      loadDayBook(true);
    } else if (tab === "daybook") {
      loadDayBook(false);
    }
  }, [tab, loadDayBook]);

  React.useEffect(() => {
    if (!canManage) return;
    fetch("/api/students?limit=500", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setStudents(j.data ?? []))
      .catch(() => undefined);
  }, [canManage]);

  const studentGroups = React.useMemo(() => groupAssignmentsByStudent(items), [items]);

  // Keep open ledger modal synced after payment/edit/delete
  React.useEffect(() => {
    setLedgerStudent((prev) =>
      prev ? studentGroups.find((g) => g.studentId === prev.studentId) ?? null : null
    );
  }, [studentGroups]);

  async function refreshAll() {
    await load();
    if (tab === "receipts") await loadDayBook(true);
    if (tab === "daybook") await loadDayBook(false);
  }

  async function submitAssign(e: React.FormEvent) {
    e.preventDefault();
    const gross = Number(assignForm.grossAmount) || 0;
    const disc = Number(assignForm.discountAmount) || 0;
    if (disc > gross) {
      toast.error("Discount cannot exceed gross amount.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/fees/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: assignForm.studentId,
          title: assignForm.title,
          grossAmount: gross,
          discountAmount: disc,
          discountReason: assignForm.discountReason,
          paymentType: assignForm.paymentType,
          installmentsCount:
            assignForm.paymentType === "FIXED" ? Number(assignForm.installmentsCount) || 2 : 1,
          firstDueDate: assignForm.firstDueDate || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not assign fee.");
        return;
      }
      toast.success("Fee assigned successfully!");
      setAssignModal(false);
      await refreshAll();
    } finally {
      setSubmitting(false);
    }
  }

  function openEditFee(a: AssignmentRow) {
    setEditFeeError(null);
    setEditFeeForm({
      title: a.title,
      grossAmount: String(Number(a.grossAmount)),
      discountAmount: String(Number(a.discountAmount)),
      discountReason: a.discountReason ?? "",
      dueDate: a.installments[0]?.dueDate ? a.installments[0].dueDate.slice(0, 10) : "",
    });
    setEditFeeTarget(a);
  }

  async function submitEditFee(e: React.FormEvent) {
    e.preventDefault();
    if (!editFeeTarget) return;
    setEditFeeError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/fees/assignments/${editFeeTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editFeeForm.title.trim(),
          grossAmount: Number(editFeeForm.grossAmount),
          discountAmount: Number(editFeeForm.discountAmount || 0),
          discountReason: editFeeForm.discountReason.trim(),
          dueDate: editFeeForm.dueDate || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditFeeError(json.error || "Could not update fee.");
        toast.error(json.error || "Could not update fee.");
        return;
      }
      toast.success("Assigned fee updated!");
      setEditFeeTarget(null);
      await refreshAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteUnpaidFee(a: AssignmentRow) {
    if (!confirm(`Delete unpaid fee "${a.title}" for ${a.student.fullName}?`)) return;
    try {
      const res = await fetch(`/api/fees/assignments/${a.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not delete fee.");
        return;
      }
      toast.success(`Deleted "${a.title}".`);
      await refreshAll();
    } catch {
      toast.error("Network error.");
    }
  }

  async function submitVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/payments/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: voidAction, reason: voidReason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not reverse payment.");
        return;
      }
      toast.success(json.message || "Payment reversed cleanly.");
      setVoidTarget(null);
      setVoidReason("");
      await refreshAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitBulkAssign(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/fees/assignments/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feeStructureId: bulkForm.feeStructureId || null,
          collegeId: bulkForm.collegeId || null,
          courseId: bulkForm.courseId || null,
          sessionId: bulkForm.sessionId || null,
          title: bulkForm.title.trim(),
          grossAmount: Number(bulkForm.grossAmount),
          discountAmount: Number(bulkForm.discountAmount || 0),
          discountReason: bulkForm.discountReason.trim(),
          dueDate: bulkForm.dueDate || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Bulk assign failed.");
        return;
      }
      toast.success(json.message || "Bulk assignment complete!");
      setBulkModal(false);
      await refreshAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function seedStandardHeads() {
    try {
      const res = await fetch("/api/fees/heads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seedStandard: true, collegeId: collegeFilter || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to seed fee heads.");
        return;
      }
      toast.success(json.message || "Standard fee heads added.");
      await refreshAll();
    } catch {
      toast.error("Network error.");
    }
  }

  async function submitHead(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const url = editHeadTarget ? `/api/fees/heads/${editHeadTarget.id}` : "/api/fees/heads";
      const method = editHeadTarget ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...headForm,
          isRecurring: headForm.frequency === "ANNUAL",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save fee head.");
        return;
      }
      toast.success(editHeadTarget ? "Fee head updated!" : "Fee head created!");
      setHeadModal(false);
      setEditHeadTarget(null);
      await refreshAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteFeeHead(id: string, name: string) {
    if (!confirm(`Delete fee head "${name}"?`)) return;
    const res = await fetch(`/api/fees/heads/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Fee head deleted.");
      await refreshAll();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Delete failed.");
    }
  }

  const daybookExportUrl = `/api/exports/fees-daybook?${new URLSearchParams({
    ...(collegeFilter ? { collegeId: collegeFilter } : {}),
    ...(dbFrom ? { from: dbFrom } : {}),
    ...(dbTo ? { to: dbTo } : {}),
    ...(dbMethod ? { method: dbMethod } : {}),
  }).toString()}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fee Collection
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "STUDENT"
              ? "View your consolidated fee balance, pay online, and download official PDF receipts."
              : "Daily Cash / UPI counter, student year-wise ledgers, dual-copy receipts & pending dues."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {role !== "STUDENT" && (
            <Link href="/fee-structure">
              <Button variant="outline" size="sm">
                Fee Structure <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          )}
          {canExport && (
            <a href={`/api/exports/dues${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`}>
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" /> Dues Excel
              </Button>
            </a>
          )}
          {canManage && (
            <>
              {isSuperAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setBulkForm({
                      feeStructureId: "",
                      collegeId: collegeFilter || colleges[0]?.id || "",
                      courseId: "",
                      sessionId: "",
                      title: "",
                      grossAmount: "",
                      discountAmount: "0",
                      discountReason: "",
                      dueDate: "",
                    });
                    setBulkModal(true);
                  }}
                >
                  <Layers className="h-3.5 w-3.5" /> Bulk Assign
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => {
                  setAssignForm({
                    studentId: students[0]?.id ?? "",
                    title: "Annual Tuition Fee 2025-26",
                    grossAmount: "",
                    discountAmount: "0",
                    discountReason: "",
                    paymentType: "FLEXIBLE",
                    installmentsCount: "2",
                    firstDueDate: "",
                  });
                  setAssignModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Assign Fee
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Billed"
          value={formatINR(summary.totalBilled)}
          hint="All fee heads incl. fines"
          icon={<IndianRupee className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Total Collected"
          value={formatINR(summary.totalCollected)}
          hint="Synced to Accounts & Ledgers"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Pending Dues"
          value={formatINR(summary.totalPending)}
          hint={`${studentGroups.filter((g) => g.totalPending > 0.01).length} student(s) with balance`}
          icon={<Wallet className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Today's Collection"
          value={formatINR(summary.todayTotal)}
          hint={`Cash ${formatINR(summary.todayCash)} · Digital ${formatINR(summary.todayDigital)}`}
          icon={<Calendar className="h-5 w-5" />}
          accent="indigo"
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* 4 Focused Counter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2.5">
        {(
          [
            { id: "accounts", label: `1. Collect Fee (${studentGroups.length})`, icon: Wallet },
            { id: "receipts", label: "2. Receipts Register", icon: History },
            ...(role !== "STUDENT"
              ? [
                  {
                    id: "dues",
                    label: `3. Pending Dues (${studentGroups.filter((g) => g.totalPending > 0.01).length})`,
                    icon: AlertCircle,
                  },
                  { id: "daybook", label: "4. Daily Collection Summary", icon: FileSpreadsheet },
                ]
              : []),
          ] as Array<{ id: FeesTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <Button
              key={t.id}
              variant={tab === t.id ? "default" : "ghost"}
              size="sm"
              onClick={() => setTab(t.id)}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </Button>
          );
        })}
      </div>

      {/* Shared Search / Filter bar for Accounts & Heads */}
      {(tab === "accounts" || tab === "heads") && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          {role !== "STUDENT" && (
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search student name, ID, or fee title..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          )}
          {isSuperAdmin && (
            <Select
              value={collegeFilter}
              onChange={(e) => setCollegeFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="">All Colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          )}
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={duesOnly}
              onChange={(e) => setDuesOnly(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Pending dues only
          </label>
        </div>
      )}

      {/* TAB 1: Student-Wise Consolidated Fee Accounts (DEFAULT) */}
      {tab === "accounts" && (
        <Card>
          {loading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : studentGroups.length === 0 ? (
            <EmptyState
              title="No student fee accounts found"
              description="Click Assign Fee or Bulk Assign to start tracking student dues."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">College / Course</th>
                    <th className="px-4 py-3 font-medium text-center">Fee Heads</th>
                    <th className="px-4 py-3 font-medium text-right">Total Net</th>
                    <th className="px-4 py-3 font-medium text-right">Total Paid</th>
                    <th className="px-4 py-3 font-medium text-right">Pending Balance</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentGroups.map((g) => {
                    const isOpen = Boolean(expandedStudents[g.studentId]);
                    return (
                      <React.Fragment key={g.studentId}>
                        <tr className="hover:bg-slate-50/80">
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStudents((prev) => ({
                                  ...prev,
                                  [g.studentId]: !prev[g.studentId],
                                }))
                              }
                              className="flex items-center gap-2 text-left cursor-pointer"
                            >
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4 text-blue-700 shrink-0" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                              )}
                              <div>
                                <p className="font-semibold text-slate-900">{g.student.fullName}</p>
                                <p className="font-mono text-xs text-blue-700">
                                  {g.student.enrollmentNo}
                                </p>
                              </div>
                            </button>
                          </td>
                          <td className="px-4 py-3.5 text-xs">
                            <Badge variant="info">{g.college.code}</Badge>
                            <p className="mt-0.5 text-slate-600">{g.student.course.code} · {g.student.session.label}</p>
                          </td>
                          <td className="px-4 py-3.5 text-center text-xs font-medium text-slate-700">
                            {g.assignments.length} {g.assignments.length === 1 ? "head" : "heads"}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-slate-900">
                            {formatINR(g.totalBilled)}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-emerald-700">
                            {formatINR(g.totalPaid)}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums font-bold text-amber-700">
                            {formatINR(g.totalPending)}
                          </td>
                          <td className="px-4 py-3.5">
                            <Badge
                              variant={
                                g.status === "Paid"
                                  ? "success"
                                  : g.status === "Partial"
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {g.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex gap-1.5">
                              {(canPay || canManage) && (
                                <Button
                                  size="sm"
                                  disabled={g.totalPending <= 0.01}
                                  onClick={() =>
                                    setCollectState({
                                      studentName: g.student.fullName,
                                      enrollmentNo: g.student.enrollmentNo,
                                      assignments: g.assignments,
                                    })
                                  }
                                >
                                  <CreditCard className="h-3.5 w-3.5" />+ Collect
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setLedgerStudent(g)}
                              >
                                <History className="h-3.5 w-3.5" /> View Ledger
                              </Button>
                            </div>
                          </td>
                        </tr>

                        {/* Expanded per-head breakdown */}
                        {isOpen && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={8} className="px-6 py-3">
                              <div className="space-y-1.5">
                                {g.assignments.map((a) => {
                                  const m = getAssignmentMetrics(a);
                                  return (
                                    <div
                                      key={a.id}
                                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                                    >
                                      <div>
                                        <p className="font-semibold text-slate-900">{a.title}</p>
                                        <p className="text-[11px] text-slate-500">
                                          Net {formatINR(m.totalBilled)} · Paid{" "}
                                          <span className="text-emerald-700 font-semibold">{formatINR(m.totalPaid)}</span> · Due{" "}
                                          <span className="text-amber-700 font-semibold">{formatINR(m.remaining)}</span>
                                          {Number(a.discountAmount) > 0 && ` · Discount ${formatINR(a.discountAmount)}`}
                                        </p>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge variant={m.status === "Paid" ? "success" : m.status === "Partial" ? "warning" : "danger"}>
                                          {m.status}
                                        </Badge>
                                        {(canPay || canManage) && m.remaining > 0.01 && (
                                          <Button
                                            size="sm"
                                            onClick={() =>
                                              setCollectState({
                                                studentName: g.student.fullName,
                                                enrollmentNo: g.student.enrollmentNo,
                                                assignments: g.assignments,
                                                defaultAssignmentId: a.id,
                                              })
                                            }
                                          >
                                            + Collect
                                          </Button>
                                        )}
                                        {isSuperAdmin && (
                                          <>
                                            <Button size="sm" variant="outline" onClick={() => openEditFee(a)}>
                                              <Pencil className="h-3 w-3" /> Edit
                                            </Button>
                                            {m.totalPaid <= 0.01 && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                className="text-red-700 border-red-200 hover:bg-red-50"
                                                onClick={() => deleteUnpaidFee(a)}
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </Button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 2: All Fee Heads Master + Flat Assigned Fee Ledger */}
      {tab === "heads" && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Fee Heads Master ({heads.length})
              </h2>
              {canManage && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={seedStandardHeads}>
                    <Sparkles className="h-3.5 w-3.5" /> Seed Standard Heads
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditHeadTarget(null);
                      setHeadForm({
                        collegeId: collegeFilter || colleges[0]?.id || "",
                        name: "",
                        code: "",
                        frequency: "ANNUAL",
                        eligibilityScope: "ALL",
                        isRecurring: true,
                        isActive: true,
                      });
                      setHeadModal(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Fee Head
                  </Button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {heads.length === 0 ? (
                <p className="text-xs text-slate-500">Click &ldquo;Seed Standard Heads&rdquo; to instantly add all 10 standard Indian college fee heads.</p>
              ) : (
                heads.map((h) => (
                  <div
                    key={h.id}
                    className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                      h.isActive === false
                        ? "border-slate-200 bg-slate-100 text-slate-400"
                        : "border-slate-200 bg-slate-50 text-slate-800"
                    }`}
                  >
                    <span className="font-semibold">{h.name}</span>
                    <span className="font-mono text-[10px] text-slate-500">({h.code} · {h.college.code})</span>
                    {h.frequency === "ONE_TIME_YEAR_1" && (
                      <Badge variant="info" className="text-[9px] px-1.5 py-0">1st Yr Only</Badge>
                    )}
                    {h.frequency === "ANNUAL" && (
                      <Badge variant="success" className="text-[9px] px-1.5 py-0">Annual</Badge>
                    )}
                    {h.frequency === "OPTIONAL" && (
                      <Badge variant="muted" className="text-[9px] px-1.5 py-0">Optional</Badge>
                    )}
                    {h.eligibilityScope === "NON_KARNATAKA" && (
                      <Badge variant="warning" className="text-[9px] px-1.5 py-0">Non-KA</Badge>
                    )}
                    {isSuperAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditHeadTarget(h);
                            setHeadForm({
                              collegeId: h.college.id,
                              name: h.name,
                              code: h.code,
                              frequency: h.frequency ?? (h.isRecurring ? "ANNUAL" : "ONE_TIME_YEAR_1"),
                              eligibilityScope: h.eligibilityScope === "NON_KARNATAKA" ? "NON_KARNATAKA" : "ALL",
                              isRecurring: h.isRecurring,
                              isActive: h.isActive !== false,
                            });
                            setHeadModal(true);
                          }}
                          className="text-slate-400 hover:text-blue-700 cursor-pointer"
                          title="Edit fee head"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteFeeHead(h.id, h.name)}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete fee head"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Fee Head / Title</th>
                    <th className="px-4 py-3 font-medium text-right">Net Fee</th>
                    <th className="px-4 py-3 font-medium text-right">Paid</th>
                    <th className="px-4 py-3 font-medium text-right">Pending</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isSuperAdmin && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {items.map((a) => {
                    const m = getAssignmentMetrics(a);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                          <p className="font-mono text-[11px] text-blue-700">{a.student.enrollmentNo}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-800">{a.title}</p>
                          {Number(a.discountAmount) > 0 && (
                            <p className="text-[11px] text-emerald-700">Discount: {formatINR(a.discountAmount)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(m.totalBilled)}</td>
                        <td className="px-4 py-3 text-right text-emerald-700 font-semibold tabular-nums">{formatINR(m.totalPaid)}</td>
                        <td className="px-4 py-3 text-right text-amber-700 font-bold tabular-nums">{formatINR(m.remaining)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={m.status === "Paid" ? "success" : m.status === "Partial" ? "warning" : "danger"}>{m.status}</Badge>
                        </td>
                        {isSuperAdmin && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex gap-1">
                              <Button size="sm" variant="outline" onClick={() => openEditFee(a)}>Edit</Button>
                              {m.totalPaid <= 0.01 && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-red-700 border-red-200 hover:bg-red-50"
                                  onClick={() => deleteUnpaidFee(a)}
                                >
                                  Delete
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: Payment History & Receipts */}
      {tab === "receipts" && (
        <Card>
          {dbLoading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : daybook.length === 0 ? (
            <EmptyState
              title="No payments recorded yet"
              description="Collected payments and official receipts will appear here immediately."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Receipt / Date</th>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Fee Heads</th>
                    <th className="px-4 py-3 font-medium">Mode / Ref</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {daybook.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-semibold text-blue-800">{p.receipt?.receiptNo ?? "—"}</p>
                        <p className="text-slate-500">{formatDate(p.paidAt ?? p.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{p.student.fullName}</p>
                        <p className="text-slate-500">{p.student.enrollmentNo} · {p.college.code}</p>
                      </td>
                      <td className="px-4 py-3 max-w-[200px]">
                        <p className="truncate text-slate-700">
                          {p.allocations.map((a) => a.installment.assignment.title).join(", ")}
                        </p>
                        {p.receivedByName && (
                          <p className="text-[10px] text-slate-400">By: {p.receivedByName}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="muted">{formatMethodLabel(p.method)}</Badge>
                        {p.referenceNo && <p className="font-mono text-[10px] text-slate-500 mt-0.5">{p.referenceNo}</p>}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        {formatINR(p.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            p.status === "CAPTURED"
                              ? "success"
                              : p.status === "VOIDED" || p.status === "REFUNDED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {p.status}
                        </Badge>
                        {p.voidReason && (
                          <p className="text-[10px] text-red-600 max-w-[140px] truncate">{p.voidReason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          {p.receipt && (
                            <>
                              <a
                                href={`/api/pdf/receipts/${p.receipt.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Download Dual-Copy A4 Receipt PDF (Student + College Copy)"
                                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                <Download className="h-3 w-3" /> PDF
                              </a>
                              <a
                                href={`/receipts/${p.receipt.id}/print`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Print Dual-Copy A4 Receipt (Student + College Copy)"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Printer className="h-3 w-3" /> Print
                              </a>
                            </>
                          )}
                          <a
                            href={buildWhatsAppShareUrl(
                              p.student.phone,
                              `AMKA EduLink Receipt ${p.receipt?.receiptNo ?? ""}: Received ${formatINR(p.amount)} from ${p.student.fullName} (${p.method}).`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-emerald-700 hover:bg-emerald-100"
                            title="Share on WhatsApp"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                          {strictSuperAdmin && p.status === "CAPTURED" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setEditPaymentTarget({
                                    paymentId: p.id,
                                    receiptNo: p.receipt?.receiptNo ?? null,
                                    studentName: `${p.student.fullName} (${p.student.enrollmentNo})`,
                                    amount: Number(p.amount),
                                    method: p.method,
                                    paidAt: p.paidAt ?? p.createdAt,
                                  })
                                }
                                title="Edit Paid Fee Entry (Super Admin)"
                              >
                                <Pencil className="h-3 w-3" /> Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-red-700 border-red-200 hover:bg-red-50"
                                onClick={() => {
                                  setVoidAction("VOID");
                                  setVoidReason("");
                                  setVoidTarget(p);
                                }}
                              >
                                <Ban className="h-3 w-3" /> Void
                              </Button>
                            </>
                          )}
                          {strictSuperAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() =>
                                setDeletePaymentTarget({
                                  paymentId: p.id,
                                  receiptNo: p.receipt?.receiptNo ?? null,
                                  studentName: `${p.student.fullName} (${p.student.enrollmentNo})`,
                                  amount: Number(p.amount),
                                  method: p.method,
                                  paidAt: p.paidAt ?? p.createdAt,
                                })
                              }
                              title="Delete Wrong Paid Fee Entry (Super Admin)"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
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
      )}

      {/* TAB 3: Pending Dues & Defaulters List */}
      {tab === "dues" && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Search defaulter name / ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              {isSuperAdmin && (
                <Select
                  value={collegeFilter}
                  onChange={(e) => setCollegeFilter(e.target.value)}
                  className="w-52"
                >
                  <option value="">All Colleges</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              )}
              <Input
                type="number"
                min={0}
                placeholder="Min Pending (₹)"
                value={minPendingFilter}
                onChange={(e) => setMinPendingFilter(e.target.value)}
                className="w-40"
              />
            </div>
            {canExport && (
              <a href={`/api/exports/dues${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" /> Export Dues Excel
                </Button>
              </a>
            )}
          </div>
          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : (() => {
            const minAmt = Number(minPendingFilter || 0);
            const q = search.trim().toLowerCase();
            const defaulters = studentGroups.filter((g) => {
              if (g.totalPending <= 0.01) return false;
              if (minAmt > 0 && g.totalPending < minAmt) return false;
              if (!q) return true;
              return (
                g.student.fullName.toLowerCase().includes(q) ||
                g.student.enrollmentNo.toLowerCase().includes(q) ||
                (g.student.phone ?? "").includes(q)
              );
            });
            if (defaulters.length === 0) {
              return (
                <EmptyState
                  title="No pending dues found"
                  description="All matching students have zero balance due."
                />
              );
            }
            return (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">College / Course</th>
                      <th className="px-4 py-3 text-right">Total Billed</th>
                      <th className="px-4 py-3 text-right">Total Paid</th>
                      <th className="px-4 py-3 text-right">Net Pending Due</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {defaulters.map((g) => {
                      const reminderText = `Dear ${g.student.fullName}, your pending college fee balance is ${formatINR(g.totalPending)} (Enrollment: ${g.student.enrollmentNo}). Please clear it at the Accounts Counter. - AMKA EduLink`;
                      return (
                        <tr key={g.studentId} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 text-sm">{g.student.fullName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{g.student.enrollmentNo}</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="info">{g.college.code}</Badge>{" "}
                            <span className="text-slate-600">{g.student.course.code}</span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {formatINR(g.totalBilled)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-semibold">
                            {formatINR(g.totalPaid)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-red-700">
                            {formatINR(g.totalPending)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {canManage && (
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    setCollectState({
                                      studentName: g.student.fullName,
                                      enrollmentNo: g.student.enrollmentNo,
                                      assignments: g.assignments,
                                    })
                                  }
                                >
                                  <IndianRupee className="h-3.5 w-3.5" /> Collect Now
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setLedgerStudent(g)}
                              >
                                Payment History
                              </Button>
                              {g.student.phone && (
                                <a
                                  href={buildWhatsAppShareUrl(g.student.phone, reminderText)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" /> Remind
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </Card>
      )}

      {/* TAB 5: Day Book & Reports */}
      {tab === "daybook" && (
        <div className="space-y-4">
          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                <div>
                  <Label>From Date</Label>
                  <Input type="date" value={dbFrom} onChange={(e) => setDbFrom(e.target.value)} />
                </div>
                <div>
                  <Label>To Date</Label>
                  <Input type="date" value={dbTo} onChange={(e) => setDbTo(e.target.value)} />
                </div>
                <div>
                  <Label>Payment Mode</Label>
                  <Select value={dbMethod} onChange={(e) => setDbMethod(e.target.value)}>
                    <option value="">All Modes</option>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CARD">Card</option>
                    <option value="RAZORPAY">Razorpay</option>
                  </Select>
                </div>
                <div>
                  <Label>Collector Name</Label>
                  <Input placeholder="Filter by staff..." value={dbCollector} onChange={(e) => setDbCollector(e.target.value)} />
                </div>
              </div>
              <Button size="sm" onClick={() => loadDayBook(false)}>
                Apply Filter
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
              <div>
                <p className="text-slate-500">Cash Collected</p>
                <p className="text-base font-bold text-slate-900">{formatINR(daybookTotals.cash)}</p>
              </div>
              <div>
                <p className="text-slate-500">UPI / Bank / Card</p>
                <p className="text-base font-bold text-blue-800">
                  {formatINR(daybookTotals.upi + daybookTotals.bank + daybookTotals.card + daybookTotals.online)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Net Collected</p>
                <p className="text-base font-bold text-emerald-700">{formatINR(daybookTotals.netCollected)}</p>
              </div>
              <div>
                <p className="text-slate-500">Voided / Refunded</p>
                <p className="text-base font-bold text-red-700">{formatINR(daybookTotals.voidedTotal)}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/dashboard/daily-report-pdf?date=${encodeURIComponent(dbFrom)}${collegeFilter ? `&collegeId=${encodeURIComponent(collegeFilter)}` : ""}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button size="sm">
                  <FileText className="h-3.5 w-3.5" /> Export Daily Collection PDF
                </Button>
              </a>
              <a href={daybookExportUrl}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" /> Export Day Book (Cashbook .xlsx)
                </Button>
              </a>
              <a href={`/api/exports/dues${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" /> Export Pending Dues / Defaulters (.xlsx)
                </Button>
              </a>
              <a href={`/api/exports/fees-summary${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" /> Export College &amp; Course Summary (.xlsx)
                </Button>
              </a>
            </div>
          </Card>

          <Card>
            {dbLoading ? (
              <TableSkeleton rows={4} cols={6} />
            ) : daybook.length === 0 ? (
              <EmptyState title="No collections in this date range" description="Adjust From/To dates or payment mode filter." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Receipt</th>
                      <th className="px-4 py-3 font-medium">Student</th>
                      <th className="px-4 py-3 font-medium">Mode / Ref</th>
                      <th className="px-4 py-3 font-medium">Collector</th>
                      <th className="px-4 py-3 font-medium text-right">Amount</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      {strictSuperAdmin && (
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {daybook.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 font-mono">{p.receipt?.receiptNo ?? "—"}</td>
                        <td className="px-4 py-2.5 font-medium">{p.student.fullName} ({p.student.enrollmentNo})</td>
                        <td className="px-4 py-2.5">{formatMethodLabel(p.method)}{p.referenceNo ? ` · ${p.referenceNo}` : ""}</td>
                        <td className="px-4 py-2.5 text-slate-500">{p.receivedByName ?? "Accounts Desk"}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{formatINR(p.amount)}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant={p.status === "CAPTURED" ? "success" : "danger"}>{p.status}</Badge>
                        </td>
                        {strictSuperAdmin && (
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex gap-1">
                              {p.status === "CAPTURED" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setEditPaymentTarget({
                                      paymentId: p.id,
                                      receiptNo: p.receipt?.receiptNo ?? null,
                                      studentName: `${p.student.fullName} (${p.student.enrollmentNo})`,
                                      amount: Number(p.amount),
                                      method: p.method,
                                      paidAt: p.paidAt ?? p.createdAt,
                                    })
                                  }
                                >
                                  <Pencil className="h-3 w-3" /> Edit
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-red-700 border-red-200 hover:bg-red-50"
                                onClick={() =>
                                  setDeletePaymentTarget({
                                    paymentId: p.id,
                                    receiptNo: p.receipt?.receiptNo ?? null,
                                    studentName: `${p.student.fullName} (${p.student.enrollmentNo})`,
                                    amount: Number(p.amount),
                                    method: p.method,
                                    paidAt: p.paidAt ?? p.createdAt,
                                  })
                                }
                              >
                                <Trash2 className="h-3 w-3" /> Delete
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Multi-Head Collect Payment Modal */}
      {collectState && (
        <CollectPaymentModal
          open={Boolean(collectState)}
          onClose={() => setCollectState(null)}
          studentName={collectState.studentName}
          enrollmentNo={collectState.enrollmentNo}
          assignments={collectState.assignments}
          defaultAssignmentId={collectState.defaultAssignmentId}
          collectorName={collectorName}
          canOfflinePay={canManage && role !== "STUDENT"}
          onSuccess={refreshAll}
        />
      )}

      {/* Full Student Ledger Drawer/Modal */}
      <Modal
        open={Boolean(ledgerStudent)}
        onClose={() => setLedgerStudent(null)}
        title={ledgerStudent ? `Full Fee Ledger — ${ledgerStudent.student.fullName}` : "Fee Ledger"}
        description={
          ledgerStudent
            ? `${ledgerStudent.student.enrollmentNo} · ${ledgerStudent.college.code} · ${ledgerStudent.student.course.code}`
            : ""
        }
        size="xl"
      >
        {ledgerStudent && (() => {
          const yearSummary = groupAssignmentsByYear(
            ledgerStudent.assignments,
            ledgerStudent.student.currentYear ?? 1
          );
          return (
          <div className="space-y-4">
            <StudentPaymentTimelinePanel
              studentId={ledgerStudent.student.id}
              showInternalStrip={isSuperAdmin || role === "ACCOUNTANT" || role === "COLLEGE_ADMIN"}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
              <div className="flex flex-wrap gap-5">
                <div>
                  <p className="text-slate-500">Total Billed</p>
                  <p className="text-base font-bold text-slate-900">{formatINR(yearSummary.totalBilled)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Total Paid</p>
                  <p className="text-base font-bold text-emerald-700">{formatINR(yearSummary.totalPaid)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Previous Yr Arrears</p>
                  <p className={`text-base font-bold ${yearSummary.previousYearArrears > 0.01 ? "text-red-700" : "text-slate-400"}`}>
                    {formatINR(yearSummary.previousYearArrears)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Current Yr Balance</p>
                  <p className="text-base font-bold text-amber-700">{formatINR(yearSummary.currentYearBalance)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Total Net Pending</p>
                  <p className="text-base font-bold text-blue-900">{formatINR(yearSummary.totalPending)}</p>
                </div>
              </div>
              <a
                href={`/api/pdf/student-statement/${ledgerStudent.studentId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <FileText className="h-3.5 w-3.5" /> Download Student Fee Statement PDF
              </a>
            </div>

            {yearSummary.groups.map((yg) => (
              <div key={yg.key} className="space-y-2.5">
                <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-xs font-bold border ${
                  yg.isArrearYear && yg.totalPending > 0.01
                    ? "bg-amber-50 border-amber-200 text-amber-950"
                    : "bg-slate-100 border-slate-200 text-slate-900"
                }`}>
                  <div className="flex items-center gap-2">
                    <span>{yg.label}</span>
                    {yg.isArrearYear && yg.totalPending > 0.01 && (
                      <Badge variant="warning">Previous Year Balance Due</Badge>
                    )}
                  </div>
                  <span className="tabular-nums font-semibold">
                    Billed {formatINR(yg.totalBilled)} · Paid <span className="text-emerald-700">{formatINR(yg.totalPaid)}</span> · Pending <span className="text-amber-700">{formatINR(yg.totalPending)}</span>
                  </span>
                </div>
            {yg.items.map((a) => {
              const m = getAssignmentMetrics(a);
              return (
                <div key={a.id} className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{a.title}</span>
                      <span className="ml-2 text-slate-500">
                        Net {formatINR(m.totalBilled)} · Paid {formatINR(m.totalPaid)} · Due {formatINR(m.remaining)}
                      </span>
                    </div>
                    <Badge variant={m.status === "Paid" ? "success" : m.status === "Partial" ? "warning" : "danger"}>
                      {m.status}
                    </Badge>
                  </div>
                  {m.history.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-slate-400">No payments recorded yet for this fee head.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {m.history.map((h) => (
                        <div key={h.paymentId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                          <div>
                            <span className="font-mono font-semibold text-blue-800">{h.receiptNo ?? `#${h.seq}`}</span>{" "}
                            · {formatDate(h.paidAt)} · {formatMethodLabel(h.method)}
                            {h.referenceNo ? ` (${h.referenceNo})` : ""}
                            {h.status !== "CAPTURED" && (
                              <Badge variant="danger" className="ml-2">{h.status}</Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-emerald-700">{formatINR(h.amount)}</span>
                            <span className="text-slate-400">Bal: {formatINR(h.runningBalance)}</span>
                            {h.receiptId && (
                              <>
                                <a
                                  href={`/api/pdf/receipts/${h.receiptId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Download Dual-Copy A4 PDF"
                                  className="text-blue-700 font-semibold hover:underline"
                                >
                                  PDF
                                </a>
                                <a
                                  href={`/receipts/${h.receiptId}/print`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Print Dual-Copy A4 Receipt"
                                  className="text-slate-600 font-semibold hover:underline"
                                >
                                  Print
                                </a>
                              </>
                            )}
                            {strictSuperAdmin && h.status === "CAPTURED" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                onClick={() =>
                                  setEditPaymentTarget({
                                    paymentId: h.paymentId,
                                    receiptNo: h.receiptNo,
                                    studentName: `${ledgerStudent.student.fullName} (${ledgerStudent.student.enrollmentNo})`,
                                    amount: h.amount,
                                    method: h.method,
                                    paidAt: h.paidAt,
                                  })
                                }
                              >
                                <Pencil className="h-3 w-3" /> Edit
                              </Button>
                            )}
                            {strictSuperAdmin && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px] text-red-700 border-red-200 hover:bg-red-50"
                                onClick={() =>
                                  setDeletePaymentTarget({
                                    paymentId: h.paymentId,
                                    receiptNo: h.receiptNo,
                                    studentName: `${ledgerStudent.student.fullName} (${ledgerStudent.student.enrollmentNo})`,
                                    amount: h.amount,
                                    method: h.method,
                                    paidAt: h.paidAt,
                                  })
                                }
                              >
                                <Trash2 className="h-3 w-3" /> Delete
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
              </div>
            ))}
          </div>
          );
        })()}
      </Modal>

      {/* Assign Fee Modal */}
      <Modal open={assignModal} onClose={() => !submitting && setAssignModal(false)} title="Assign Fee to Student">
        <form onSubmit={submitAssign} className="space-y-4">
          <div>
            <Label>Student *</Label>
            <Select value={assignForm.studentId} onChange={(e) => setAssignForm({ ...assignForm, studentId: e.target.value })} required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo})</option>)}
            </Select>
          </div>
          <div>
            <Label>Fee Title *</Label>
            <Input value={assignForm.title} onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Gross Amount (INR) *</Label>
              <Input type="number" min={1} value={assignForm.grossAmount} onChange={(e) => setAssignForm({ ...assignForm, grossAmount: e.target.value })} required />
            </div>
            <div>
              <Label>Discount (INR)</Label>
              <Input type="number" min={0} value={assignForm.discountAmount} onChange={(e) => setAssignForm({ ...assignForm, discountAmount: e.target.value })} />
            </div>
          </div>
          <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">
            Net Payable: {formatINR(Math.max(0, (Number(assignForm.grossAmount) || 0) - (Number(assignForm.discountAmount) || 0)))}
          </div>
          <div>
            <Label>Payment Type</Label>
            <Select value={assignForm.paymentType} onChange={(e) => setAssignForm({ ...assignForm, paymentType: e.target.value as "FLEXIBLE" | "FIXED" })}>
              <option value="FLEXIBLE">Flexible Partial Payments (Recommended)</option>
              <option value="FIXED">Fixed Equal Installments</option>
            </Select>
          </div>
          {assignForm.paymentType === "FIXED" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Installments</Label>
                <Input type="number" min={2} max={24} value={assignForm.installmentsCount} onChange={(e) => setAssignForm({ ...assignForm, installmentsCount: e.target.value })} />
              </div>
              <div>
                <Label>First Due Date *</Label>
                <Input type="date" value={assignForm.firstDueDate} onChange={(e) => setAssignForm({ ...assignForm, firstDueDate: e.target.value })} required />
              </div>
            </div>
          )}
          <div>
            <Label>Discount Reason (optional)</Label>
            <Input value={assignForm.discountReason} onChange={(e) => setAssignForm({ ...assignForm, discountReason: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAssignModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Assigning..." : "Assign Fee"}</Button>
          </div>
        </form>
      </Modal>

      {/* Super Admin Edit Fee Modal */}
      <Modal open={Boolean(editFeeTarget)} onClose={() => !submitting && setEditFeeTarget(null)} title="Edit Assigned Fee">
        <form onSubmit={submitEditFee} className="space-y-4">
          {editFeeError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{editFeeError}</span>
            </div>
          )}
          <div>
            <Label>Fee Title *</Label>
            <Input value={editFeeForm.title} onChange={(e) => setEditFeeForm({ ...editFeeForm, title: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Gross Amount (INR) *</Label>
              <Input type="number" min={1} value={editFeeForm.grossAmount} onChange={(e) => setEditFeeForm({ ...editFeeForm, grossAmount: e.target.value })} required />
            </div>
            <div>
              <Label>Discount (INR)</Label>
              <Input type="number" min={0} value={editFeeForm.discountAmount} onChange={(e) => setEditFeeForm({ ...editFeeForm, discountAmount: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Discount Reason</Label>
            <Input value={editFeeForm.discountReason} onChange={(e) => setEditFeeForm({ ...editFeeForm, discountReason: e.target.value })} />
          </div>
          <div>
            <Label>Due Date</Label>
            <Input type="date" value={editFeeForm.dueDate} onChange={(e) => setEditFeeForm({ ...editFeeForm, dueDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditFeeTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Updating..." : "Save Changes"}</Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Assign Modal */}
      <Modal open={bulkModal} onClose={() => !submitting && setBulkModal(false)} title="Bulk Assign Fee Template" description="Assigns to all matching active students and automatically skips students who already have this fee.">
        <form onSubmit={submitBulkAssign} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isSuperAdmin && (
              <div>
                <Label>College</Label>
                <Select value={bulkForm.collegeId} onChange={(e) => setBulkForm({ ...bulkForm, collegeId: e.target.value, courseId: "", sessionId: "" })}>
                  <option value="">All Colleges</option>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                </Select>
              </div>
            )}
            <div>
              <Label>Course</Label>
              <Select value={bulkForm.courseId} onChange={(e) => setBulkForm({ ...bulkForm, courseId: e.target.value })}>
                <option value="">All Courses</option>
                {courses.filter((c) => !bulkForm.collegeId || c.collegeId === bulkForm.collegeId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Session</Label>
              <Select value={bulkForm.sessionId} onChange={(e) => setBulkForm({ ...bulkForm, sessionId: e.target.value })}>
                <option value="">All Sessions</option>
                {sessions.filter((s) => !bulkForm.collegeId || !s.collegeId || s.collegeId === bulkForm.collegeId).map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Due Date (optional)</Label>
              <Input type="date" value={bulkForm.dueDate} onChange={(e) => setBulkForm({ ...bulkForm, dueDate: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Fee Title *</Label>
            <Input value={bulkForm.title} onChange={(e) => setBulkForm({ ...bulkForm, title: e.target.value })} placeholder="e.g. B.Sc Nursing 1st Year Tuition" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Gross Amount (INR) *</Label>
              <Input type="number" min={1} value={bulkForm.grossAmount} onChange={(e) => setBulkForm({ ...bulkForm, grossAmount: e.target.value })} required />
            </div>
            <div>
              <Label>Discount (INR)</Label>
              <Input type="number" min={0} value={bulkForm.discountAmount} onChange={(e) => setBulkForm({ ...bulkForm, discountAmount: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBulkModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Assigning..." : "Bulk Assign Fee"}</Button>
          </div>
        </form>
      </Modal>

      {/* Void / Refund Payment Modal */}
      <Modal open={Boolean(voidTarget)} onClose={() => !submitting && setVoidTarget(null)} title="Void / Refund Payment" description="Reverses this payment, restores student pending balance, and posts a reversing entry in Accounts & Ledgers.">
        <form onSubmit={submitVoid} className="space-y-4">
          <p className="text-xs text-slate-600">
            Receipt <strong>{voidTarget?.receipt?.receiptNo}</strong> — <strong>{voidTarget ? formatINR(voidTarget.amount) : ""}</strong> ({voidTarget?.student.fullName})
          </p>
          <div>
            <Label>Action *</Label>
            <Select value={voidAction} onChange={(e) => setVoidAction(e.target.value as "VOID" | "REFUND")}>
              <option value="VOID">Void Mistaken Entry</option>
              <option value="REFUND">Record Student Refund</option>
            </Select>
          </div>
          <div>
            <Label>Mandatory Reason *</Label>
            <Input value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="e.g. Entered wrong amount / duplicate cash entry" required minLength={3} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting} className="bg-red-600 hover:bg-red-700 text-white">
              {submitting ? "Reversing..." : `Confirm ${voidAction}`}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Super Admin-Only Edit Paid Fee Entry Modal */}
      {strictSuperAdmin && (
        <EditPaymentModal
          target={editPaymentTarget}
          onClose={() => setEditPaymentTarget(null)}
          onSuccess={refreshAll}
        />
      )}

      {/* Super Admin-Only Delete Wrong Paid Fee Entry Modal */}
      {strictSuperAdmin && (
        <DeletePaymentModal
          target={deletePaymentTarget}
          onClose={() => setDeletePaymentTarget(null)}
          onSuccess={refreshAll}
        />
      )}

      {/* Add / Edit Fee Head Modal */}
      <Modal
        open={headModal}
        onClose={() => {
          if (!submitting) {
            setHeadModal(false);
            setEditHeadTarget(null);
          }
        }}
        title={editHeadTarget ? `Edit Fee Head — ${editHeadTarget.name}` : "Add Fee Head"}
      >
        <form onSubmit={submitHead} className="space-y-4">
          {isSuperAdmin && !editHeadTarget && (
            <div>
              <Label>College *</Label>
              <Select value={headForm.collegeId} onChange={(e) => setHeadForm({ ...headForm, collegeId: e.target.value })} required>
                <option value="">Select college...</option>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </Select>
            </div>
          )}
          <div>
            <Label>Name *</Label>
            <Input value={headForm.name} onChange={(e) => setHeadForm({ ...headForm, name: e.target.value })} placeholder="e.g. Lab / Clinical Fee" required />
          </div>
          <div>
            <Label>Code *</Label>
            <Input value={headForm.code} onChange={(e) => setHeadForm({ ...headForm, code: e.target.value.toUpperCase() })} placeholder="e.g. LAB_CLINICAL" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Frequency</Label>
              <Select
                value={headForm.frequency}
                onChange={(e) =>
                  setHeadForm({
                    ...headForm,
                    frequency: e.target.value as "ANNUAL" | "ONE_TIME_YEAR_1" | "OPTIONAL",
                  })
                }
              >
                <option value="ANNUAL">Annual (Every Year)</option>
                <option value="ONE_TIME_YEAR_1">One-Time (1st Year Only)</option>
                <option value="OPTIONAL">Optional</option>
              </Select>
            </div>
            <div>
              <Label>Eligibility Flag</Label>
              <Select
                value={headForm.eligibilityScope}
                onChange={(e) =>
                  setHeadForm({
                    ...headForm,
                    eligibilityScope: e.target.value as "ALL" | "NON_KARNATAKA",
                  })
                }
              >
                <option value="ALL">Applicable to All</option>
                <option value="NON_KARNATAKA">Non-Karnataka / Other Board</option>
              </Select>
            </div>
          </div>
          {editHeadTarget && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={headForm.isActive}
                onChange={(e) => setHeadForm({ ...headForm, isActive: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Active (show in Year-Wise Fee Builder)</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setHeadModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Fee Head"}</Button>
          </div>
        </form>
      </Modal>

      {/* Year-Wise Itemized Course Fee Builder Modal */}
      <YearFeeBuilderModal
        course={builderCourse}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setBuilderCourse(null)}
        onSaved={refreshAll}
      />
    </div>
  );
}
