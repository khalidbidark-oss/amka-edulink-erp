"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatINR } from "@/lib/utils";
import {
  fetchMasterOptions,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";

interface FixedRateRow {
  id: string;
  agentId: string | null;
  agentLabel: string;
  collegeId: string | null;
  collegeLabel: string;
  academicSessionId: string | null;
  sessionLabel: string;
  department: string;
  masterCourseId: string;
  courseName: string;
  courseCode: string;
  durationYears: number;
  year1FixedRateInr: number;
  subsequentYearRateInr: number | null;
  totalPackageRateInr: number | null;
  remarks: string | null;
  isActive: boolean;
}

interface CollegeRateRow {
  id: string;
  collegeId: string;
  collegeLabel: string;
  masterCourseId: string;
  department: string;
  courseName: string;
  courseCode: string;
  academicSessionId: string | null;
  sessionLabel: string;
  agreedCollegeRateInr: number;
  subsequentYearCollegeRateInr: number | null;
  remarks: string | null;
  isActive: boolean;
}

interface AgentOpt {
  id: string;
  agentCode: string;
  agencyName: string;
  agentName: string;
  status: string;
}

interface MouFeeItem {
  key: string;
  label: string;
  status: "INCLUDED" | "EXCLUDED";
  included?: boolean;
  isCustom?: boolean;
  note?: string;
}

interface MouPaymentStage {
  key: string;
  stage: string;
  dueDate: string;
  amountNote: string;
}

interface MouRow {
  id: string;
  mouNumber: string;
  agentId: string;
  agencyName: string;
  agentCode: string;
  agentName?: string;
  agentAddress?: string | null;
  agentCity?: string | null;
  agentState?: string | null;
  agentPhone?: string | null;
  agentEmail?: string | null;
  agentPanNumber?: string | null;
  academicSessionId: string | null;
  sessionLabel: string;
  effectiveFrom: string | null;
  validUntil: string | null;
  finalSettlementDeadline?: string | null;
  authorizedRepName?: string | null;
  authorizedRepDesignation?: string | null;
  feeInclusions: MouFeeItem[];
  paymentSchedule?: MouPaymentStage[];
  termsAndConditions: string;
  status: string;
  signedCopyUrl: string | null;
}

const DEFAULT_SCHEDULE: MouPaymentStage[] = [
  { key: "initial", stage: "Initial Payment", dueDate: "At Admission Submission", amountNote: "Booking / Initial Installment" },
  { key: "second", stage: "Second Payment", dueDate: "Within 30 Days of Approval", amountNote: "Second Installment" },
  { key: "third", stage: "Third Payment", dueDate: "Before University Registration", amountNote: "Third Installment" },
  { key: "final", stage: "Final Settlement — Remaining 100% balance", dueDate: "Before Final Exam / Deadline", amountNote: "Remaining 100% Balance" },
];

const DEFAULT_MATRIX: MouFeeItem[] = [
  { key: "registration_fees", label: "Registration Fees", status: "INCLUDED", note: "" },
  { key: "college_tuition_fees", label: "College / Tuition Fees", status: "INCLUDED", note: "" },
  { key: "university_eligibility_fees", label: "University Eligibility Fees", status: "EXCLUDED", note: "Payable as per university norms" },
  { key: "examination_fees", label: "Examination Fees", status: "EXCLUDED", note: "Payable before exam form" },
  { key: "id_card_fees", label: "ID Card Fees", status: "INCLUDED", note: "" },
  { key: "dress_uniform_fees", label: "Dress / Uniform Fees", status: "EXCLUDED", note: "" },
  { key: "lab_clinical_fees", label: "Lab / Clinical Posting Fees", status: "EXCLUDED", note: "" },
  { key: "library_books_fees", label: "Library & Books Fees", status: "EXCLUDED", note: "" },
  { key: "hostel_mess_fees", label: "Hostel & Mess Fees", status: "EXCLUDED", note: "Separate if opted" },
  { key: "transport_bus_fees", label: "Transport / Bus Fees", status: "EXCLUDED", note: "Separate if opted" },
];

export function AgentFixedRatesClient({
  isSuperAdmin,
  canManage,
}: {
  isSuperAdmin: boolean;
  canManage: boolean;
}) {
  const [tab, setTab] = React.useState<"RATES" | "MOU">("RATES");
  const [loading, setLoading] = React.useState(true);
  const [masterOptions, setMasterOptions] = React.useState<MasterOptionsPayload | null>(null);
  const [rates, setRates] = React.useState<FixedRateRow[]>([]);
  const [agents, setAgents] = React.useState<AgentOpt[]>([]);
  const [mous, setMous] = React.useState<MouRow[]>([]);

  const [filterAgentId, setFilterAgentId] = React.useState("");
  const [filterSessionId, setFilterSessionId] = React.useState("");

  // Add Fixed Rate Modal
  const [rateModalOpen, setRateModalOpen] = React.useState(false);
  const [rateAgentId, setRateAgentId] = React.useState("");
  const [rateSessionId, setRateSessionId] = React.useState("");
  const [rateDept, setRateDept] = React.useState("ALL");
  const [rateCourseId, setRateCourseId] = React.useState("");
  const [rateY1, setRateY1] = React.useState("");
  const [rateSub, setRateSub] = React.useState("");
  const [rateTotal, setRateTotal] = React.useState("");
  const [rateRemarks, setRateRemarks] = React.useState("");
  const [savingRate, setSavingRate] = React.useState(false);

  // MoU Builder State
  const [mouId, setMouId] = React.useState<string | null>(null);
  const [mouAgentId, setMouAgentId] = React.useState("");
  const [mouSessionId, setMouSessionId] = React.useState("");
  const [mouFrom, setMouFrom] = React.useState("");
  const [mouUntil, setMouUntil] = React.useState("");
  const [mouStatus, setMouStatus] = React.useState("ACTIVE_ISSUED");
  const [mouTerms, setMouTerms] = React.useState("");
  const [mouSignedUrl, setMouSignedUrl] = React.useState("");
  const [mouFinalDeadline, setMouFinalDeadline] = React.useState("");
  const [mouRepName, setMouRepName] = React.useState("");
  const [mouRepDesig, setMouRepDesig] = React.useState("Director");
  const [mouMatrix, setMouMatrix] = React.useState<MouFeeItem[]>(DEFAULT_MATRIX);
  const [mouSchedule, setMouSchedule] = React.useState<MouPaymentStage[]>(DEFAULT_SCHEDULE);
  const [customFeeLabel, setCustomFeeLabel] = React.useState("");
  const [customFeeHint, setCustomFeeHint] = React.useState<string | null>(null);
  const customFeeInputRef = React.useRef<HTMLInputElement | null>(null);
  const [savingMou, setSavingMou] = React.useState(false);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterAgentId) qs.set("agentId", filterAgentId);
      if (filterSessionId) qs.set("sessionId", filterSessionId);
      const [mo, rRes, mRes] = await Promise.all([
        fetchMasterOptions(false),
        fetch(`/api/agents/fixed-rates?${qs.toString()}`, { cache: "no-store" }),
        fetch(`/api/agents/mou?${qs.toString()}`, { cache: "no-store" }),
      ]);
      if (mo) setMasterOptions(mo);
      if (rRes.ok) {
        const rJson = await rRes.json();
        setRates(rJson.rates ?? []);
        setAgents(rJson.agents ?? []);
      }
      if (mRes.ok) {
        const mJson = await mRes.json();
        setMous(mJson.mous ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filterAgentId, filterSessionId]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredMasterCourses = React.useMemo(() => {
    const all = masterOptions?.master_courses ?? [];
    if (!rateDept || rateDept === "ALL") return all;
    return all.filter((c) => c.department === rateDept);
  }, [masterOptions, rateDept]);

  async function handleSaveRate(e: React.FormEvent) {
    e.preventDefault();
    if (!rateCourseId || !rateY1) return;
    setSavingRate(true);
    try {
      const res = await fetch("/api/agents/fixed-rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: rateAgentId || null,
          collegeId: null,
          academicSessionId: rateSessionId || null,
          department: rateDept !== "ALL" ? rateDept : null,
          masterCourseId: rateCourseId,
          year1FixedRateInr: Number(rateY1),
          subsequentYearRateInr: rateSub ? Number(rateSub) : null,
          totalPackageRateInr: rateTotal ? Number(rateTotal) : null,
          remarks: rateRemarks || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save fixed rate.");
        return;
      }
      toast.success("Course-wise fixed rate saved.");
      setRateModalOpen(false);
      setRateCourseId("");
      setRateY1("");
      setRateSub("");
      setRateTotal("");
      setRateRemarks("");
      await loadAll();
    } finally {
      setSavingRate(false);
    }
  }

  async function handleToggleRate(row: FixedRateRow) {
    const res = await fetch(`/api/agents/fixed-rates/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !row.isActive }),
    });
    if (res.ok) {
      toast.success(`Fixed rate ${row.isActive ? "paused" : "activated"}.`);
      await loadAll();
    }
  }

  async function handleDeleteRate(id: string) {
    const res = await fetch(`/api/agents/fixed-rates/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Fixed rate deleted.");
      await loadAll();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Delete failed.");
    }
  }

  function loadMouIntoEditor(m: MouRow) {
    setMouId(m.id);
    setMouAgentId(m.agentId);
    setMouSessionId(m.academicSessionId || "");
    setMouFrom(m.effectiveFrom || "");
    setMouUntil(m.validUntil || "");
    setMouStatus(m.status);
    setMouTerms(m.termsAndConditions);
    setMouSignedUrl(m.signedCopyUrl || "");
    setMouFinalDeadline(m.finalSettlementDeadline || "");
    setMouRepName(m.authorizedRepName || "");
    setMouRepDesig(m.authorizedRepDesignation || "Director");
    setMouMatrix(m.feeInclusions.length > 0 ? m.feeInclusions : DEFAULT_MATRIX);
    setMouSchedule(m.paymentSchedule && m.paymentSchedule.length > 0 ? m.paymentSchedule : DEFAULT_SCHEDULE);
    setTab("MOU");
  }

  function handleAddFeeItem() {
    const label = customFeeLabel.trim();
    if (!label) {
      setCustomFeeHint("Enter a fee item name first, e.g. Clinical Kit or Migration Fee");
      customFeeInputRef.current?.focus();
      return;
    }
    const exists = mouMatrix.some(
      (item) => item.label.trim().toLowerCase() === label.toLowerCase()
    );
    if (exists) {
      toast.error(`"${label}" is already in the fee inclusions list.`);
      customFeeInputRef.current?.focus();
      return;
    }
    setMouMatrix((prev) => [
      ...prev,
      {
        key: `custom_${Date.now()}`,
        label,
        status: "INCLUDED",
        included: true,
        isCustom: true,
        note: "",
      },
    ]);
    setCustomFeeLabel("");
    setCustomFeeHint(null);
  }

  async function handleSaveMou(e: React.FormEvent) {
    e.preventDefault();
    if (!mouAgentId) {
      toast.error("Please select a Partner Agent for the MoU.");
      return;
    }
    setSavingMou(true);
    try {
      const payload = {
        agentId: mouAgentId,
        academicSessionId: mouSessionId || null,
        effectiveFrom: mouFrom || null,
        validUntil: mouUntil || null,
        finalSettlementDeadline: mouFinalDeadline || null,
        authorizedRepName: mouRepName || null,
        authorizedRepDesignation: mouRepDesig || "Director",
        feeInclusions: mouMatrix,
        paymentSchedule: mouSchedule,
        termsAndConditions: mouTerms || undefined,
        status: mouStatus,
        signedCopyUrl: mouSignedUrl || null,
      };
      const url = mouId ? `/api/agents/mou/${mouId}` : "/api/agents/mou";
      const method = mouId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save MoU.");
        return;
      }
      toast.success(mouId ? "MoU updated." : "Official MoU created.");
      if (json.mou?.id) setMouId(json.mou.id);
      await loadAll();
    } finally {
      setSavingMou(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Agent Fixed Rates & Official MoU
          </h1>
          <p className="text-sm text-slate-500">
            Configure course-wise fixed net rates payable to AMKA EduLink HQ and generate official MoUs with fee inclusions matrix.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {canManage && (
            <Button size="sm" onClick={() => setRateModalOpen(true)}>
              <Plus className="h-4 w-4 mr-1.5" /> Add Fixed Rate
            </Button>
          )}
        </div>
      </div>

      {/* Filters & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("RATES")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              tab === "RATES"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Agent Fixed Rates (AMKA EduLink) ({rates.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("MOU")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              tab === "MOU"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Official MoU & Fee Inclusions ({mous.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={filterAgentId}
            onChange={(e) => setFilterAgentId(e.target.value)}
            className="h-9 text-xs min-w-[200px]"
          >
            <option value="">All Agents (+ Global Defaults)</option>
            <option value="GLOBAL">Global Default Rates Only</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.agencyName} ({a.agentCode})
              </option>
            ))}
          </Select>
          <Select
            value={filterSessionId}
            onChange={(e) => setFilterSessionId(e.target.value)}
            className="h-9 text-xs min-w-[160px]"
          >
            <option value="">All Sessions</option>
            {(masterOptions?.academic_sessions ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900">
        <strong>Admission-Time Rate Lock Policy:</strong> Rates lock permanently at the time of student admission approval. Updating rates here only applies to future admissions.
      </div>

      {tab === "RATES" ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Agent / Scope</th>
                  <th className="px-4 py-3 text-left">Payable To</th>
                  <th className="px-4 py-3 text-left">Session</th>
                  <th className="px-4 py-3 text-left">Department</th>
                  <th className="px-4 py-3 text-left">Master Course</th>
                  <th className="px-4 py-3 text-right">1st Year Rate</th>
                  <th className="px-4 py-3 text-right">2nd–4th Yr/Yr</th>
                  <th className="px-4 py-3 text-right">Total Package</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rates.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                      No course-wise fixed rates configured yet. Click &quot;Add Agent Agreement Rate&quot; to set agreed rates.
                    </td>
                  </tr>
                ) : (
                  rates.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{r.agentLabel}</td>
                      <td className="px-4 py-3 text-xs">
                        <span className="inline-flex rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-semibold text-blue-800">
                          AMKA EduLink
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{r.sessionLabel}</td>
                      <td className="px-4 py-3 text-slate-600">{r.department}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{r.courseName}</p>
                        <p className="text-xs text-slate-500">{r.courseCode} · {r.durationYears} Yrs</p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        {formatINR(r.year1FixedRateInr)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {r.subsequentYearRateInr !== null ? formatINR(r.subsequentYearRateInr) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {r.totalPackageRateInr !== null ? formatINR(r.totalPackageRateInr) : "—"}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            r.isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {r.isActive ? "Active" : "Paused"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggleRate(r)}
                          >
                            {r.isActive ? "Pause" : "Activate"}
                          </Button>
                        )}
                        {isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => void handleDeleteRate(r.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Existing MoUs List */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                Issued MoUs
              </h2>
              {canManage && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setMouId(null);
                    setMouAgentId("");
                    setMouMatrix(DEFAULT_MATRIX.map((x) => ({ ...x })));
                    setMouSchedule(DEFAULT_SCHEDULE.map((x) => ({ ...x })));
                    setMouFinalDeadline("");
                    setMouTerms("");
                  }}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> New MoU
                </Button>
              )}
            </div>
            <div className="space-y-2">
              {mous.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3.5 bg-white transition ${
                    mouId === m.id ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-blue-700">{m.mouNumber}</p>
                      <p className="font-semibold text-slate-900 text-sm">
                        {m.agencyName} ({m.agentCode})
                      </p>
                      <p className="text-xs text-slate-500">{m.sessionLabel}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {m.status}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => loadMouIntoEditor(m)}>
                      Edit Matrix
                    </Button>
                    <a
                      href={`/api/pdf/agent-mou/${m.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <Download className="h-3.5 w-3.5" /> Official MoU PDF
                    </a>
                  </div>
                </div>
              ))}
              {mous.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  No MoU agreements created yet. Use the MoU Builder to issue one.
                </div>
              )}
            </div>
          </div>

          {/* MoU Builder & Fee Inclusions Matrix */}
          <form
            onSubmit={handleSaveMou}
            className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-blue-700" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {mouId ? "Update MoU & Fee Inclusions Matrix" : "Create Official MoU"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Define which fees are Included vs Excluded in the Agent Fixed Rate.
                  </p>
                </div>
              </div>
              {mouId && (
                <a
                  href={`/api/pdf/agent-mou/${mouId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" /> Download Official MoU PDF
                </a>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>Partner Agent *</Label>
                <Select
                  required
                  value={mouAgentId}
                  onChange={(e) => setMouAgentId(e.target.value)}
                >
                  <option value="">Select Agent...</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.agencyName} ({a.agentCode})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Academic Session</Label>
                <Select
                  value={mouSessionId}
                  onChange={(e) => setMouSessionId(e.target.value)}
                >
                  <option value="">All Academic Sessions</option>
                  {(masterOptions?.academic_sessions ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>MoU Status</Label>
                <Select value={mouStatus} onChange={(e) => setMouStatus(e.target.value)}>
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE_ISSUED">Active Issued</option>
                  <option value="SIGNED">Signed</option>
                </Select>
              </div>
              <div>
                <Label>Effective From</Label>
                <Input type="date" value={mouFrom} onChange={(e) => setMouFrom(e.target.value)} />
              </div>
              <div>
                <Label>Valid Until</Label>
                <Input type="date" value={mouUntil} onChange={(e) => setMouUntil(e.target.value)} />
              </div>
              <div>
                <Label>Signed Copy PDF URL (Optional)</Label>
                <Input
                  placeholder="https://..."
                  value={mouSignedUrl}
                  onChange={(e) => setMouSignedUrl(e.target.value)}
                />
              </div>
              <div>
                <Label>AMKA Authorized Rep</Label>
                <Input
                  placeholder="Director Name"
                  value={mouRepName}
                  onChange={(e) => setMouRepName(e.target.value)}
                />
              </div>
              <div>
                <Label>Rep Designation</Label>
                <Input
                  placeholder="Director"
                  value={mouRepDesig}
                  onChange={(e) => setMouRepDesig(e.target.value)}
                />
              </div>
              <div>
                <Label>Final Settlement Deadline</Label>
                <Input
                  type="date"
                  value={mouFinalDeadline}
                  onChange={(e) => setMouFinalDeadline(e.target.value)}
                />
              </div>
            </div>

            {/* Live Auto-Synced Party Preview */}
            {mouId && (() => {
              const currentMou = mous.find((m) => m.id === mouId);
              if (!currentMou) return null;
              return (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900">
                      Second Party: {currentMou.agencyName} ({currentMou.agentCode})
                    </span>
                    <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                      Auto-Synced Live from Agent Profile ✓
                    </span>
                  </div>
                  <p className="text-emerald-900/80">
                    Owner: {currentMou.agentName || "—"} · Mobile: {currentMou.agentPhone || "—"} · Email: {currentMou.agentEmail || "—"} · Address: {[currentMou.agentAddress, currentMou.agentCity, currentMou.agentState].filter(Boolean).join(", ") || "—"} · PAN/GSTIN: {currentMou.agentPanNumber || "—"}
                  </p>
                </div>
              );
            })()}

            {/* Annexure B: Admission Fee Inclusions & Exclusions (Tick Boxes) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Label className="text-sm font-bold text-slate-900">
                    Annexure B — Admission Fee Inclusions &amp; Exclusions
                  </Label>
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    {mouMatrix.filter((i) => i.status === "INCLUDED").length} of {mouMatrix.length} Included
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMouMatrix((prev) =>
                        prev.map((x) => ({ ...x, status: "INCLUDED", included: true }))
                      )
                    }
                  >
                    Tick All
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMouMatrix((prev) =>
                        prev.map((x) => ({ ...x, status: "EXCLUDED", included: false }))
                      )
                    }
                  >
                    Untick All
                  </Button>
                  <Input
                    ref={customFeeInputRef}
                    placeholder="Add custom fee item (e.g. Clinical Kit)"
                    value={customFeeLabel}
                    onChange={(e) => {
                      setCustomFeeLabel(e.target.value);
                      if (customFeeHint) setCustomFeeHint(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddFeeItem();
                      }
                    }}
                    className="h-8 text-xs w-56"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={handleAddFeeItem}>
                    + Add Item
                  </Button>
                </div>
              </div>
              {customFeeHint && (
                <p className="text-xs font-medium text-amber-700">{customFeeHint}</p>
              )}

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {mouMatrix.map((item, idx) => {
                  const isChecked = item.status === "INCLUDED";
                  const isCustomItem = Boolean(item.isCustom) || item.key.startsWith("custom_");
                  return (
                    <div
                      key={item.key}
                      className="grid gap-2 sm:grid-cols-12 items-center px-3 py-2 text-xs hover:bg-slate-50/70"
                    >
                      <label className="sm:col-span-5 flex items-center gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() =>
                            setMouMatrix((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      status: isChecked ? "EXCLUDED" : "INCLUDED",
                                      included: !isChecked,
                                    }
                                  : x
                              )
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        />
                        <span className="font-semibold text-slate-800">{item.label}</span>
                      </label>
                      <div className="sm:col-span-2">
                        {isChecked ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            ✓ Included
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Excluded / Extra
                          </span>
                        )}
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          value={item.note || ""}
                          onChange={(e) =>
                            setMouMatrix((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x))
                            )
                          }
                          placeholder="Optional note..."
                          className="h-7 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {isCustomItem && (
                          <button
                            type="button"
                            onClick={() =>
                              setMouMatrix((prev) => prev.filter((_, i) => i !== idx))
                            }
                            title="Remove custom item"
                            className="rounded p-1 text-red-500 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Annexure C: Yearly Payment Schedule */}
            <div className="space-y-2">
              <Label className="text-sm font-bold text-slate-900">
                Annexure C — Yearly Payment Schedule
              </Label>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {mouSchedule.map((st, idx) => (
                  <div key={st.key} className="grid gap-2 sm:grid-cols-12 items-center px-3 py-2 text-xs">
                    <div className="sm:col-span-4 font-semibold text-slate-800">{st.stage}</div>
                    <div className="sm:col-span-4">
                      <Input
                        value={st.dueDate}
                        onChange={(e) =>
                          setMouSchedule((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, dueDate: e.target.value } : x))
                          )
                        }
                        placeholder="Due date / milestone"
                        className="h-7 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <Input
                        value={st.amountNote}
                        onChange={(e) =>
                          setMouSchedule((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, amountNote: e.target.value } : x))
                          )
                        }
                        placeholder="Amount / installment note"
                        className="h-7 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <Label>Terms & Conditions</Label>
              <Textarea
                rows={4}
                value={mouTerms}
                onChange={(e) => setMouTerms(e.target.value)}
                placeholder="Leave blank to use default AMKA EduLink Partner Terms & Conditions..."
              />
            </div>

            {canManage && (
              <div className="flex justify-end">
                <Button type="submit" disabled={savingMou}>
                  {savingMou ? "Saving..." : mouId ? "Update MoU Agreement" : "Create Official MoU"}
                </Button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Add Fixed Rate Modal */}
      <Modal
        open={rateModalOpen}
        onClose={() => setRateModalOpen(false)}
        title="Add Course-Wise Fixed Net Rate"
        description="Set the agreed net amount payable by Partner Agent to AMKA EduLink HQ."
      >
        <form onSubmit={handleSaveRate} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Agent Scope</Label>
              <Select value={rateAgentId} onChange={(e) => setRateAgentId(e.target.value)}>
                <option value="">Global Default (All Agents)</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agencyName} ({a.agentCode})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Connected Organization / Payable To</Label>
              <div className="flex h-10 items-center rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-900">
                AMKA EduLink
              </div>
            </div>
            <div>
              <Label>Academic Session</Label>
              <Select value={rateSessionId} onChange={(e) => setRateSessionId(e.target.value)}>
                <option value="">All Sessions</option>
                {(masterOptions?.academic_sessions ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Department</Label>
              <Select
                value={rateDept}
                onChange={(e) => {
                  setRateDept(e.target.value);
                  setRateCourseId("");
                }}
              >
                <option value="ALL">All Departments</option>
                {(masterOptions?.master_departments ?? []).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Master Course *</Label>
              <Select
                required
                value={rateCourseId}
                onChange={(e) => setRateCourseId(e.target.value)}
              >
                <option value="">Select Course...</option>
                {filteredMasterCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_course_name} ({c.course_code})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>1st Year Fixed Rate (₹) *</Label>
              <Input
                type="number"
                required
                min={0}
                value={rateY1}
                onChange={(e) => setRateY1(e.target.value)}
                placeholder="e.g. 70000"
              />
            </div>
            <div>
              <Label>2nd–4th Yr Rate/Yr (₹)</Label>
              <Input
                type="number"
                min={0}
                value={rateSub}
                onChange={(e) => setRateSub(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div>
              <Label>Total Package (₹)</Label>
              <Input
                type="number"
                min={0}
                value={rateTotal}
                onChange={(e) => setRateTotal(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>

          <div>
            <Label>Remarks</Label>
            <Input
              value={rateRemarks}
              onChange={(e) => setRateRemarks(e.target.value)}
              placeholder="e.g. Includes Registration & Tuition"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingRate}>
              {savingRate ? "Saving..." : "Save Fixed Rate"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
