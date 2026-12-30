"use client";

import * as React from "react";
import { Eye, FileDown, MessageCircle, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/inputs";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import { StudentPaymentTimelinePanel } from "@/components/shared/StudentPaymentTimelinePanel";

interface PortalStudent {
  id: string;
  enrollmentNo: string;
  fullName: string;
  phone: string;
  photoUrl: string | null;
  currentYear: number;
  currentSemester: string | null;
  status: string;
  admittedAt: string;
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string };
  session: { id: string; label: string };
  docsStatus: string;
  docsCount: number;
  docsApproved: number;
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  lastPaymentDate: string | null;
}

interface StudentAccountDetail {
  readOnly: true;
  student: {
    id: string;
    enrollmentNo: string;
    fullName: string;
    guardianName: string | null;
    phone: string;
    currentYear: number;
    status: string;
    college: { name: string; code: string };
    course: { name: string; code: string };
    session: { label: string };
    documents: Array<{ id: string; docType: string; originalName: string; verificationStatus: string }>;
  };
  summary: { totalBilled: number; totalPaid: number; totalPending: number };
  yearWiseBreakdown: Array<{
    yearNumber: number;
    totalBilled: number;
    totalPaid: number;
    pending: number;
    heads: Array<{
      id: string;
      title: string;
      grossAmount: number;
      discountAmount: number;
      netAmount: number;
      paidAmount: number;
      pendingAmount: number;
      isArrear: boolean;
    }>;
  }>;
  receipts: Array<{
    paymentId: string;
    receiptNo: string;
    paidAt: string;
    amount: number;
    method: string;
    referenceNo: string | null;
  }>;
  statementPdfUrl: string;
  whatsappReminderMessage: string;
}

interface SubmittedLeadRow {
  id: string;
  referenceNo: string;
  fullName: string;
  phone: string;
  department: string;
  courseName: string;
  courseCode: string;
  admissionYear: number;
  approvalStatus: string;
  rejectionReason: string | null;
  createdAt: string;
}

