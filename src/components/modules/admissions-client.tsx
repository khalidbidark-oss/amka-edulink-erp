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
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";
import type { ApplicationStatus, DocumentType, UserRole, VerificationStatus } from "@prisma/client";

interface AppRow {
  id: string;
  collegeId: string;
  courseId: string;
  sessionId: string;
  applicationNo: string;
  currentStep: number;
  status: ApplicationStatus;
  applicantName: string;
  email: string;
  phone: string;
  aadhaarMasked: string;
  tenthPercent: string | null;
  twelfthPercent: string | null;
  meritScore: string | null;
  meritRank: number | null;
  consentAccepted: boolean;
  rejectionReason: string | null;
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string; totalSeats: number; filledSeats: number };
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

const APP_STATUS_BADGE: Record<ApplicationStatus, "default" | "info" | "warning" | "success" | "danger"> = {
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
  canVerify,
  canConfirm,
  canUploadDocs,
  canVerifyDocs,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canWrite: boolean;
  canVerify: boolean;
  canConfirm: boolean;
  canUploadDocs: boolean;
  canVerifyDocs: boolean;
}) {
  const canPickCollege = isSuperAdmin || role === "AGENT";
  const [items, setItems] = React.useState<AppRow[]>([]);
  const [colleges, setColleges] = React.useState<Array<{ id: string; name: string; code: string }>>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; name: string; code: string; collegeId: string }>>([]);
  const [sessions, setSessions] = React.useState<Array<{ id: string; label: string; collegeId: string }>>([]);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [sortMode, setSortMode] = React.useState<"recent" | "merit">("recent");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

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
    const vals = [form.englishMarks, form.physicsMarks, form.chemistryMarks, form.biologyMarks];
    if (vals.some((v) => v === "")) return null;
    const nums = vals.map(Number);
    if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 100)) return null;
    const total = nums.reduce((acc, n) => acc + n, 0);
    return Math.round((total / 400) * 10000) / 100;
  }, [form.englishMarks, form.physicsMarks, form.chemistryMarks, form.biologyMarks]);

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
        limit: "10",
        sort: sortMode,
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const res = await fetch(`/api/admissions?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load applications");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading applications.");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, sortMode]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (canPickCollege) {
      fetch("/api/colleges?all=true")
        .then((r) => r.json())
        .then((j) => setColleges(j.data ?? []))
        .catch(() => undefined);
    }
    fetch("/api/courses?all=true")
      .then((r) => r.json())
      .then((j) =>
        setCourses(
          (j.data ?? []).map((c: { id: string; name: string; code: string; collegeId?: string; college?: { id: string } }) => ({
            id: c.id,
            name: c.name,
            code: c.code,
            collegeId: c.collegeId ?? c.college?.id ?? "",
          }))
        )
      )
      .catch(() => undefined);
    fetch("/api/sessions?all=true")
      .then((r) => r.json())
      .then((j) => setSessions(j.data ?? []))
      .catch(() => undefined);
  }, [canPickCollege]);

  async function openDetail(id: string) {
    const res = await fetch(`/api/admissions/${id}`);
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
      const res = await fetch("/api/documents/upload", { method: "POST", body: fd });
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
    const res = await fetch(`/api/documents/${docId}/url`);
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
      body: JSON.stringify({ verificationStatus: status, rejectionReason: reason }),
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
    if (!confirm(`Confirm admission for ${detailApp.applicantName} and generate enrollment number?`)) return;
    const res = await fetch(`/api/admissions/${detailApp.id}/confirm`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Admission confirmation failed");
      return;
    }
    const commMsg = json.data.accruedCommission
      ? ` Commission ₹${json.data.accruedCommission} accrued.`
      : "";
    toast.success(`Confirmed! Enrollment No: ${json.data.enrollmentNo}.${commMsg}`);
    openDetail(detailApp.id);
    load();
  }

  async function computeMerit() {
    const first = items[0];
    const courseId = first?.courseId ?? courses[0]?.id;
    const sessionId = first?.sessionId ?? sessions[0]?.id;
    if (!courseId || !sessionId) {
      toast.error("Need at least one course and session to compute merit list.");
      return;
    }
    const res = await fetch("/api/admissions/merit-list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        collegeId: isSuperAdmin ? first?.collegeId : undefined,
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Online Admissions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Multi-step applications, private document verification, merit ranking &amp; enrollment confirmation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
                  courseId: courses.find((c) => !canPickCollege || c.collegeId === defCol)?.id ?? "",
                  sessionId: sessions.find((s) => !canPickCollege || !s.collegeId || s.collegeId === defCol)?.id ?? "",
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

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search app no, applicant, email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-44"
          >
            <option value="">All Status</option>
            {["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "WAITLISTED", "REJECTED", "CONFIRMED"].map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </Select>
          <Select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as "recent" | "merit")}
            className="sm:w-40"
          >
            <option value="recent">Sort: Recent</option>
            <option value="merit">Sort: Merit Rank</option>
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No applications found"
            description={role === "STUDENT" ? "Start your online admission application." : "No applications match the selected filter."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Applicant</th>
                  <th className="px-5 py-3 font-medium">Course / Session</th>
                  <th className="px-5 py-3 font-medium">Merit</th>
                  <th className="px-5 py-3 font-medium">Aadhaar</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{a.applicantName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{a.applicationNo}</p>
                      {a.student && (
                        <p className="text-[11px] font-mono text-emerald-700 font-semibold">
                          Enroll: {a.student.enrollmentNo}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="info">{a.college.code}</Badge>
                      <span className="ml-1.5 text-xs font-medium text-slate-700">{a.course.code}</span>
                      <p className="text-[11px] text-slate-400">{a.session.label} · {a._count.documents} docs</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs tabular-nums">
                      {a.meritScore ? (
                        <>
                          <p className="font-semibold text-slate-800">{Number(a.meritScore).toFixed(2)}%</p>
                          {a.meritRank && <p className="text-indigo-700 font-medium">Rank #{a.meritRank}</p>}
                        </>
                      ) : "—"}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                      {a.aadhaarMasked}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={APP_STATUS_BADGE[a.status]}>
                        {a.status.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button variant="outline" size="sm" onClick={() => openDetail(a.id)}>
                        <FileText className="h-3.5 w-3.5" /> Review / Docs
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Card>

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
                className={`flex-1 rounded-full h-1.5 ${s <= step ? "bg-blue-700" : "bg-slate-200"}`}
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
                    onChange={(e) => setForm({ ...form, collegeId: e.target.value, courseId: "", sessionId: "" })}
                    required
                  >
                    <option value="">Select college...</option>
                    {colleges.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                    ))}
                  </Select>
                </div>
              )}
              <div>
                <Label>Course *</Label>
                <Select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} required>
                  <option value="">Select course...</option>
                  {courses
                    .filter((c) => !canPickCollege || !form.collegeId || c.collegeId === form.collegeId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                    ))}
                </Select>
              </div>
              <div>
                <Label>Session *</Label>
                <Select value={form.sessionId} onChange={(e) => setForm({ ...form, sessionId: e.target.value })} required>
                  <option value="">Select session...</option>
                  {sessions
                    .filter((s) => !canPickCollege || !form.collegeId || !s.collegeId || s.collegeId === form.collegeId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                </Select>
              </div>
              <div>
                <Label>Applicant Full Name *</Label>
                <Input value={form.applicantName} onChange={(e) => setForm({ ...form, applicantName: e.target.value })} required />
              </div>
              <div>
                <Label>Email *</Label>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
              <div>
                <Label>Mobile Number *</Label>
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98XXXXXXXX" required />
              </div>
              <div>
                <Label>Date of Birth</Label>
                <Input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
              </div>
              <div>
                <Label>Aadhaar Number (12 digits, encrypted)</Label>
                <Input
                  maxLength={12}
                  inputMode="numeric"
                  value={form.aadhaar}
                  onChange={(e) => setForm({ ...form, aadhaar: e.target.value.replace(/\D/g, "") })}
                  placeholder="Optional"
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Aadhaar Address</Label>
                <Textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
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
                  <Input value={form.tenthBoard} onChange={(e) => setForm({ ...form, tenthBoard: e.target.value })} placeholder="CBSE / ICSE / State" />
                </div>
                <div>
                  <Label>10th Percentage (%)</Label>
                  <Input type="number" step="0.01" min={0} max={100} value={form.tenthPercent} onChange={(e) => setForm({ ...form, tenthPercent: e.target.value })} />
                </div>
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-blue-900">
                    12th Marks (Auto-calculated strictly from English, Physics, Chemistry &amp; Biology)
                  </p>
                  {eligibilityBadge && (
                    <Badge variant={effectiveTwelfthPercent !== null && effectiveTwelfthPercent >= 50 ? "success" : "danger"}>
                      {eligibilityBadge}
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <Label>English / 100</Label>
                    <Input type="number" min={0} max={100} value={form.englishMarks} onChange={(e) => setForm({ ...form, englishMarks: e.target.value })} />
                  </div>
                  <div>
                    <Label>Physics / 100</Label>
                    <Input type="number" min={0} max={100} value={form.physicsMarks} onChange={(e) => setForm({ ...form, physicsMarks: e.target.value })} />
                  </div>
                  <div>
                    <Label>Chemistry / 100</Label>
                    <Input type="number" min={0} max={100} value={form.chemistryMarks} onChange={(e) => setForm({ ...form, chemistryMarks: e.target.value })} />
                  </div>
                  <div>
                    <Label>Biology / 100</Label>
                    <Input type="number" min={0} max={100} value={form.biologyMarks} onChange={(e) => setForm({ ...form, biologyMarks: e.target.value })} />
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
                      value={computedTwelfthPercent !== null ? String(computedTwelfthPercent) : form.twelfthPercent}
                      onChange={(e) => setForm({ ...form, twelfthPercent: e.target.value })}
                      placeholder="Auto-filled from 4 subjects"
                      className={computedTwelfthPercent !== null ? "bg-white font-semibold text-blue-900" : ""}
                    />
                  </div>
                  <div>
                    <Label>12th Board</Label>
                    <Input value={form.twelfthBoard} onChange={(e) => setForm({ ...form, twelfthBoard: e.target.value })} placeholder="CBSE / ISC / State" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Entrance / NEET Score (optional)</Label>
                  <Input type="number" step="0.01" value={form.entranceScore} onChange={(e) => setForm({ ...form, entranceScore: e.target.value })} />
                </div>
                <div>
                  <Label>Father / Guardian Name</Label>
                  <Input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-4 text-xs text-slate-700 space-y-1">
                <p><strong>Applicant:</strong> {form.applicantName} ({form.email})</p>
                <p>
                  <strong>10th / 12th:</strong> {form.tenthPercent || "—"}% /{" "}
                  {effectiveTwelfthPercent !== null ? `${effectiveTwelfthPercent}%` : "—"}
                  {eligibilityBadge ? ` — ${eligibilityBadge}` : ""}
                </p>
                <p><strong>Aadhaar:</strong> {form.aadhaar ? `XXXX-XXXX-${form.aadhaar.slice(-4)}` : "Not provided"}</p>
                <p className="text-slate-500 pt-1">You can upload marksheets, ID proofs, and photo right after saving inside Review / Docs.</p>
              </div>
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={form.consentAccepted} onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })} className="mt-0.5 h-4 w-4 rounded" />
                <span>I confirm the student has given explicit consent for Amka EduLink and the college to store and process personal, academic, and Aadhaar verification data (Policy v1.0).</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={form.whatsappOptIn} onChange={(e) => setForm({ ...form, whatsappOptIn: e.target.checked })} className="h-4 w-4 rounded" />
                <span>Opt in for admission status &amp; fee reminders via WhatsApp</span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button type="button" variant="outline" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>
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
        title={detailApp ? `${detailApp.applicantName} (${detailApp.applicationNo})` : "Application Details"}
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
                <p className="mt-1 font-mono font-semibold text-slate-800">{detailApp.aadhaarMasked}</p>
              </div>
              <div>
                <p className="text-slate-500">Merit Score</p>
                <p className="mt-1 font-semibold text-slate-800">
                  {detailApp.meritScore ? `${Number(detailApp.meritScore).toFixed(2)}%` : "—"}
                  {detailApp.meritRank ? ` (Rank #${detailApp.meritRank})` : ""}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Seat Availability</p>
                <p className="mt-1 font-semibold text-slate-800">
                  {detailApp.course.filledSeats} / {detailApp.course.totalSeats} filled
                </p>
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
                      onChange={(e) => setUploadType(e.target.value as DocumentType)}
                      className="h-8.5 text-xs w-44"
                    >
                      {DOC_TYPES.map((t) => (
                        <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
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
                  No documents uploaded yet. Accepted: PDF, JPEG, PNG, WEBP (max 5 MB).
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detailApp.documents.map((doc) => (
                    <div key={doc.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">
                          {doc.docType.replace(/_/g, " ")} ·{" "}
                          <span className="font-normal text-slate-500">{doc.originalName}</span>
                        </p>
                        <p className="text-slate-400">
                          {(doc.sizeBytes / 1024).toFixed(1)} KB
                          {doc.rejectionReason ? ` · Reason: ${doc.rejectionReason}` : ""}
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
                        <Button variant="outline" size="sm" onClick={() => openSignedDoc(doc.id)}>
                          <ExternalLink className="h-3 w-3" /> View
                        </Button>
                        {canVerifyDocs && (
                          <>
                            <Button variant="ghost" size="icon" title="Approve" onClick={() => verifyDoc(doc.id, "APPROVED")}>
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            </Button>
                            <Button variant="ghost" size="icon" title="Reject" onClick={() => verifyDoc(doc.id, "REJECTED")}>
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
                      <Button variant="outline" onClick={() => reviewApp("WAITLISTED")}>
                        Waitlist
                      </Button>
                      <Button variant="destructive" onClick={() => reviewApp("REJECTED")}>
                        Reject
                      </Button>
                      <Button variant="secondary" onClick={() => reviewApp("APPROVED")}>
                        <CheckCircle2 className="h-4 w-4" /> Approve
                      </Button>
                    </>
                  )}
                  {canConfirm && detailApp.status === "APPROVED" && (
                    <Button onClick={confirmAdmission}>
                      <BadgeCheck className="h-4 w-4" /> Confirm Admission &amp; Enroll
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
