"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bus,
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Home,
  IdCard,
  Loader2,
  MessageCircle,
  Upload,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatDate, formatINR } from "@/lib/utils";
import type { DocumentType } from "@prisma/client";

const DOC_TYPES: DocumentType[] = [
  "MARKSHEET_10TH",
  "MARKSHEET_12TH",
  "GRADUATION_MARKSHEET",
  "TRANSFER_CERTIFICATE",
  "AADHAAR_CARD",
  "PHOTO",
  "SIGNATURE",
  "CASTE_CERTIFICATE",
  "INCOME_CERTIFICATE",
  "OTHER",
];

type ProfileTab = "overview" | "docs" | "fees" | "hostel" | "idcard";

interface Student360Data {
  id: string;
  enrollmentNo: string;
  fullName: string;
  guardianName: string | null;
  motherName: string | null;
  dob: string | null;
  gender: string | null;
  bloodGroup: string | null;
  phone: string;
  email: string;
  address: string | null;
  city: string | null;
  state: string | null;
  aadhaarMasked: string;
  currentSemester: string | null;
  currentYear?: number;
  admissionSession?: { label: string } | null;
  tenthPercent: string | null;
  twelfthPercent: string | null;
  neetRank: string | null;
  remarks: string | null;
  status: string;
  admittedAt: string;
  photoUrl: string | null;
  docChecklist: Record<string, boolean> | null;
  checklistSchema: Array<{ key: string; label: string }>;
  college: { name: string; code: string; contactPhone: string };
  course: { name: string; code: string };
  session: { label: string };
  agent: { agentCode: string; agencyName: string } | null;
  documents: Array<{
    id: string;
    docType: string;
    originalName: string;
    verificationStatus: string;
    createdAt: string;
  }>;
  studentFeeAssignments: Array<{
    id: string;
    title: string;
    yearNumber?: number | null;
    yearLabel?: string | null;
    session?: { label: string } | null;
    netAmount: string;
    installments: Array<{ amountDue: string; lateFine: string; amountPaid: string; status: string }>;
  }>;
  payments: Array<{
    id: string;
    amount: string;
    method: string;
    status: string;
    paidAt: string | null;
    receipt: { id: string; receiptNo: string } | null;
  }>;
  feeSummary: { totalBilled: number; totalPaid: number; totalPending: number };
  hostelAllocations: Array<{
    id: string;
    bedNo: string;
    isActive: boolean;
    room: {
      roomNo: string;
      hostel: { name: string; type: string };
    };
  }>;
  hostelGatePasses?: Array<{
    id: string;
    passNo: string;
    passType: string;
    destination: string;
    outDatetime: string;
    expectedReturnDatetime: string;
    status: string;
  }>;
  transportAllocations: Array<{
    id: string;
    isActive: boolean;
    passNo: string | null;
    route: { routeName: string; routeCode: string | null };
    stop: { stopName: string };
  }>;
  idCards: Array<{ id: string; cardNo: string; validUntil: string; status?: string; qrToken?: string }>;
  results?: Array<{
    id: string;
    examId: string;
    totalMarks: string | number;
    maxTotal: string | number;
    percentage: string | number;
    overallGrade: string;
    overallDivision: string | null;
    backlogCount: number;
    classRank: number | null;
    resultStatus: string;
    publishedAt: string;
    exam: {
      id: string;
      name: string;
      examType: string;
      academicYear: number;
      session: { label: string };
    };
  }>;
  libraryIssues?: Array<{
    id: string;
    dueDate: string;
    returnedAt: string | null;
    fineAmount: string | number;
    fineStatus?: string;
    copy: { barcode: string; accessionNo?: string | null; book: { title: string } };
  }>;
  lmsSubmissions?: Array<{
    id: string;
    marksObtained: string | number | null;
    status?: string;
    assignment: { title: string; maxMarks: string | number };
  }>;
}

