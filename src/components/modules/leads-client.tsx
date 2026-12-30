"use client";

import * as React from "react";
import {
  Plus,
  Search,
  Download,
  PhoneCall,
  ArrowRightCircle,
  CalendarClock,
  Eye,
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
import { formatDateTime } from "@/lib/utils";
import type { LeadSource, LeadStatus, UserRole } from "@prisma/client";

interface LeadRow {
  id: string;
  collegeId: string;
  courseId: string | null;
  fullName: string;
  fatherName?: string | null;
  motherName?: string | null;
  dob?: string | null;
  phone: string;
  email: string | null;
  city: string | null;
  state: string | null;
  source: LeadSource;
  status: LeadStatus;
  notes: string | null;
  nextFollowUpAt: string | null;
  tenthPercent?: string | number | null;
  englishMarks?: string | number | null;
  physicsMarks?: string | number | null;
  chemistryMarks?: string | number | null;
  biologyMarks?: string | number | null;
  twelfthPercent?: string | number | null;
  eligibilityStatus?: string | null;
  neetRank?: string | null;
  aadhaarMasked?: string | null;
  aadhaarAddress?: string | null;
  college: { id: string; name: string; code: string; slug: string };
  course: { id: string; name: string; code: string } | null;
  agent: { id: string; agentCode: string; agencyName: string } | null;
  application: { id: string; applicationNo: string; status: string } | null;
  followUps: Array<{ id: string; notes: string; outcome: string | null; createdAt: string }>;
}

interface Option {
  id: string;
  name: string;
  code: string;
  collegeId?: string;
}

const STATUS_BADGE: Record<LeadStatus, "info" | "warning" | "success" | "danger" | "default" | "muted"> = {
  NEW: "info",
  CONTACTED: "default",
  QUALIFIED: "success",
  FOLLOW_UP: "warning",
  CONVERTED: "success",
  LOST: "danger",
};

const LEAD_STATUSES: LeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "FOLLOW_UP",
  "CONVERTED",
  "LOST",
];

const LEAD_SOURCES: LeadSource[] = [
  "WEBSITE",
  "WALK_IN",
  "PHONE",
  "REFERRAL",
  "SOCIAL_MEDIA",
  "AGENT",
  "OTHER",
];

