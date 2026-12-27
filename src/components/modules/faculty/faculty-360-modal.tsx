"use client";

import * as React from "react";
import {
  Camera,
  Download,
  ExternalLink,
  FileText,
  IdCard,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatDate, formatINR } from "@/lib/utils";
import {
  FACULTY_CATEGORY_LABELS,
  FACULTY_DOC_TYPES,
  FACULTY_STATUS_LABELS,
  formatFacultyFullName,
} from "@/lib/faculty-constants";
import type { FacultyCategory, FacultyStatus } from "@prisma/client";

interface Faculty360Data {
  id: string;
  employeeCode: string;
  salutation: string | null;
  fullName: string;
  facultyCategory: FacultyCategory;
  designation: string;
  department: string;
  qualification: string | null;
  specialization: string | null;
  experienceYears: number | null;
  employmentType: string;
  joiningDate: string;
  councilRegNo: string | null;
  phone: string | null;
  email: string;
  address: string | null;
  aadhaarMasked: string;
  monthlySalary: number | null;
  panNumber: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  bankIfsc: string | null;
  bio: string | null;
  showOnWebsite: boolean;
  displayOrder: number;
  status: FacultyStatus;
  photoUrl: string | null;
  college: { name: string; code: string } | null;
  user: { id: string; email: string; role: string } | null;
  facultyCourses: Array<{
    id: string;
    subjectsTaught: string | null;
    course: { name: string } | null;
    masterCourse: { name: string } | null;
  }>;
  facultyDocuments: Array<{
    id: string;
    docType: string;
    originalName: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  idCards: Array<{ id: string; cardNo: string; validUntil: string }>;
  leaveRequests: Array<{ id: string; startDate: string; endDate: string; status: string }>;
}

export function Faculty360Modal({
  facultyId,
  isSuperAdmin,
  canManage,
  onClose,
  onUpdated,
}: {
  facultyId: string | null;
  isSuperAdmin: boolean;
  canManage: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const [data, setData] = React.useState<Faculty360Data | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [docType, setDocType] = React.useState("DEGREE_CERTIFICATE");
  const [uploading, setUploading] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [issuingCard, setIssuingCard] = React.useState(false);
  const photoRef = React.useRef<HTMLInputElement>(null);
  const docRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    if (!facultyId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/faculty/${facultyId}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setData(json.data);
      else toast.error(json.error || "Could not load faculty profile.");
    } finally {
      setLoading(false);
    }
  }, [facultyId]);

  React.useEffect(() => {
    if (facultyId) load();
    else setData(null);
  }, [facultyId, load]);

