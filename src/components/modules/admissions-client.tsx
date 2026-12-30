"use client";

import * as React from "react";
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Upload,
  FileText,
  Trophy,
  BadgeCheck,
  ExternalLink,
  Download,
  Pencil,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Users,
  Clock,
  ShieldX,
  Phone,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { UnifiedStudentRegistrationForm } from "@/components/shared/UnifiedStudentRegistrationForm";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";
import {
  EditApplicationModal,
  type EditableAppSummary,
} from "@/components/modules/admissions/edit-application-modal";
import type {
  ApplicationStatus,
  DocumentType,
  UserRole,
  VerificationStatus,
} from "@prisma/client";

interface AppRow {
  id: string;
  collegeId: string;
  courseId: string;
  sessionId: string;
  applicationNo: string;
  currentStep: number;
  status: ApplicationStatus;
  applicantName: string;
  guardianName?: string | null;
  motherName?: string | null;
  email: string;
  phone: string;
  aadhaarMasked: string;
  tenthPercent: string | null;
  twelfthPercent: string | null;
  englishMarks?: string | null;
  physicsMarks?: string | null;
  chemistryMarks?: string | null;
  biologyMarks?: string | null;
  neetRank?: string | null;
  remarks?: string | null;
  meritScore: string | null;
  meritRank: number | null;
  consentAccepted: boolean;
  rejectionReason: string | null;
  college: { id: string; name: string; code: string };
  course: {
    id: string;
    name: string;
    code: string;
    totalSeats: number;
    filledSeats: number;
  };
  session: { id: string; label: string };
  agent: { id: string; agentCode: string; agencyName: string } | null;
  student: { id: string; enrollmentNo: string } | null;
  _count: { documents: number };
}

interface DocItem {
  id: string;
  docType: DocumentType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
}

interface AppDetail extends AppRow {
  documents: DocItem[];
}

interface AppSummaryKpis {
  totalApplications: number;
  pendingReview: number;
  confirmedEnrolled: number;
  rejectedCancelled: number;
}

const APP_STATUS_BADGE: Record<
  ApplicationStatus,
  "default" | "info" | "warning" | "success" | "danger"
> = {
  DRAFT: "default",
  SUBMITTED: "info",
  UNDER_REVIEW: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  WAITLISTED: "warning",
  CONFIRMED: "success",
};

const DOC_TYPES: DocumentType[] = [
  "PHOTO",
  "SIGNATURE",
  "MARKSHEET_10TH",
  "MARKSHEET_12TH",
  "GRADUATION_MARKSHEET",
  "AADHAAR_CARD",
  "TRANSFER_CERTIFICATE",
  "CASTE_CERTIFICATE",
  "INCOME_CERTIFICATE",
  "OTHER",
];