export function Student360Modal({
  studentId,
  canEdit,
  onClose,
  onUpdated,
}: {
  studentId: string | null;
  canEdit: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const [tab, setTab] = React.useState<ProfileTab>("overview");
  const [data, setData] = React.useState<Student360Data | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [uploadingDoc, setUploadingDoc] = React.useState(false);
  const [docType, setDocType] = React.useState<DocumentType>("MARKSHEET_10TH");
  const photoInputRef = React.useRef<HTMLInputElement>(null);
  const docInputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/students/${studentId}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not load student profile.");
        return;
      }
      setData(json.data);
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  React.useEffect(() => {
    if (!studentId) {
      setData(null);
      return;
    }
    setTab("overview");
    load();
  }, [studentId, load]);

  async function handlePhotoUpload(file: File | undefined) {
    if (!file || !studentId) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/students/${studentId}/photo`, { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Photo upload failed.");
        return;
      }
      toast.success("Passport photo updated!");
      await load();
      await onUpdated();
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  }

  async function handleDocUpload(file: File | undefined) {
    if (!file || !studentId) return;
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("docType", docType);
      const res = await fetch(`/api/students/${studentId}/documents`, { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Document upload failed.");
        return;
      }
      toast.success("Document uploaded!");
      await load();
      await onUpdated();
    } finally {
      setUploadingDoc(false);
      if (docInputRef.current) docInputRef.current.value = "";
    }
  }

  async function toggleChecklistItem(key: string) {
    if (!data || !studentId) return;
    const current =
      data.docChecklist && typeof data.docChecklist === "object" ? { ...data.docChecklist } : {};
    current[key] = !current[key];
    const res = await fetch(`/api/students/${studentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docChecklist: current }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Could not update checklist.");
      return;
    }
    setData((prev) => (prev ? { ...prev, docChecklist: current } : prev));
    toast.success("Original document status updated.");
    await onUpdated();
  }

  const digits = (data?.phone ?? "").replace(/\D/g, "");
  const waHref = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(
    `Hello ${data?.fullName ?? ""}, message from AMKA EduLink (${data?.enrollmentNo ?? ""}).`
  )}`;

  return (
    <Modal
      open={Boolean(studentId)}
      onClose={onClose}
      title={data ? `Student 360° Profile — ${data.fullName}` : "Student 360° Profile"}
      description={data ? `${data.enrollmentNo} · ${data.college.name} · ${data.course.name}` : ""}
      size="xl"
    >
      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading 360° student profile...
        </div>
      ) : data ? (
        <div className="space-y-4">
          {/* Header Strip + Quick Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3.5">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-300 bg-white flex items-center justify-center">
                {data.photoUrl ? (
                  <img src={data.photoUrl} alt={data.fullName} className="h-full w-full object-cover" />
                ) : (
                  <UserRound className="h-8 w-8 text-slate-300" />
                )}
              </div>
              <div className="text-xs space-y-0.5">
                <p className="text-base font-bold text-slate-900">{data.fullName}</p>
                <p className="font-mono font-semibold text-blue-800">{data.enrollmentNo}</p>
                <p className="text-slate-600">{data.college.name} · {data.course.name}</p>
                <Badge variant={data.status === "ACTIVE" ? "success" : "muted"}>{data.status}</Badge>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Link href="/fee-collection" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">
                <CreditCard className="h-3.5 w-3.5" /> Collect Fee
              </Link>
              <a href={`/api/pdf/student-profile/${data.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <Download className="h-3.5 w-3.5" /> Profile PDF
              </a>
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            </div>
          </div>

          {/* 5 Profile Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                { id: "overview", label: "Overview & Personal" },
                { id: "docs", label: "Academic & Original Docs" },
                { id: "fees", label: "Fee Ledger Summary" },
                { id: "hostel", label: "Hostel & Transport" },
                { id: "idcard", label: "ID Card, Exams & Printables" },
              ] as Array<{ id: ProfileTab; label: string }>
            ).map((t) => (
              <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "ghost"} onClick={() => setTab(t.id)}>
                {t.label}
              </Button>
            ))}
          </div>

          {/* Tab 1: Overview */}
          {tab === "overview" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs rounded-xl border border-slate-200 p-4">
              <div><span className="text-slate-500 block">Father / Mother</span><strong>{data.guardianName || "—"} / {data.motherName || "—"}</strong></div>
              <div><span className="text-slate-500 block">DOB / Gender / Blood Group</span><strong>{data.dob ? formatDate(data.dob) : "—"} · {data.gender || "—"} · {data.bloodGroup || "—"}</strong></div>
              <div><span className="text-slate-500 block">Phone / Email</span><strong>{data.phone} · {data.email}</strong></div>
              <div><span className="text-slate-500 block">Aadhaar (Masked)</span><strong className="font-mono">{data.aadhaarMasked}</strong></div>
              <div><span className="text-slate-500 block">Session / Semester</span><strong>{data.session.label} · {data.currentSemester || "—"}</strong></div>
              <div><span className="text-slate-500 block">Admitted / Agent</span><strong>{formatDate(data.admittedAt)} · {data.agent ? `${data.agent.agentCode} (${data.agent.agencyName})` : "Direct"}</strong></div>
              <div className="sm:col-span-2"><span className="text-slate-500 block">Address</span><strong>{[data.address, data.city, data.state].filter(Boolean).join(", ") || "—"}</strong></div>
              {data.remarks && <div className="sm:col-span-2"><span className="text-slate-500 block">Remarks</span><strong>{data.remarks}</strong></div>}
            </div>
          )}

          {/* Tab 2: Academic, Photo & Original Documents */}
          {tab === "docs" && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
                <div><span className="text-slate-500 block">10th %</span><strong className="text-sm">{data.tenthPercent ? `${Number(data.tenthPercent)}%` : "—"}</strong></div>
                <div><span className="text-slate-500 block">12th %</span><strong className="text-sm">{data.twelfthPercent ? `${Number(data.twelfthPercent)}%` : "—"}</strong></div>
                <div><span className="text-slate-500 block">NEET Rank</span><strong className="text-sm">{data.neetRank || "N/A"}</strong></div>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                  <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handlePhotoUpload(e.target.files?.[0])} />
                  <Button size="sm" variant="outline" disabled={uploadingPhoto} onClick={() => photoInputRef.current?.click()}>
                    <Camera className="h-3.5 w-3.5" /> {uploadingPhoto ? "Uploading..." : "Upload / Update Passport Photo"}
                  </Button>
                  <div className="flex items-center gap-1.5 ml-auto">
                    <Select value={docType} onChange={(e) => setDocType(e.target.value as DocumentType)} className="h-8 text-xs w-44">
                      {DOC_TYPES.map((dt) => <option key={dt} value={dt}>{dt.replaceAll("_", " ")}</option>)}
                    </Select>
                    <input ref={docInputRef} type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleDocUpload(e.target.files?.[0])} />
                    <Button size="sm" disabled={uploadingDoc} onClick={() => docInputRef.current?.click()}>
                      <Upload className="h-3.5 w-3.5" /> {uploadingDoc ? "Uploading..." : "Upload Scan"}
                    </Button>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-3.5 py-2 font-bold text-slate-800 border-b border-slate-200">
                  Original Documents Checklist (Toggle Physical Submission)
                </div>
                <div className="divide-y divide-slate-100">
                  {data.checklistSchema.map((item) => {
                    const submitted = Boolean(data.docChecklist?.[item.key]);
                    return (
                      <div key={item.key} className="flex items-center justify-between gap-2 px-3.5 py-2">
                        <span className="text-slate-800">{item.label}</span>
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => toggleChecklistItem(item.key)}
                            className={`rounded-full px-3 py-0.5 text-[11px] font-bold border cursor-pointer ${
                              submitted
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-amber-300 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {submitted ? "✓ Submitted" : "Pending"}
                          </button>
                        ) : (
                          <Badge variant={submitted ? "success" : "warning"}>
                            {submitted ? "Submitted" : "Pending"}
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {data.documents.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="bg-slate-50 px-3.5 py-2 font-bold text-slate-800 border-b border-slate-200">
                    Uploaded Digital Document Scans ({data.documents.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.documents.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{doc.originalName}</p>
                          <p className="text-[10px] text-slate-500">{doc.docType.replaceAll("_", " ")} · {formatDate(doc.createdAt)}</p>
                        </div>
                        <a href={`/api/documents/${doc.id}/url`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline">
                          Preview <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Fee Ledger Summary */}
          {tab === "fees" && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
                <div><p className="text-slate-500">Total Billed</p><p className="text-base font-bold text-slate-900">{formatINR(data.feeSummary.totalBilled)}</p></div>
                <div><p className="text-slate-500">Total Paid</p><p className="text-base font-bold text-emerald-700">{formatINR(data.feeSummary.totalPaid)}</p></div>
                <div><p className="text-slate-500">Pending Balance</p><p className="text-base font-bold text-amber-700">{formatINR(data.feeSummary.totalPending)}</p></div>
              </div>
              {data.studentFeeAssignments.length > 0 && (() => {
                const buckets = new Map<string, { label: string; billed: number; paid: number; pending: number; items: typeof data.studentFeeAssignments }>();
                for (const asg of data.studentFeeAssignments) {
                  const lbl = asg.yearLabel
                    ? `${asg.yearLabel}${asg.session?.label ? ` (${asg.session.label})` : ""}`
                    : "General / Other Fees";
                  let b = buckets.get(lbl);
                  if (!b) {
                    b = { label: lbl, billed: 0, paid: 0, pending: 0, items: [] };
                    buckets.set(lbl, b);
                  }
                  const billed = asg.installments.reduce((s, i) => s + Number(i.amountDue) + Number(i.lateFine), 0);
                  const paid = asg.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
                  b.billed += billed;
                  b.paid += paid;
                  b.pending += Math.max(0, billed - paid);
                  b.items.push(asg);
                }
                return Array.from(buckets.values()).map((bucket) => (
                  <div key={bucket.label} className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 px-3.5 py-2 font-bold text-slate-900">
                      <span>{bucket.label}</span>
                      <span className="text-[11px] font-semibold">
                        Billed {formatINR(bucket.billed)} · Paid <span className="text-emerald-700">{formatINR(bucket.paid)}</span> · Due <span className="text-amber-700">{formatINR(bucket.pending)}</span>
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {bucket.items.map((asg) => {
                        const billed = asg.installments.reduce((s, i) => s + Number(i.amountDue) + Number(i.lateFine), 0);
                        const paid = asg.installments.reduce((s, i) => s + Number(i.amountPaid), 0);
                        const due = Math.max(0, billed - paid);
                        return (
                          <div key={asg.id} className="flex items-center justify-between px-3.5 py-1.5">
                            <span className="text-slate-800">{asg.title}</span>
                            <span className="tabular-nums text-[11px]">
                              {formatINR(paid)} / {formatINR(billed)} {due > 0.01 ? <strong className="text-amber-700 ml-1">(Due {formatINR(due)})</strong> : <strong className="text-emerald-700 ml-1">(Paid)</strong>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
              {data.payments.length === 0 ? (
                <p className="text-slate-500 py-4 text-center">No fee payments recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {data.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-3.5 py-2.5">
                      <div>
                        <span className="font-mono font-bold text-blue-800">{p.receipt?.receiptNo ?? p.id.slice(-6)}</span>
                        <span className="ml-2 text-slate-500">{p.method} · {formatDate(p.paidAt ?? "")}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="text-emerald-700">{formatINR(p.amount)}</strong>
                        {p.receipt && (
                          <a href={`/api/pdf/receipts/${p.receipt.id}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 font-semibold hover:underline">
                            PDF
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <a href={`/api/pdf/student-statement/${data.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50">
                  <FileText className="h-3.5 w-3.5" /> Fee Statement PDF
                </a>
                <Link href="/fee-collection" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 font-semibold text-white hover:bg-blue-800">
                  Open Fees Module
                </Link>
              </div>
            </div>
          )}

          {/* Tab 4: Hostel & Transport */}
          {tab === "hostel" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <p className="font-bold text-slate-900 flex items-center gap-1.5"><Home className="h-4 w-4 text-blue-700" /> Hostel Allocations</p>
                {data.hostelAllocations.length === 0 ? (
                  <p className="text-slate-500">No hostel bed assigned.</p>
                ) : (
                  data.hostelAllocations.map((h) => (
                    <div key={h.id} className="rounded-lg bg-slate-50 p-2.5 border border-slate-200">
                      <p className="font-semibold">{h.room.hostel.name} · Room {h.room.roomNo} / Bed {h.bedNo}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge variant={h.isActive ? "success" : "muted"}>{h.isActive ? "Active" : "Vacated"}</Badge>
                        <a href={`/api/pdf/hostel-transport?type=allotment&id=${h.id}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 font-semibold hover:underline">Allotment Slip PDF</a>
                      </div>
                    </div>
                  ))
                )}
                {data.hostelGatePasses && data.hostelGatePasses.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <p className="font-bold text-slate-700 text-[11px]">Recent Gate Passes ({data.hostelGatePasses.length})</p>
                    {data.hostelGatePasses.slice(0, 4).map((gp) => (
                      <div key={gp.id} className="flex items-center justify-between gap-2 text-[11px] rounded bg-slate-50 px-2 py-1 border border-slate-200">
                        <span className="truncate font-medium">{gp.passNo} → {gp.destination}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant={gp.status === "RETURNED" ? "success" : gp.status === "OUT" ? "warning" : "muted"}>{gp.status}</Badge>
                          <a href={`/api/pdf/hostel-transport?type=gatepass&id=${gp.id}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 font-semibold hover:underline">PDF</a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <p className="font-bold text-slate-900 flex items-center gap-1.5"><Bus className="h-4 w-4 text-emerald-700" /> Transport Allocations</p>
                {data.transportAllocations.length === 0 ? (
                  <p className="text-slate-500">No transport route assigned.</p>
                ) : (
                  data.transportAllocations.map((t) => (
                    <div key={t.id} className="rounded-lg bg-slate-50 p-2.5 border border-slate-200">
                      <p className="font-semibold">{t.route.routeName} · Stop: {t.stop.stopName}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge variant={t.isActive ? "success" : "muted"}>{t.isActive ? "Active" : "Cancelled"}</Badge>
                        {t.isActive && (
                          <a href={`/api/pdf/bus-pass/${t.id}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 font-semibold hover:underline">Bus Pass PDF</a>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 5: ID Card & Printables */}
          {tab === "idcard" && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                <a href={`/api/pdf/student-profile/${data.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 font-semibold text-white hover:bg-blue-800">
                  <Download className="h-4 w-4" /> Download Admission Profile PDF
                </a>
                <a href={`/api/pdf/student-statement/${data.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-50">
                  <FileText className="h-4 w-4" /> Download Fee Statement PDF
                </a>
                <Link href="/id-cards" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-50">
                  <IdCard className="h-4 w-4" /> Manage ID Cards
                </Link>
              </div>
              {data.idCards.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {data.idCards.map((card) => (
                    <div key={card.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-800">{card.cardNo}</span>
                        {card.status && <Badge variant={card.status === "ACTIVE" ? "success" : "danger"}>{card.status}</Badge>}
                      </div>
                      <div className="flex items-center gap-2.5">
                        {card.qrToken && (
                          <a href={`/verify/id/${card.qrToken}`} target="_blank" rel="noopener noreferrer" className="text-slate-600 font-semibold hover:underline">
                            Verify QR
                          </a>
                        )}
                        <a href={`/api/pdf/id-cards/${card.id}?format=cr80`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline">
                          <CheckCircle2 className="h-3.5 w-3.5" /> CR80 PVC PDF
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {data.results && data.results.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden mt-3">
                  <div className="bg-slate-50 px-3.5 py-2 font-bold text-slate-800 border-b border-slate-200">
                    Published Exam Results &amp; Marksheets ({data.results.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.results.map((r) => (
                      <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{r.exam.name} ({r.exam.session.label})</p>
                          <p className="text-[11px] text-slate-600">
                            {Number(r.totalMarks)} / {Number(r.maxTotal)} ({Number(r.percentage).toFixed(2)}%) · {r.overallDivision || r.overallGrade}
                            {r.backlogCount > 0 ? <span className="text-red-700 font-semibold ml-1">· {r.backlogCount} backlog(s)</span> : null}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={r.resultStatus === "PASS" ? "success" : "danger"}>
                            {r.resultStatus.replace(/_/g, " ")}
                          </Badge>
                          <a
                            href={`/api/pdf/exams?type=marksheet&examId=${r.examId}&studentId=${data.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" /> Marksheet PDF
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {((data.libraryIssues && data.libraryIssues.length > 0) || (data.lmsSubmissions && data.lmsSubmissions.length > 0)) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  {data.libraryIssues && data.libraryIssues.length > 0 && (
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="bg-slate-50 px-3 py-2 font-bold text-slate-800 border-b border-slate-200">
                        Library Books &amp; Fines ({data.libraryIssues.length})
                      </div>
                      <div className="divide-y divide-slate-100">
                        {data.libraryIssues.slice(0, 5).map((bi) => (
                          <div key={bi.id} className="px-3 py-2 flex justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium">{bi.copy.book.title} ({bi.copy.accessionNo || bi.copy.barcode})</span>
                            <Badge variant={bi.returnedAt ? "muted" : "warning"}>{bi.returnedAt ? "Returned" : "Issued"}</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {data.lmsSubmissions && data.lmsSubmissions.length > 0 && (
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="bg-slate-50 px-3 py-2 font-bold text-slate-800 border-b border-slate-200">
                        LMS Assignments ({data.lmsSubmissions.length})
                      </div>
                      <div className="divide-y divide-slate-100">
                        {data.lmsSubmissions.slice(0, 5).map((sub) => (
                          <div key={sub.id} className="px-3 py-2 flex justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium">{sub.assignment.title}</span>
                            <span className="font-bold text-emerald-700 shrink-0">
                              {sub.marksObtained !== null ? `${Number(sub.marksObtained)}/${Number(sub.assignment.maxMarks)}` : "Submitted"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