export function LeadsClient({
  role,
  isSuperAdmin,
  canWrite,
  canConvert,
  canExport,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canWrite: boolean;
  canConvert: boolean;
  canExport: boolean;
}) {
  const canPickCollege = isSuperAdmin || role === "AGENT";
  const [items, setItems] = React.useState<LeadRow[]>([]);
  const [colleges, setColleges] = React.useState<Option[]>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; name: string; code: string; college: { id: string } }>>([]);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [followUpLead, setFollowUpLead] = React.useState<LeadRow | null>(null);
  const [detailLead, setDetailLead] = React.useState<LeadRow | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    collegeId: "",
    courseId: "",
    fullName: "",
    phone: "",
    email: "",
    city: "",
    state: "",
    source: (role === "AGENT" ? "AGENT" : "WALK_IN") as LeadSource,
    notes: "",
    nextFollowUpAt: "",
  });
  const [fuForm, setFuForm] = React.useState({
    notes: "",
    outcome: "",
    scheduledAt: "",
    markStatus: "FOLLOW_UP" as LeadStatus,
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(sourceFilter ? { source: sourceFilter } : {}),
      });
      const res = await fetch(`/api/leads?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load leads");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading leads.");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, sourceFilter]);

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
      .then((j) => setCourses(j.data ?? []))
      .catch(() => undefined);
  }, [canPickCollege]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          collegeId: form.collegeId || undefined,
          courseId: form.courseId || null,
          nextFollowUpAt: form.nextFollowUpAt || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create lead");
        setSubmitting(false);
        return;
      }
      toast.success("Lead captured in CRM");
      setCreateOpen(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!followUpLead) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/leads/${followUpLead.id}/follow-ups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fuForm,
          scheduledAt: fuForm.scheduledAt || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save follow-up");
        setSubmitting(false);
        return;
      }
      toast.success("Follow-up logged");
      setFollowUpLead(null);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConvert(lead: LeadRow) {
    if (!lead.courseId) {
      toast.error("Assign a preferred course to this lead before converting.");
      return;
    }
    if (!confirm(`Convert "${lead.fullName}" into an online admission application?`)) return;
    const res = await fetch(`/api/leads/${lead.id}/convert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId: lead.courseId }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Conversion failed");
      return;
    }
    toast.success(`Application ${json.data.applicationNo} created!`);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Enquiry &amp; Lead CRM
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "AGENT"
              ? "Your own referred leads, follow-ups, and application conversions."
              : "Track enquiries, sources, follow-up reminders, and convert leads to applications."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href="/api/exports/leads">
              <Button variant="outline">
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          )}
          {canWrite && (
            <Button
              onClick={() => {
                setForm({
                  collegeId: colleges[0]?.id ?? "",
                  courseId: "",
                  fullName: "",
                  phone: "",
                  email: "",
                  city: "",
                  state: "",
                  source: role === "AGENT" ? "AGENT" : "WALK_IN",
                  notes: "",
                  nextFollowUpAt: "",
                });
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Lead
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
              placeholder="Search name, phone, email, city..."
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
            className="sm:w-40"
          >
            <option value="">All Status</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </Select>
          <Select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-40"
          >
            <option value="">All Sources</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No leads found"
            description="Capture a new admission enquiry or adjust your filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Lead</th>
                  <th className="px-5 py-3 font-medium">College / Course</th>
                  <th className="px-5 py-3 font-medium">Source / Agent</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Follow-up</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{l.fullName}</p>
                      <p className="text-xs text-slate-500">{l.phone}</p>
                      {l.email && <p className="text-[11px] text-slate-400">{l.email}</p>}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="info">{l.college.code}</Badge>
                      <p className="mt-1 text-xs text-slate-600">
                        {l.course?.code ?? "No course selected"}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <p className="font-medium text-slate-700">{l.source}</p>
                      {l.eligibilityStatus && (
                        <div className="mt-1">
                          <Badge variant={l.eligibilityStatus === "Eligible" ? "success" : "danger"}>
                            {l.eligibilityStatus}
                            {l.twelfthPercent !== null && l.twelfthPercent !== undefined
                              ? ` (${Number(l.twelfthPercent).toFixed(1)}%)`
                              : ""}
                          </Badge>
                        </div>
                      )}
                      {l.agent && (
                        <p className="text-amber-700 mt-0.5">{l.agent.agentCode}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={STATUS_BADGE[l.status]}>
                        {l.status.replace("_", " ")}
                      </Badge>
                      {l.application && (
                        <p className="mt-1 text-[10px] font-mono text-emerald-700">
                          {l.application.applicationNo}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {l.nextFollowUpAt ? (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {formatDateTime(l.nextFollowUpAt)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDetailLead(l)}
                          title="View full registration details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {canWrite && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setFollowUpLead(l);
                              setFuForm({
                                notes: "",
                                outcome: "",
                                scheduledAt: "",
                                markStatus: l.status === "CONVERTED" ? "CONVERTED" : "FOLLOW_UP",
                              });
                            }}
                          >
                            <PhoneCall className="h-3.5 w-3.5" /> Log
                          </Button>
                        )}
                        {canConvert && !l.application && (
                          <Button size="sm" onClick={() => handleConvert(l)}>
                            <ArrowRightCircle className="h-3.5 w-3.5" /> Convert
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

      {/* Registration Details Modal */}
      <Modal
        open={Boolean(detailLead)}
        onClose={() => setDetailLead(null)}
        title={`Registration Details — ${detailLead?.fullName ?? ""}`}
        description={detailLead ? `${detailLead.college.name} · ${detailLead.course?.name ?? "No course"}` : ""}
        size="lg"
      >
        {detailLead && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <p className="font-bold text-slate-600 uppercase text-[10px]">Student &amp; Parents</p>
                <p><span className="text-slate-500">Name:</span> <strong>{detailLead.fullName}</strong></p>
                <p><span className="text-slate-500">Father:</span> {detailLead.fatherName || "—"}</p>
                <p><span className="text-slate-500">Mother:</span> {detailLead.motherName || "—"}</p>
                <p><span className="text-slate-500">DOB:</span> {detailLead.dob ? String(detailLead.dob).slice(0, 10) : "—"}</p>
                <p><span className="text-slate-500">Mobile:</span> {detailLead.phone}</p>
                <p><span className="text-slate-500">Email:</span> {detailLead.email || "—"}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <p className="font-bold text-slate-600 uppercase text-[10px]">Academic &amp; Eligibility</p>
                <p><span className="text-slate-500">10th %:</span> {detailLead.tenthPercent ?? "—"}</p>
                <p>
                  <span className="text-slate-500">12th Marks (E/P/C/B):</span>{" "}
                  {[detailLead.englishMarks, detailLead.physicsMarks, detailLead.chemistryMarks, detailLead.biologyMarks]
                    .map((v) => (v !== null && v !== undefined ? Number(v) : "—"))
                    .join(" / ")}
                </p>
                <p>
                  <span className="text-slate-500">12th %:</span>{" "}
                  <strong>{detailLead.twelfthPercent !== null && detailLead.twelfthPercent !== undefined ? `${Number(detailLead.twelfthPercent).toFixed(2)}%` : "—"}</strong>
                </p>
                {detailLead.eligibilityStatus && (
                  <p>
                    <Badge variant={detailLead.eligibilityStatus === "Eligible" ? "success" : "danger"}>
                      {detailLead.eligibilityStatus === "Eligible"
                        ? "Eligible (50% & Above)"
                        : "Not Eligible (Below 50%)"}
                    </Badge>
                  </p>
                )}
                <p><span className="text-slate-500">NEET Rank:</span> {detailLead.neetRank || "—"}</p>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="font-bold text-slate-600 uppercase text-[10px]">Aadhaar &amp; Address (Authorized ERP View Only)</p>
              <p><span className="text-slate-500">Aadhaar:</span> <strong className="font-mono">{detailLead.aadhaarMasked || "—"}</strong></p>
              <p><span className="text-slate-500">Address:</span> {detailLead.aadhaarAddress || "—"}</p>
            </div>
            {detailLead.notes && (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="font-bold text-slate-600 uppercase text-[10px] mb-1">Notes</p>
                <pre className="whitespace-pre-wrap font-sans text-slate-700">{detailLead.notes}</pre>
              </div>
            )}
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setDetailLead(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Lead Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={role === "AGENT" ? "Submit New Student / Lead" : "Capture New Lead"}
        size="xl"
      >
        {role === "AGENT" ? (
          <UnifiedStudentRegistrationForm
            mode="AGENT_SUBMIT"
            agentBannerLabel="Authenticated Partner Agent"
            onSuccess={async () => {
              setCreateOpen(false);
              await load();
            }}
            onCancel={() => setCreateOpen(false)}
          />
        ) : (
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {canPickCollege && (
              <div>
                <Label>College *</Label>
                <Select
                  value={form.collegeId}
                  onChange={(e) => setForm({ ...form, collegeId: e.target.value, courseId: "" })}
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
              <Label>Preferred Course</Label>
              <Select
                value={form.courseId}
                onChange={(e) => setForm({ ...form, courseId: e.target.value })}
              >
                <option value="">Select course...</option>
                {courses
                  .filter((c) => !canPickCollege || !form.collegeId || c.college?.id === form.collegeId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <Label>Full Name *</Label>
              <Input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Phone *</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98XXXXXXXX"
                required
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <Label>Lead Source</Label>
              <Select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value as LeadSource })}
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace("_", " ")}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>City</Label>
              <Input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
            <div>
              <Label>Next Follow-up Reminder</Label>
              <Input
                type="datetime-local"
                value={form.nextFollowUpAt}
                onChange={(e) => setForm({ ...form, nextFollowUpAt: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Notes</Label>
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Lead"}
            </Button>
          </div>
        </form>
        )}
      </Modal>

      {/* Log Follow-up Modal */}
      <Modal
        open={Boolean(followUpLead)}
        onClose={() => setFollowUpLead(null)}
        title={`Log Follow-up — ${followUpLead?.fullName ?? ""}`}
      >
        <form onSubmit={handleAddFollowUp} className="space-y-4">
          <div>
            <Label>Discussion Notes *</Label>
            <Textarea
              rows={3}
              value={fuForm.notes}
              onChange={(e) => setFuForm({ ...fuForm, notes: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Outcome</Label>
              <Input
                placeholder="e.g. Requested campus tour"
                value={fuForm.outcome}
                onChange={(e) => setFuForm({ ...fuForm, outcome: e.target.value })}
              />
            </div>
            <div>
              <Label>Update Status</Label>
              <Select
                value={fuForm.markStatus}
                onChange={(e) =>
                  setFuForm({ ...fuForm, markStatus: e.target.value as LeadStatus })
                }
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace("_", " ")}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label>Schedule Next Reminder</Label>
            <Input
              type="datetime-local"
              value={fuForm.scheduledAt}
              onChange={(e) => setFuForm({ ...fuForm, scheduledAt: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFollowUpLead(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Follow-up"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