export function AgentPortalStudentsClient() {
  const [rows, setRows] = React.useState<PortalStudent[]>([]);
  const [submittedLeads, setSubmittedLeads] = React.useState<SubmittedLeadRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [feeStatus, setFeeStatus] = React.useState("ALL");
  const [collegeId, setCollegeId] = React.useState("ALL");
  const [sessionId, setSessionId] = React.useState("ALL");

  const [colleges, setColleges] = React.useState<Array<{ id: string; name: string; code: string }>>([]);
  const [sessions, setSessions] = React.useState<Array<{ id: string; label: string }>>([]);

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<StudentAccountDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  React.useEffect(() => {
    fetch("/api/agent-portal/catalog", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j) {
          setColleges(j.colleges ?? []);
          setSessions(j.sessions ?? []);
        }
      })
      .catch(() => undefined);
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (search.trim()) q.set("search", search.trim());
      if (feeStatus !== "ALL") q.set("feeStatus", feeStatus);
      if (collegeId !== "ALL") q.set("collegeId", collegeId);
      if (sessionId !== "ALL") q.set("sessionId", sessionId);
      const res = await fetch(`/api/agent-portal/students?${q.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load your students");
      setRows(json.data ?? []);
      setSubmittedLeads(json.submittedLeads ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [search, feeStatus, collegeId, sessionId]);

  React.useEffect(() => {
    load();
  }, [load]);

  function openAccount(studentId: string) {
    setSelectedId(studentId);
    setDetail(null);
    setDetailLoading(true);
    fetch(`/api/agent-portal/students/${studentId}/account`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) {
          toast.error(j.error || "Cannot view account");
          setSelectedId(null);
          return;
        }
        setDetail(j);
      })
      .catch(() => {
        toast.error("Network error");
        setSelectedId(null);
      })
      .finally(() => setDetailLoading(false));
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          My Students &amp; Fee Accounts
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Strictly read-only fee statements for students referred by your partner agency.
        </p>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {submittedLeads.length > 0 && (
        <Card className="p-4 space-y-3 border-amber-200 bg-amber-50/30">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Submitted to AMKA EduLink HQ ({submittedLeads.length})
            </h2>
            <span className="text-[11px] text-slate-500">
              Live status of your students awaiting AMKA College Assignment
            </span>
          </div>
          <div className="divide-y divide-amber-100 rounded-lg border border-amber-200/70 bg-white">
            {submittedLeads.map((l) => (
              <div key={l.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">
                    {l.fullName} <span className="font-mono text-[11px] text-slate-500">({l.referenceNo})</span>
                  </p>
                  <p className="text-slate-600">
                    {l.department} · {l.courseName} (Year {l.admissionYear}) · {l.phone}
                  </p>
                  {l.approvalStatus === "REJECTED" && l.rejectionReason && (
                    <p className="text-red-700 mt-0.5">AMKA Remarks: {l.rejectionReason}</p>
                  )}
                </div>
                <Badge variant={l.approvalStatus === "REJECTED" ? "danger" : "warning"}>
                  {l.approvalStatus === "REJECTED"
                    ? "Returned / Rejected"
                    : "Submitted to AMKA EduLink (Pending College Assignment)"}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, enrollment no, phone..."
              className="h-8.5 pl-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="h-8.5 w-36 text-xs">
              <option value="ALL">All Sessions</option>
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
            <Select value={collegeId} onChange={(e) => setCollegeId(e.target.value)} className="h-8.5 w-40 text-xs">
              <option value="ALL">All Colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
            </Select>
            <Select value={feeStatus} onChange={(e) => setFeeStatus(e.target.value)} className="h-8.5 w-36 text-xs">
              <option value="ALL">All Fees</option>
              <option value="PAID">Fully Paid</option>
              <option value="PENDING">Pending Dues</option>
            </Select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No referred students yet"
            description="Submit a new student or share your personal referral link to get started."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">College / Course / Year</th>
                  <th className="px-4 py-3 font-medium">Admission / Docs</th>
                  <th className="px-4 py-3 font-medium text-right">Total Fee</th>
                  <th className="px-4 py-3 font-medium text-right">Paid</th>
                  <th className="px-4 py-3 font-medium text-right">Pending</th>
                  <th className="px-4 py-3 font-medium text-right">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{st.fullName}</p>
                      <p className="font-mono text-[10px] text-slate-500">{st.enrollmentNo} · {st.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800 font-medium">{st.course.name}</p>
                      <p className="text-[10px] text-slate-500">{st.college.code} · {st.session.label} · Year {st.currentYear}</p>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <Badge variant="success">{st.status}</Badge>
                      <Badge variant={st.docsStatus === "VERIFIED" ? "success" : "warning"}>
                        Docs: {st.docsStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-800 font-medium">
                      {formatINR(st.totalBilled)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-bold">
                      {formatINR(st.totalPaid)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className={st.pendingBalance > 0.01 ? "font-bold text-amber-700" : "font-semibold text-emerald-700"}>
                        {formatINR(st.pendingBalance)}
                      </span>
                      {st.lastPaymentDate && (
                        <p className="text-[10px] text-slate-400">Last: {formatDate(st.lastPaymentDate)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => openAccount(st.id)}>
                        <Eye className="h-3.5 w-3.5" /> View Account
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Read-Only Student Fee Account Drawer */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setSelectedId(null)} />
          <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                  Read-Only Fee Statement
                </p>
                <h2 className="text-lg font-bold text-slate-900">
                  {detail ? detail.student.fullName : "Loading..."}
                </h2>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="rounded-lg p-2 hover:bg-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {detailLoading || !detail ? (
                <p className="text-sm text-slate-500">Loading fee statement...</p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">Total Billed</p>
                      <p className="text-base font-bold text-slate-900 mt-0.5">{formatINR(detail.summary.totalBilled)}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <p className="text-[10px] font-semibold uppercase text-emerald-700">Total Paid</p>
                      <p className="text-base font-bold text-emerald-800 mt-0.5">{formatINR(detail.summary.totalPaid)}</p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-[10px] font-semibold uppercase text-amber-700">Pending Dues</p>
                      <p className="text-base font-bold text-amber-800 mt-0.5">{formatINR(detail.summary.totalPending)}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <a
                      href={detail.statementPdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <FileDown className="h-3.5 w-3.5" /> Download Fee Statement PDF
                    </a>
                    <a
                      href={`https://wa.me/${detail.student.phone.replace(/\D/g, "")}?text=${encodeURIComponent(detail.whatsappReminderMessage)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Send Fee Reminder on WhatsApp
                    </a>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">Year-Wise Fee Breakdown</h3>
                    {detail.yearWiseBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-500">No fee heads assigned yet.</p>
                    ) : (
                      detail.yearWiseBreakdown.map((yr) => (
                        <div key={yr.yearNumber} className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="flex items-center justify-between bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800">
                            <span>Year {yr.yearNumber}</span>
                            <span>Paid {formatINR(yr.totalPaid)} / {formatINR(yr.totalBilled)} (Due: {formatINR(yr.pending)})</span>
                          </div>
                          <div className="divide-y divide-slate-100 text-xs">
                            {yr.heads.map((h) => (
                              <div key={h.id} className="flex items-center justify-between px-4 py-2">
                                <div>
                                  <p className="font-medium text-slate-800">{h.title}</p>
                                  {h.discountAmount > 0 && (
                                    <p className="text-[10px] text-emerald-700">Discount: {formatINR(h.discountAmount)}</p>
                                  )}
                                </div>
                                <div className="text-right tabular-nums">
                                  <p className="font-semibold text-emerald-700">{formatINR(h.paidAmount)} / {formatINR(h.netAmount)}</p>
                                  <p className="text-[10px] text-amber-700">Due: {formatINR(h.pendingAmount)}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-slate-900">Date-Wise Payment Timeline</h3>
                    <StudentPaymentTimelinePanel studentId={selectedId} showInternalStrip />
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-slate-900">Paid Receipts ({detail.receipts.length})</h3>
                    {detail.receipts.length === 0 ? (
                      <p className="text-xs text-slate-500">No payments received yet.</p>
                    ) : (
                      <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                        {detail.receipts.map((r) => (
                          <div key={r.paymentId} className="flex items-center justify-between px-4 py-2.5">
                            <div>
                              <p className="font-mono font-bold text-slate-900">{r.receiptNo}</p>
                              <p className="text-[10px] text-slate-500">{formatDate(r.paidAt)} · {r.method}{r.referenceNo ? ` · ${r.referenceNo}` : ""}</p>
                            </div>
                            <p className="font-bold text-emerald-700 tabular-nums">{formatINR(r.amount)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