export function AdmissionsClient({
  role,
  isSuperAdmin,
  canWrite,
  canEdit,
  canVerify,
  canConfirm,
  canUploadDocs,
  canVerifyDocs,
  canExport,
  canReadAgents,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canWrite: boolean;
  canEdit: boolean;
  canVerify: boolean;
  canConfirm: boolean;
  canUploadDocs: boolean;
  canVerifyDocs: boolean;
  canExport: boolean;
  canReadAgents: boolean;
}) {
  const canPickCollege = isSuperAdmin || role === "AGENT";
  const [items, setItems] = React.useState<AppRow[]>([]);
  const [summary, setSummary] = React.useState<AppSummaryKpis>({
    totalApplications: 0,
    pendingReview: 0,
    confirmedEnrolled: 0,
    rejectedCancelled: 0,
  });
  const [colleges, setColleges] = React.useState<
    Array<{ id: string; name: string; code: string }>
  >([]);
  const [courses, setCourses] = React.useState<
    Array<{
      id: string;
      name: string;
      code: string;
      collegeId: string;
      effectiveDurationLabel?: string;
      totalSeats?: number;
    }>
  >([]);
  const [sessions, setSessions] = React.useState<
    Array<{ id: string; label: string; collegeId: string | null }>
  >([]);
  const [agents, setAgents] = React.useState<
    Array<{ id: string; agentCode: string; agencyName: string; fullName?: string }>
  >([]);

  // Filters
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [courseFilter, setCourseFilter] = React.useState("");
  const [sessionFilter, setSessionFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [sortMode, setSortMode] = React.useState<"recent" | "merit">("recent");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Selection for Super Admin bulk delete
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  // Edit modal
  const [editTarget, setEditTarget] = React.useState<EditableAppSummary | null>(null);

  // Delete modals (Super Admin only)
  const [deleteTarget, setDeleteTarget] = React.useState<AppRow | null>(null);
  const [deleteMode, setDeleteMode] = React.useState<"only" | "with_student">("only");
  const [deleteReason, setDeleteReason] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);

  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkMode, setBulkMode] = React.useState<"only" | "with_student">("only");
  const [bulkReason, setBulkReason] = React.useState("");
  const [bulkDeleting, setBulkDeleting] = React.useState(false);

  // Multi-step create wizard
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [step, setStep] = React.useState(1);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    collegeId: "",
    courseId: "",
    sessionId: "",
    applicantName: "",
    email: "",
    phone: "",
    dob: "",
    gender: "Male",
    guardianName: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    aadhaar: "",
    tenthBoard: "",
    tenthPercent: "",
    englishMarks: "",
    physicsMarks: "",
    chemistryMarks: "",
    biologyMarks: "",
    twelfthBoard: "",
    twelfthPercent: "",
    entranceScore: "",
    consentAccepted: false,
    whatsappOptIn: true,
    submit: true,
  });

  const computedTwelfthPercent = React.useMemo(() => {
    const vals = [
      form.englishMarks,
      form.physicsMarks,
      form.chemistryMarks,
      form.biologyMarks,
    ];
    if (vals.some((v) => v === "")) return null;
    const nums = vals.map(Number);
    if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 100)) return null;
    const sum = nums.reduce((acc, n) => acc + n, 0);
    return Math.round((sum / 400) * 10000) / 100;
  }, [
    form.englishMarks,
    form.physicsMarks,
    form.chemistryMarks,
    form.biologyMarks,
  ]);

  const effectiveTwelfthPercent =
    computedTwelfthPercent !== null
      ? computedTwelfthPercent
      : form.twelfthPercent !== ""
        ? Number(form.twelfthPercent)
        : null;

  const eligibilityBadge =
    effectiveTwelfthPercent === null || Number.isNaN(effectiveTwelfthPercent)
      ? null
      : effectiveTwelfthPercent >= 50
        ? "Eligible (50% & Above)"
        : "Not Eligible (Below 50%)";

  // Detail & Documents drawer/modal
  const [detailApp, setDetailApp] = React.useState<AppDetail | null>(null);
  const [detailOpen, setDetailOpen] = React.useState(false);
  const [uploadType, setUploadType] = React.useState<DocumentType>("MARKSHEET_12TH");
  const [uploading, setUploading] = React.useState(false);
  const [rejectReason, setRejectReason] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "12",
        sort: sortMode,
        ...(search ? { search } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
        ...(courseFilter ? { courseId: courseFilter } : {}),
        ...(sessionFilter ? { sessionId: sessionFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const res = await fetch(`/api/admissions?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load applications");
        setLoading(false);
        return;
      }
      setItems(json.data ?? []);
      if (json.summary) {
        setSummary(json.summary);
      }
      setTotal(json.pagination?.total ?? 0);
      setTotalPages(json.pagination?.totalPages ?? 1);
      setSelectedIds(new Set());
    } catch {
      setError("Network error while loading applications.");
    } finally {
      setLoading(false);
    }
  }, [page, search, collegeFilter, courseFilter, sessionFilter, statusFilter, sortMode]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (canPickCollege) {
      fetch("/api/colleges?all=true", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setColleges(j.data ?? []))
        .catch(() => undefined);
    }
    fetch("/api/courses?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) =>
        setCourses(
          (j.data ?? []).map(
            (c: {
              id: string;
              name: string;
              code: string;
              collegeId?: string;
              college?: { id: string };
              effectiveDurationLabel?: string;
              totalSeats?: number;
            }) => ({
              id: c.id,
              name: c.name,
              code: c.code,
              collegeId: c.collegeId ?? c.college?.id ?? "",
              effectiveDurationLabel: c.effectiveDurationLabel,
              totalSeats: c.totalSeats,
            })
          )
        )
      )
      .catch(() => undefined);
    fetch("/api/sessions?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) =>
        setSessions(
          (j.data ?? []).map(
            (s: { id: string; label: string; collegeId?: string | null }) => ({
              id: s.id,
              label: s.label,
              collegeId: s.collegeId ?? null,
            })
          )
        )
      )
      .catch(() => undefined);
    if (canReadAgents && role !== "AGENT") {
      fetch("/api/agents?all=true", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setAgents(j.data ?? []))
        .catch(() => undefined);
    }
  }, [canPickCollege, canReadAgents, role]);

  const filterCourses = React.useMemo(
    () =>
      courses.filter((c) => !collegeFilter || c.collegeId === collegeFilter),
    [courses, collegeFilter]
  );

  const filterSessions = React.useMemo(
    () =>
      sessions.filter(
        (s) => !collegeFilter || !s.collegeId || s.collegeId === collegeFilter
      ),
    [sessions, collegeFilter]
  );

  const exportUrl = React.useMemo(() => {
    const qs = new URLSearchParams({
      ...(search ? { search } : {}),
      ...(collegeFilter ? { collegeId: collegeFilter } : {}),
      ...(courseFilter ? { courseId: courseFilter } : {}),
      ...(sessionFilter ? { sessionId: sessionFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    });
    const str = qs.toString();
    return `/api/exports/admissions${str ? `?${str}` : ""}`;
  }, [search, collegeFilter, courseFilter, sessionFilter, statusFilter]);

  const hasActiveFilters = Boolean(
    search || collegeFilter || courseFilter || sessionFilter || statusFilter
  );

  const allSelectedOnPage =
    items.length > 0 && items.every((row) => selectedIds.has(row.id));

  const selectedHasLinkedStudents = items.some(
    (row) => selectedIds.has(row.id) && row.student !== null
  );

  function toggleSelectAll() {
    if (allSelectedOnPage) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((r) => r.id)));
    }
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function resetFilters() {
    setSearch("");
    setCollegeFilter("");
    setCourseFilter("");
    setSessionFilter("");
    setStatusFilter("");
    setSortMode("recent");
    setPage(1);
  }

  async function openDetail(id: string) {
    const res = await fetch(`/api/admissions/${id}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Failed to load application details");
      return;
    }
    setDetailApp(json.data);
    setRejectReason("");
    setDetailOpen(true);
  }

  async function handleWizardSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.submit && !form.consentAccepted) {
      toast.error("Please accept the student data-use consent checkbox.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          collegeId: form.collegeId || undefined,
          dob: form.dob || undefined,
          address: form.address || undefined,
          aadhaar: form.aadhaar || undefined,
          tenthPercent: form.tenthPercent ? Number(form.tenthPercent) : null,
          twelfthPercent:
            computedTwelfthPercent !== null
              ? computedTwelfthPercent
              : form.twelfthPercent
                ? Number(form.twelfthPercent)
                : null,
          entranceScore: form.entranceScore ? Number(form.entranceScore) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to create application");
        setSubmitting(false);
        return;
      }
      toast.success(`Application ${json.data.applicationNo} saved!`);
      setWizardOpen(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadDoc(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !detailApp) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File must be 5 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("applicationId", detailApp.id);
      fd.append("docType", uploadType);
      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Upload failed");
        return;
      }
      toast.success("Document uploaded securely");
      openDetail(detailApp.id);
      load();
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function openSignedDoc(docId: string) {
    const res = await fetch(`/api/documents/${docId}/url`, {
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Cannot generate signed URL");
      return;
    }
    window.open(json.url, "_blank", "noopener,noreferrer");
  }

  async function verifyDoc(docId: string, status: VerificationStatus) {
    let reason = "";
    if (status === "REJECTED") {
      reason = prompt("Enter reason for rejecting this document:") ?? "";
      if (!reason.trim()) return;
    }
    const res = await fetch(`/api/documents/${docId}/verify`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verificationStatus: status,
        rejectionReason: reason,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Verification failed");
      return;
    }
    toast.success(`Document ${status.toLowerCase()}`);
    if (detailApp) openDetail(detailApp.id);
  }

  async function reviewApp(status: ApplicationStatus) {
    if (!detailApp) return;
    if (status === "REJECTED" && !rejectReason.trim()) {
      toast.error("Enter a rejection reason before rejecting.");
      return;
    }
    const res = await fetch(`/api/admissions/${detailApp.id}/verify`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, rejectionReason: rejectReason }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Status update failed");
      return;
    }
    toast.success(`Application marked ${status}`);
    openDetail(detailApp.id);
    load();
  }

  async function confirmAdmission() {
    if (!detailApp) return;
    if (
      !confirm(
        `Confirm admission for ${detailApp.applicantName} and generate enrollment number?`
      )
    )
      return;
    const res = await fetch(`/api/admissions/${detailApp.id}/confirm`, {
      method: "POST",
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Admission confirmation failed");
      return;
    }
    const commMsg = json.data.accruedCommission
      ? ` Commission ₹${json.data.accruedCommission} accrued.`
      : "";
    toast.success(
      `Confirmed! Enrollment No: ${json.data.enrollmentNo}.${commMsg}`
    );
    openDetail(detailApp.id);
    load();
  }

  async function computeMerit() {
    const first = items[0];
    const courseId = courseFilter || first?.courseId || courses[0]?.id;
    const sessionId = sessionFilter || first?.sessionId || sessions[0]?.id;
    if (!courseId || !sessionId) {
      toast.error("Need at least one course and session to compute merit list.");
      return;
    }
    const res = await fetch("/api/admissions/merit-list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        collegeId: isSuperAdmin ? collegeFilter || first?.collegeId : undefined,
        courseId,
        sessionId,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Failed to generate merit list");
      return;
    }
    toast.success(json.message);
    setSortMode("merit");
    load();
  }

  async function confirmSingleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admissions/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: deleteTarget.student ? deleteMode : "only",
          reason: deleteReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to delete application.");
        return;
      }
      toast.success(json.message || "Application deleted.");
      setDeleteTarget(null);
      setDeleteReason("");
      setDeleteMode("only");
      await load();
    } catch {
      toast.error("Network error while deleting application.");
    } finally {
      setDeleting(false);
    }
  }

  async function confirmBulkDelete() {
    if (selectedIds.size === 0) return;
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/admissions/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: Array.from(selectedIds),
          mode: selectedHasLinkedStudents ? bulkMode : "only",
          reason: bulkReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Bulk delete failed.");
        return;
      }
      toast.success(json.message || "Selected applications deleted.");
      setBulkOpen(false);
      setBulkReason("");
      setBulkMode("only");
      setSelectedIds(new Set());
      await load();
    } catch {
      toast.error("Network error during bulk delete.");
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Online Admissions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Multi-step applications, document verification, merit ranking, edits &amp; enrollment confirmation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href={exportUrl}>
              <Button variant="outline">
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          )}
          {canVerify && (
            <Button variant="outline" onClick={computeMerit}>
              <Trophy className="h-4 w-4" /> Compute Merit List
            </Button>
          )}
          {canWrite && (
            <Button
              onClick={() => {
                setStep(1);
                const defCol = colleges[0]?.id ?? courses[0]?.collegeId ?? "";
                setForm({
                  collegeId: canPickCollege ? defCol : "",
                  courseId:
                    courses.find(
                      (c) => !canPickCollege || c.collegeId === defCol
                    )?.id ?? "",
                  sessionId:
                    sessions.find(
                      (s) =>
                        !canPickCollege ||
                        !s.collegeId ||
                        s.collegeId === defCol
                    )?.id ?? "",
                  applicantName: "",
                  email: "",
                  phone: "",
                  dob: "",
                  gender: "Male",
                  guardianName: "",
                  address: "",
                  city: "",
                  state: "",
                  pincode: "",
                  aadhaar: "",
                  tenthBoard: "",
                  tenthPercent: "",
                  englishMarks: "",
                  physicsMarks: "",
                  chemistryMarks: "",
                  biologyMarks: "",
                  twelfthBoard: "",
                  twelfthPercent: "",
                  entranceScore: "",
                  consentAccepted: false,
                  whatsappOptIn: true,
                  submit: true,
                });
                setWizardOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> New Application
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4 flex items-center justify-between border-slate-200/80">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total Applications
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {summary.totalApplications}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Users className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between border-slate-200/80">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
              Pending Review
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
              {summary.pendingReview}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between border-slate-200/80">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              Confirmed / Enrolled
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
              {summary.confirmedEnrolled}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between border-slate-200/80">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700">
              Rejected / Cancelled
            </p>
            <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
              {summary.rejectedCancelled}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <ShieldX className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        {/* Filter Toolbar */}
        <div className="border-b border-slate-100 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search app no, enroll no, name, phone..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>

            {canPickCollege && colleges.length > 0 && (
              <Select
                value={collegeFilter}
                onChange={(e) => {
                  setCollegeFilter(e.target.value);
                  setCourseFilter("");
                  setSessionFilter("");
                  setPage(1);
                }}
                className="w-full sm:w-52"
              >
                <option value="">All Colleges</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            )}

            <Select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-48"
            >
              <option value="">All Courses</option>
              {filterCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>

            <Select
              value={sessionFilter}
              onChange={(e) => {
                setSessionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-44"
            >
              <option value="">All Sessions</option>
              {filterSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {!s.collegeId ? " (Global)" : ""}
                </option>
              ))}
            </Select>

            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-40"
            >
              <option value="">All Status</option>
              {[
                "DRAFT",
                "SUBMITTED",
                "UNDER_REVIEW",
                "APPROVED",
                "WAITLISTED",
                "REJECTED",
                "CONFIRMED",
              ].map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ")}
                </option>
              ))}
            </Select>

            <Select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as "recent" | "merit")}
              className="w-full sm:w-36"
            >
              <option value="recent">Sort: Recent</option>
              <option value="merit">Sort: Merit Rank</option>
            </Select>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            )}

            {isSuperAdmin && selectedIds.size > 0 && (
              <Button
                variant="destructive"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  setBulkMode("only");
                  setBulkReason("");
                  setBulkOpen(true);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({selectedIds.size})
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={isSuperAdmin ? 7 : 6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No applications found"
            description={
              role === "STUDENT"
                ? "Start your online admission application."
                : "No applications match the selected filters."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  {isSuperAdmin && (
                    <th className="pl-4 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={allSelectedOnPage}
                        onChange={toggleSelectAll}
                        aria-label="Select all applications on page"
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 font-medium">Applicant</th>
                  <th className="px-4 py-3 font-medium">College &amp; Course</th>
                  <th className="px-4 py-3 font-medium">Merit</th>
                  <th className="px-4 py-3 font-medium">Aadhaar</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((a) => (
                  <tr
                    key={a.id}
                    className={`hover:bg-slate-50/70 transition-colors ${
                      selectedIds.has(a.id) ? "bg-red-50/30" : ""
                    }`}
                  >
                    {isSuperAdmin && (
                      <td className="pl-4 pr-2 py-3.5 align-top">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(a.id)}
                          onChange={() => toggleRow(a.id)}
                          aria-label={`Select ${a.applicantName}`}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700 cursor-pointer mt-1"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {a.applicantName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {a.applicationNo}
                      </p>
                      <p className="text-[11px] text-slate-500 inline-flex items-center gap-1 mt-0.5">
                        <Phone className="h-3 w-3 text-slate-400" /> {a.phone}
                      </p>
                      {a.student && (
                        <p className="text-[11px] font-mono text-emerald-700 font-semibold mt-0.5">
                          Enroll: {a.student.enrollmentNo}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-800 text-xs">
                          {a.college.name}
                        </span>
                        <Badge variant="info">{a.college.code}</Badge>
                      </div>
                      <p className="text-xs font-semibold text-blue-900 mt-0.5">
                        {a.course.name}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Session: {a.session.label} · {a._count.documents} docs
                        {a.agent ? ` · Agent: ${a.agent.agentCode}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs tabular-nums">
                      {a.meritScore ? (
                        <>
                          <p className="font-semibold text-slate-800">
                            {Number(a.meritScore).toFixed(2)}%
                          </p>
                          {a.meritRank && (
                            <p className="text-indigo-700 font-medium">
                              Rank #{a.meritRank}
                            </p>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {a.aadhaarMasked}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={APP_STATUS_BADGE[a.status]}>
                        {a.status.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openDetail(a.id)}
                        >
                          <FileText className="h-3.5 w-3.5" /> Review / Docs
                        </Button>
                        {canEdit && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setEditTarget({
                                id: a.id,
                                applicationNo: a.applicationNo,
                                status: a.status,
                                student: a.student,
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                        )}
                        {isSuperAdmin && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete Application (Super Admin)"
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            onClick={() => {
                              setDeleteTarget(a);
                              setDeleteMode("only");
                              setDeleteReason("");
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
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

        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          onPageChange={setPage}
        />
      </Card>

      {/* Edit Application Modal */}
      <EditApplicationModal
        target={editTarget}
        isSuperAdmin={isSuperAdmin}
        colleges={colleges}
        courses={courses}
        sessions={sessions}
        agents={agents}
        onClose={() => setEditTarget(null)}
        onSuccess={load}
      />

      {/* Single Delete Modal (Super Admin only) */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Admission Application"
        description="This action is logged permanently in Audit Logs."
        size="md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                {deleteTarget.applicationNo} — {deleteTarget.applicantName}
              </p>
              <p>
                {deleteTarget.college.name} · {deleteTarget.course.name}
              </p>
              <p>
                Status: <strong>{deleteTarget.status}</strong> · Phone:{" "}
                {deleteTarget.phone}
              </p>
            </div>

            {deleteTarget.student ? (
              <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
                <p className="font-semibold text-amber-900">
                  Linked Enrolled Student Found: {deleteTarget.student.enrollmentNo}
                </p>
                <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                  <input
                    type="radio"
                    name="delAppMode"
                    checked={deleteMode === "only"}
                    onChange={() => setDeleteMode("only")}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Delete Application Only (Recommended)</strong> — Unlinks
                    this application and keeps the enrolled student record intact.
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer text-red-800">
                  <input
                    type="radio"
                    name="delAppMode"
                    checked={deleteMode === "with_student"}
                    onChange={() => setDeleteMode("with_student")}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Delete Application + Linked Test Student</strong> —
                    Removes both records atomically and frees any hostel bed or
                    transport seat.
                  </span>
                </label>
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                No enrolled student is linked to this application. Uploaded
                document links for this application will be removed permanently.
              </p>
            )}

            <div>
              <Label>Reason (optional, saved to Audit Logs)</Label>
              <Input
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g., Duplicate entry / Test application"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={deleting}
                onClick={confirmSingleDelete}
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" /> Confirm Delete
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Delete Modal (Super Admin only) */}
      <Modal
        open={bulkOpen}
        onClose={() => !bulkDeleting && setBulkOpen(false)}
        title={`Bulk Delete ${selectedIds.size} Application(s)`}
        description="Selected applications will be permanently removed and logged in Audit Logs."
        size="md"
      >
        <div className="space-y-4">
          {selectedHasLinkedStudents && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs">
              <p className="font-semibold text-amber-900">
                Some selected applications are linked to enrolled students:
              </p>
              <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="radio"
                  name="bulkAppMode"
                  checked={bulkMode === "only"}
                  onChange={() => setBulkMode("only")}
                  className="mt-0.5"
                />
                <span>
                  <strong>Delete Applications Only</strong> (keep enrolled
                  students intact)
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer text-red-800">
                <input
                  type="radio"
                  name="bulkAppMode"
                  checked={bulkMode === "with_student"}
                  onChange={() => setBulkMode("with_student")}
                  className="mt-0.5"
                />
                <span>
                  <strong>Delete Applications + Linked Test Students</strong>
                </span>
              </label>
            </div>
          )}

          <div>
            <Label>Reason (optional)</Label>
            <Input
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              placeholder="e.g., Cleaning duplicate test applications"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={bulkDeleting}
              onClick={() => setBulkOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={bulkDeleting}
              onClick={confirmBulkDelete}
            >
              {bulkDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Deleting...
                </>
              ) : (
                `Delete ${selectedIds.size} Application(s)`
              )}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Multi-Step Application Wizard Modal */}
      <Modal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title={`New Admission Application — Step ${step} of 3`}
        description="Aadhaar numbers are encrypted with AES-256-GCM and displayed masked."
        size="lg"
      >
        <form onSubmit={handleWizardSubmit} className="space-y-5">
          <div className="flex items-center gap-2 text-xs font-medium">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`flex-1 rounded-full h-1.5 ${
                  s <= step ? "bg-blue-700" : "bg-slate-200"
                }`}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {canPickCollege && (
                <div className="sm:col-span-2">
                  <Label>College *</Label>
                  <Select
                    value={form.collegeId}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        collegeId: e.target.value,
                        courseId: "",
                        sessionId: "",
                      })
                    }
                    required
                  >
                    <option value="">Select college...</option>
                    {colleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <div>
                <Label>Course *</Label>
                <Select
                  value={form.courseId}
                  onChange={(e) =>
                    setForm({ ...form, courseId: e.target.value })
                  }
                  required
                >
                  <option value="">Select course...</option>
                  {courses
                    .filter(
                      (c) =>
                        !canPickCollege ||
                        !form.collegeId ||
                        c.collegeId === form.collegeId
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.effectiveDurationLabel ? ` — ${c.effectiveDurationLabel}` : ` (${c.code})`}
                        {typeof c.totalSeats === "number" ? ` (${c.totalSeats} seats)` : ""}
                      </option>
                    ))}
                </Select>
              </div>
              <div>
                <Label>Session *</Label>
                <Select
                  value={form.sessionId}
                  onChange={(e) =>
                    setForm({ ...form, sessionId: e.target.value })
                  }
                  required
                >
                  <option value="">Select session...</option>
                  {sessions
                    .filter(
                      (s) =>
                        !canPickCollege ||
                        !form.collegeId ||
                        !s.collegeId ||
                        s.collegeId === form.collegeId
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                        {!s.collegeId ? " (Global)" : ""}
                      </option>
                    ))}
                </Select>
              </div>
              <div>
                <Label>Applicant Full Name *</Label>
                <Input
                  value={form.applicantName}
                  onChange={(e) =>
                    setForm({ ...form, applicantName: e.target.value })
                  }
                  required
                />
              </div>
              <div>
                <Label>Email *</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label>Mobile Number *</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 98XXXXXXXX"
                  required
                />
              </div>
              <div>
                <Label>Date of Birth</Label>
                <Input
                  type="date"
                  value={form.dob}
                  onChange={(e) => setForm({ ...form, dob: e.target.value })}
                />
              </div>
              <div>
                <Label>Aadhaar Number (12 digits, encrypted)</Label>
                <Input
                  maxLength={12}
                  inputMode="numeric"
                  value={form.aadhaar}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      aadhaar: e.target.value.replace(/\D/g, ""),
                    })
                  }
                  placeholder="Optional"
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Aadhaar Address</Label>
                <Textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  placeholder="Full address as printed on Aadhaar card"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>10th Board</Label>
                  <Input
                    value={form.tenthBoard}
                    onChange={(e) =>
                      setForm({ ...form, tenthBoard: e.target.value })
                    }
                    placeholder="CBSE / ICSE / State"
                  />
                </div>
                <div>
                  <Label>10th Percentage (%)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={form.tenthPercent}
                    onChange={(e) =>
                      setForm({ ...form, tenthPercent: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-blue-900">
                    12th Marks (Auto-calculated strictly from English, Physics,
                    Chemistry &amp; Biology)
                  </p>
                  {eligibilityBadge && (
                    <Badge
                      variant={
                        effectiveTwelfthPercent !== null &&
                        effectiveTwelfthPercent >= 50
                          ? "success"
                          : "danger"
                      }
                    >
                      {eligibilityBadge}
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <Label>English / 100</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form.englishMarks}
                      onChange={(e) =>
                        setForm({ ...form, englishMarks: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Physics / 100</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form.physicsMarks}
                      onChange={(e) =>
                        setForm({ ...form, physicsMarks: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Chemistry / 100</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form.chemistryMarks}
                      onChange={(e) =>
                        setForm({ ...form, chemistryMarks: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Biology / 100</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form.biologyMarks}
                      onChange={(e) =>
                        setForm({ ...form, biologyMarks: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label>12th Percentage (%)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      readOnly={computedTwelfthPercent !== null}
                      value={
                        computedTwelfthPercent !== null
                          ? String(computedTwelfthPercent)
                          : form.twelfthPercent
                      }
                      onChange={(e) =>
                        setForm({ ...form, twelfthPercent: e.target.value })
                      }
                      placeholder="Auto-filled from 4 subjects"
                      className={
                        computedTwelfthPercent !== null
                          ? "bg-white font-semibold text-blue-900"
                          : ""
                      }
                    />
                  </div>
                  <div>
                    <Label>12th Board</Label>
                    <Input
                      value={form.twelfthBoard}
                      onChange={(e) =>
                        setForm({ ...form, twelfthBoard: e.target.value })
                      }
                      placeholder="CBSE / ISC / State"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Entrance / NEET Score (optional)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={form.entranceScore}
                    onChange={(e) =>
                      setForm({ ...form, entranceScore: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Father / Guardian Name</Label>
                  <Input
                    value={form.guardianName}
                    onChange={(e) =>
                      setForm({ ...form, guardianName: e.target.value })
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-4 text-xs text-slate-700 space-y-1">
                <p>
                  <strong>Applicant:</strong> {form.applicantName} ({form.email})
                </p>
                <p>
                  <strong>10th / 12th:</strong> {form.tenthPercent || "—"}% /{" "}
                  {effectiveTwelfthPercent !== null
                    ? `${effectiveTwelfthPercent}%`
                    : "—"}
                  {eligibilityBadge ? ` — ${eligibilityBadge}` : ""}
                </p>
                <p>
                  <strong>Aadhaar:</strong>{" "}
                  {form.aadhaar
                    ? `XXXX-XXXX-${form.aadhaar.slice(-4)}`
                    : "Not provided"}
                </p>
                <p className="text-slate-500 pt-1">
                  You can upload marksheets, ID proofs, and photo right after
                  saving inside Review / Docs.
                </p>
              </div>
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.consentAccepted}
                  onChange={(e) =>
                    setForm({ ...form, consentAccepted: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded"
                />
                <span>
                  I confirm the student has given explicit consent for Amka
                  EduLink and the college to store and process personal,
                  academic, and Aadhaar verification data (Policy v1.0).
                </span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.whatsappOptIn}
                  onChange={(e) =>
                    setForm({ ...form, whatsappOptIn: e.target.checked })
                  }
                  className="h-4 w-4 rounded"
                />
                <span>
                  Opt in for admission status &amp; fee reminders via WhatsApp
                </span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={step === 1}
              onClick={() => setStep((s) => s - 1)}
            >
              Back
            </Button>
            {step < 3 ? (
              <Button type="button" onClick={() => setStep((s) => s + 1)}>
                Next Step
              </Button>
            ) : (
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Application"}
              </Button>
            )}
          </div>
        </form>
      </Modal>

      {/* Application Detail, Document Upload & Verification Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          detailApp
            ? `${detailApp.applicantName} (${detailApp.applicationNo})`
            : "Application Details"
        }
        size="xl"
      >
        {detailApp && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
              <div>
                <p className="text-slate-500">Status</p>
                <Badge className="mt-1" variant={APP_STATUS_BADGE[detailApp.status]}>
                  {detailApp.status}
                </Badge>
              </div>
              <div>
                <p className="text-slate-500">Aadhaar (Masked)</p>
                <p className="mt-1 font-mono font-semibold text-slate-800">
                  {detailApp.aadhaarMasked}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Merit Score</p>
                <p className="mt-1 font-semibold text-slate-800">
                  {detailApp.meritScore
                    ? `${Number(detailApp.meritScore).toFixed(2)}%`
                    : "—"}
                  {detailApp.meritRank ? ` (Rank #${detailApp.meritRank})` : ""}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Seat Availability</p>
                <p className="mt-1 font-semibold text-slate-800">
                  {detailApp.course.filledSeats} / {detailApp.course.totalSeats}{" "}
                  filled
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 p-3.5 text-xs">
              <div>
                <p className="text-slate-400">College &amp; Course</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailApp.college.name}
                </p>
                <p className="text-blue-800 font-medium">{detailApp.course.name}</p>
                <p className="text-slate-500">Session: {detailApp.session.label}</p>
              </div>
              <div>
                <p className="text-slate-400">Parents / Contact</p>
                <p className="text-slate-800 mt-0.5">
                  Father: {detailApp.guardianName || "—"}
                </p>
                <p className="text-slate-800">
                  Mother: {detailApp.motherName || "—"}
                </p>
                <p className="text-slate-600">{detailApp.phone}</p>
              </div>
              <div className="flex flex-col justify-between">
                <div>
                  <p className="text-slate-400">Academics</p>
                  <p className="text-slate-800 mt-0.5">
                    10th:{" "}
                    {detailApp.tenthPercent !== null
                      ? `${Number(detailApp.tenthPercent)}%`
                      : "—"}{" "}
                    · 12th:{" "}
                    {detailApp.twelfthPercent !== null
                      ? `${Number(detailApp.twelfthPercent)}%`
                      : "—"}
                  </p>
                  {detailApp.neetRank && (
                    <p className="text-slate-600">NEET Rank: {detailApp.neetRank}</p>
                  )}
                </div>
                {canEdit && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start mt-2"
                    onClick={() => {
                      setDetailOpen(false);
                      setEditTarget({
                        id: detailApp.id,
                        applicationNo: detailApp.applicationNo,
                        status: detailApp.status,
                        student: detailApp.student,
                      });
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit Application
                  </Button>
                )}
              </div>
            </div>

            {detailApp.rejectionReason && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <strong>Rejection Reason:</strong> {detailApp.rejectionReason}
              </div>
            )}

            {/* Documents Section */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Uploaded Documents (Private Signed URLs)
                </h3>
                {canUploadDocs && detailApp.status !== "CONFIRMED" && (
                  <div className="flex items-center gap-2">
                    <Select
                      value={uploadType}
                      onChange={(e) =>
                        setUploadType(e.target.value as DocumentType)
                      }
                      className="h-8.5 text-xs w-44"
                    >
                      {DOC_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t.replace(/_/g, " ")}
                        </option>
                      ))}
                    </Select>
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading ? "Uploading..." : "Upload"}
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        onChange={handleUploadDoc}
                        disabled={uploading}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>

              {detailApp.documents.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-lg border border-dashed border-slate-200 p-4 text-center">
                  No documents uploaded yet. Accepted: PDF, JPEG, PNG, WEBP (max
                  5 MB).
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detailApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-800">
                          {doc.docType.replace(/_/g, " ")} ·{" "}
                          <span className="font-normal text-slate-500">
                            {doc.originalName}
                          </span>
                        </p>
                        <p className="text-slate-400">
                          {(doc.sizeBytes / 1024).toFixed(1)} KB
                          {doc.rejectionReason
                            ? ` · Reason: ${doc.rejectionReason}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            doc.verificationStatus === "APPROVED"
                              ? "success"
                              : doc.verificationStatus === "REJECTED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {doc.verificationStatus}
                        </Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openSignedDoc(doc.id)}
                        >
                          <ExternalLink className="h-3 w-3" /> View
                        </Button>
                        {canVerifyDocs && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Approve"
                              onClick={() => verifyDoc(doc.id, "APPROVED")}
                            >
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Reject"
                              onClick={() => verifyDoc(doc.id, "REJECTED")}
                            >
                              <XCircle className="h-4 w-4 text-red-600" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Staff Verification & Confirmation Actions */}
            {(canVerify || canConfirm) && detailApp.status !== "CONFIRMED" && (
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <Textarea
                  rows={2}
                  placeholder="Rejection reason (required only if rejecting application)..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {canVerify && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => reviewApp("WAITLISTED")}
                      >
                        Waitlist
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => reviewApp("REJECTED")}
                      >
                        Reject
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => reviewApp("APPROVED")}
                      >
                        <CheckCircle2 className="h-4 w-4" /> Approve
                      </Button>
                    </>
                  )}
                  {canConfirm && detailApp.status === "APPROVED" && (
                    <Button onClick={confirmAdmission}>
                      <BadgeCheck className="h-4 w-4" /> Confirm Admission &amp;
                      Enroll
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