  async function uploadPhoto(file: File | undefined) {
    if (!file || !facultyId) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/faculty/${facultyId}/photo`, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Photo upload failed.");
        return;
      }
      toast.success("Photo updated!");
      await load();
      await onUpdated();
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function uploadDocument(file: File | undefined) {
    if (!file || !facultyId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("docType", docType);
      const res = await fetch(`/api/faculty/${facultyId}/documents`, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Document upload failed.");
        return;
      }
      toast.success("Document uploaded!");
      await load();
    } finally {
      setUploading(false);
    }
  }

  async function issueIdCard() {
    if (!data) return;
    setIssuingCard(true);
    try {
      const validUntil = new Date();
      validUntil.setFullYear(validUntil.getFullYear() + 3);
      const res = await fetch("/api/id-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holderType: "STAFF",
          holderIds: [data.id],
          validUntil: validUntil.toISOString().slice(0, 10),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not issue Faculty ID Card.");
        return;
      }
      toast.success("Faculty QR ID Card issued!");
      await load();
    } finally {
      setIssuingCard(false);
    }
  }

  return (
    <Modal
      open={Boolean(facultyId)}
      onClose={onClose}
      title={data ? formatFacultyFullName(data.salutation, data.fullName) : "Faculty 360° Profile"}
      description={data ? `${data.employeeCode} · ${data.designation} · ${data.department}` : ""}
      size="xl"
    >
      {loading && !data ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading 360° profile...
        </div>
      ) : data ? (
        <div className="space-y-4 text-xs">
          {/* Header summary */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="flex items-center gap-3.5">
              <div className="relative h-16 w-16 rounded-full border border-slate-300 bg-blue-50 overflow-hidden flex items-center justify-center shrink-0">
                {data.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={data.photoUrl} alt={data.fullName} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-base font-bold text-blue-900">
                    {data.fullName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div>
                <p className="text-base font-bold text-slate-900">
                  {formatFacultyFullName(data.salutation, data.fullName)}
                </p>
                <p className="text-slate-600">{data.designation} · {data.department}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Badge variant="info">{FACULTY_CATEGORY_LABELS[data.facultyCategory]}</Badge>
                  <Badge variant={data.status === "ACTIVE" ? "success" : "warning"}>
                    {FACULTY_STATUS_LABELS[data.status]}
                  </Badge>
                  <Badge variant={data.showOnWebsite ? "success" : "muted"}>
                    Website: {data.showOnWebsite ? "Visible" : "Hidden"}
                  </Badge>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {canManage && (
                <>
                  <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => uploadPhoto(e.target.files?.[0])} />
                  <Button size="sm" variant="outline" disabled={uploadingPhoto} onClick={() => photoRef.current?.click()}>
                    <Camera className="h-3.5 w-3.5" /> {uploadingPhoto ? "Uploading..." : "Photo"}
                  </Button>
                </>
              )}
              <a href={`/api/pdf/faculty-profile/${data.id}`} target="_blank" rel="noopener noreferrer">
                <Button size="sm"><Download className="h-3.5 w-3.5" /> Profile PDF</Button>
              </a>
              {data.idCards[0] ? (
                <a href={`/api/pdf/id-cards/${data.idCards[0].id}`} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" variant="secondary"><IdCard className="h-3.5 w-3.5" /> ID Card PDF</Button>
                </a>
              ) : canManage ? (
                <Button size="sm" variant="outline" disabled={issuingCard} onClick={issueIdCard}>
                  <IdCard className="h-3.5 w-3.5" /> {issuingCard ? "Issuing..." : "Issue ID Card"}
                </Button>
              ) : null}
            </div>
          </div>

          {/* Grid details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 p-3 space-y-1">
              <p className="font-bold text-slate-800">Academic &amp; Role</p>
              <p>College: <strong>{data.college?.name ?? "All Colleges (Common)"}</strong></p>
              <p>Qualification: <strong>{data.qualification || "—"}</strong></p>
              <p>Specialization: {data.specialization || "—"}</p>
              <p>Experience: {data.experienceYears !== null ? `${data.experienceYears} yrs` : "—"}</p>
              <p>Reg. No.: <span className="font-mono">{data.councilRegNo || "—"}</span></p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3 space-y-1">
              <p className="font-bold text-slate-800">Contact &amp; Identity</p>
              <p>Phone: <strong>{data.phone || "—"}</strong></p>
              <p>Email: {data.email}</p>
              <p>Aadhaar: <span className="font-mono">{data.aadhaarMasked}</span></p>
              <p>Joined: {formatDate(data.joiningDate)}</p>
              <p>ERP Login: <strong>{data.user ? data.user.email : "Not Created"}</strong></p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3 space-y-1">
              <p className="font-bold text-slate-800">Payroll (Private)</p>
              <p>Monthly Salary: <strong>{data.monthlySalary !== null ? formatINR(data.monthlySalary) : "Restricted"}</strong></p>
              <p>PAN: <span className="font-mono">{data.panNumber || "—"}</span></p>
              <p>Bank: {data.bankName || "—"}</p>
              <p>IFSC: <span className="font-mono">{data.bankIfsc || "—"}</span></p>
              <p>Employment: {data.employmentType}</p>
            </div>
          </div>

          {data.facultyCourses.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
              <p className="font-bold text-slate-800">Assigned Courses</p>
              <div className="flex flex-wrap gap-1.5">
                {data.facultyCourses.map((fc) => (
                  <Badge key={fc.id} variant="info">
                    {fc.course?.name ?? fc.masterCourse?.name ?? "Course"}
                    {fc.subjectsTaught ? ` (${fc.subjectsTaught})` : ""}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Documents Upload */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3.5 py-2.5 border-b border-slate-200">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" /> Faculty Documents ({data.facultyDocuments.length})
              </span>
              {canManage && (
                <div className="flex items-center gap-2">
                  <Select value={docType} onChange={(e) => setDocType(e.target.value)} className="h-7 text-[11px] w-48">
                    {FACULTY_DOC_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </Select>
                  <input ref={docRef} type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => uploadDocument(e.target.files?.[0])} />
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={uploading} onClick={() => docRef.current?.click()}>
                    <Upload className="h-3 w-3" /> {uploading ? "Uploading..." : "Upload"}
                  </Button>
                </div>
              )}
            </div>
            {data.facultyDocuments.length === 0 ? (
              <p className="p-4 text-center text-slate-400">No documents uploaded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.facultyDocuments.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{doc.originalName}</p>
                      <p className="text-[10px] text-slate-400">{doc.docType.replaceAll("_", " ")} · {(doc.sizeBytes / 1024).toFixed(1)} KB</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`/api/faculty/${data.id}/documents?docId=${doc.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                      >
                        View <ExternalLink className="h-3 w-3" />
                      </a>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Delete "${doc.originalName}"?`)) return;
                            const r = await fetch(`/api/faculty/${data.id}/documents?docId=${doc.id}`, { method: "DELETE" });
                            if (r.ok) {
                              toast.success("Document removed.");
                              load();
                            }
                          }}
                          className="text-red-600 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
