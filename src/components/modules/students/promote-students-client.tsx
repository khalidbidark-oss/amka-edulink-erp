"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  History,
  Loader2,
  RotateCcw,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, TableSkeleton } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";

type RowAction =
  | "PROMOTED"
  | "PROMOTED_WITH_BACKLOGS"
  | "DETAINED"
  | "GRADUATED"
  | "SKIP";

interface BatchStudent {
  id: string;
  enrollmentNo: string;
  fullName: string;
  phone: string;
  status: string;
  currentYear: number;
  currentYearLabel: string;
  sessionLabel: string;
  admissionSessionLabel: string;
  totalBilled: number;
  totalPaid: number;
  currentYearPending: number;
  totalPending: number;
}

interface TargetFeePreview {
  id: string;
  yearNumber: number;
  yearLabel: string;
  sessionLabel: string;
  totalAmount: number;
  items: Array<{
    id: string;
    headName: string;
    headCode: string;
    amount: number;
    frequency: string;
    eligibilityScope: string;
  }>;
}

interface HistoryRow {
  id: string;
  batchId: string;
  action: string;
  fromYearLabel: string;
  toYearLabel: string;
  pendingDuesAtPromotion: number;
  feesAutoAssigned: boolean;
  assignedFeeTotal: number;
  assignedFeeCount: number;
  remarks: string | null;
  promotedByName: string | null;
  promotedAt: string;
  rolledBackAt: string | null;
  rollbackReason: string | null;
  college: { name: string; code: string };
  course: { name: string; code: string };
  student: { id: string; fullName: string; enrollmentNo: string };
  fromSession: { label: string };
  toSession: { label: string } | null;
}

function yearLabel(n: number): string {
  if (n === 1) return "1st Year";
  if (n === 2) return "2nd Year";
  if (n === 3) return "3rd Year";
  return `${n}th Year`;
}

export function PromoteStudentsClient({
  isSuperAdmin,
  colleges,
  courses,
  sessions,
}: {
  isSuperAdmin: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{
    id: string;
    name: string;
    code: string;
    collegeId: string;
    durationMonths: number;
  }>;
  sessions: Array<{
    id: string;
    label: string;
    collegeId: string | null;
    status: string;
    isCurrent: boolean;
  }>;
}) {
  const [tab, setTab] = React.useState<"promote" | "history">("promote");

  // Step 1 Filters
  const [collegeId, setCollegeId] = React.useState(colleges[0]?.id ?? "");
  const [courseId, setCourseId] = React.useState("");
  const [fromSessionId, setFromSessionId] = React.useState(
    sessions.find((s) => s.isCurrent)?.id ?? sessions[0]?.id ?? ""
  );
  const [fromYear, setFromYear] = React.useState(1);

  // Step 2 Targets
  const [targetSessionId, setTargetSessionId] = React.useState(
    sessions.find((s) => s.status === "UPCOMING")?.id ??
      sessions.find((s) => !s.isCurrent)?.id ??
      sessions[0]?.id ??
      ""
  );
  const [autoAssignFees, setAutoAssignFees] = React.useState(true);
  const [carryForwardDues, setCarryForwardDues] = React.useState(true);
  const [allowWithPending, setAllowWithPending] = React.useState(true);
  const [batchRemarks, setBatchRemarks] = React.useState("");

  // Loaded batch
  const [loadingBatch, setLoadingBatch] = React.useState(false);
  const [students, setStudents] = React.useState<BatchStudent[]>([]);
  const [isFinalYear, setIsFinalYear] = React.useState(false);
  const [courseYears, setCourseYears] = React.useState(4);
  const [targetFeePreview, setTargetFeePreview] =
    React.useState<TargetFeePreview | null>(null);
  const [selectedMap, setSelectedMap] = React.useState<Record<string, boolean>>({});
  const [actionMap, setActionMap] = React.useState<Record<string, RowAction>>({});
  const [executing, setExecuting] = React.useState(false);
  const [resultBanner, setResultBanner] = React.useState<string | null>(null);

  // History
  const [history, setHistory] = React.useState<HistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = React.useState(false);
  const [rollbackTarget, setRollbackTarget] = React.useState<HistoryRow | null>(null);
  const [rollbackReason, setRollbackReason] = React.useState("");
  const [rollingBack, setRollingBack] = React.useState(false);

  const collegeCourses = React.useMemo(
    () => courses.filter((c) => !collegeId || c.collegeId === collegeId),
    [courses, collegeId]
  );

  React.useEffect(() => {
    if (collegeCourses.length > 0 && !collegeCourses.some((c) => c.id === courseId)) {
      setCourseId(collegeCourses[0].id);
    }
  }, [collegeCourses, courseId]);

  const availableSessions = React.useMemo(
    () => sessions.filter((s) => !collegeId || !s.collegeId || s.collegeId === collegeId),
    [sessions, collegeId]
  );

  const loadBatch = React.useCallback(async () => {
    if (!collegeId || !courseId || !fromSessionId) return;
    setLoadingBatch(true);
    setResultBanner(null);
    try {
      const qs = new URLSearchParams({
        collegeId,
        courseId,
        sessionId: fromSessionId,
        currentYear: String(fromYear),
        ...(targetSessionId ? { targetSessionId } : {}),
      });
      const res = await fetch(`/api/students/promote?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to load batch.");
        return;
      }
      const list: BatchStudent[] = json.data ?? [];
      setStudents(list);
      setIsFinalYear(Boolean(json.isFinalYear));
      setCourseYears(Number(json.courseYears || 4));
      setTargetFeePreview(json.targetFeePreview ?? null);
      const defaultAction: RowAction = json.isFinalYear ? "GRADUATED" : "PROMOTED";
      const nextSel: Record<string, boolean> = {};
      const nextAct: Record<string, RowAction> = {};
      for (const s of list) {
        nextSel[s.id] = true;
        nextAct[s.id] = defaultAction;
      }
      setSelectedMap(nextSel);
      setActionMap(nextAct);
    } catch {
      toast.error("Network error loading batch.");
    } finally {
      setLoadingBatch(false);
    }
  }, [collegeId, courseId, fromSessionId, fromYear, targetSessionId]);

  const loadHistory = React.useCallback(async () => {
    setLoadingHistory(true);
    try {
      const qs = new URLSearchParams({
        ...(collegeId ? { collegeId } : {}),
      });
      const res = await fetch(`/api/students/promote/history?${qs}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) setHistory(json.data ?? []);
    } finally {
      setLoadingHistory(false);
    }
  }, [collegeId]);

  React.useEffect(() => {
    if (tab === "history") loadHistory();
  }, [tab, loadHistory]);

  const selectedCount = students.filter((s) => selectedMap[s.id]).length;
  const allChecked =
    students.length > 0 && students.every((s) => selectedMap[s.id]);

  async function executeBatch() {
    const payloadStudents = students
      .filter((s) => selectedMap[s.id])
      .map((s) => ({
        studentId: s.id,
        action: actionMap[s.id] ?? (isFinalYear ? "GRADUATED" : "PROMOTED"),
      }));

    if (payloadStudents.length === 0) {
      toast.error("Check at least one student to promote.");
      return;
    }

    const needsSession = payloadStudents.some((p) => p.action !== "GRADUATED");
    if (needsSession && !targetSessionId) {
      toast.error("Please select a Target Academic Session.");
      return;
    }

    setExecuting(true);
    try {
      const res = await fetch("/api/students/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          courseId,
          fromSessionId,
          fromYear,
          targetSessionId: needsSession ? targetSessionId : null,
          targetYear: isFinalYear ? null : fromYear + 1,
          autoAssignNextYearFees: autoAssignFees,
          carryForwardPendingDues: carryForwardDues,
          allowPromoteWithPendingFees: allowWithPending,
          remarks: batchRemarks.trim() || undefined,
          students: payloadStudents,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Promotion failed.");
        return;
      }
      toast.success(json.message || "Promotion completed!");
      setResultBanner(json.message || "Batch promoted successfully.");
      await loadBatch();
    } catch {
      toast.error("Network error during promotion.");
    } finally {
      setExecuting(false);
    }
  }

  async function confirmRollback() {
    if (!rollbackTarget) return;
    setRollingBack(true);
    try {
      const res = await fetch(
        `/api/students/promote/${rollbackTarget.id}/rollback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: rollbackReason.trim() || undefined }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Rollback failed.");
        return;
      }
      toast.success(json.message);
      setRollbackTarget(null);
      setRollbackReason("");
      await loadHistory();
    } catch {
      toast.error("Network error rolling back promotion.");
    } finally {
      setRollingBack(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/students"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Students
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Student Promotion &amp; Progression
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Promote students year-to-year (1st → 2nd → 3rd → 4th → Graduated), auto-assign next-year recurring fees, and carry forward any pending dues intact.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("promote")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
              tab === "promote"
                ? "bg-blue-900 text-white border-blue-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Promote Batch
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
              tab === "history"
                ? "bg-blue-900 text-white border-blue-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <History className="h-3.5 w-3.5" /> Promotion History
          </button>
        </div>
      </div>

      {resultBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span className="font-medium">{resultBanner}</span>
        </div>
      )}

      {tab === "promote" && (
        <div className="space-y-5">
          {/* Step 1: Filter Batch */}
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Step 1 — Select Batch to Promote
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <Label>College *</Label>
                <Select
                  value={collegeId}
                  onChange={(e) => {
                    setCollegeId(e.target.value);
                    setCourseId("");
                  }}
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Course *</Label>
                <Select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                >
                  {collegeCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Current Session *</Label>
                <Select
                  value={fromSessionId}
                  onChange={(e) => setFromSessionId(e.target.value)}
                >
                  {availableSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                      {!s.collegeId ? " (Global)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Current Year *</Label>
                <Select
                  value={String(fromYear)}
                  onChange={(e) => setFromYear(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((y) => (
                    <option key={y} value={String(y)}>
                      {yearLabel(y)}
                    </option>
                  ))}
                </Select>
              </div>
              <Button onClick={loadBatch} disabled={loadingBatch || !courseId}>
                {loadingBatch ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                  </>
                ) : (
                  "Load Batch"
                )}
              </Button>
            </div>
          </Card>

          {/* Step 2: Target Session & Next-Year Fee Preview */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Step 2 — Target Session &amp; Next-Year Fee Options
              </h2>
              <Badge variant="info">
                {isFinalYear
                  ? `${yearLabel(fromYear)} → Final Year (Graduate / Alumni)`
                  : `${yearLabel(fromYear)} → ${yearLabel(fromYear + 1)} (Course: ${courseYears} yrs)`}
              </Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                {!isFinalYear && (
                  <div>
                    <Label>Target Academic Session *</Label>
                    <Select
                      value={targetSessionId}
                      onChange={(e) => setTargetSessionId(e.target.value)}
                    >
                      {availableSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                          {!s.collegeId ? " (Global)" : ""}
                          {s.status === "UPCOMING" ? " — Upcoming" : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  {!isFinalYear && (
                    <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                      <input
                        type="checkbox"
                        checked={autoAssignFees}
                        onChange={(e) => setAutoAssignFees(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded"
                      />
                      <span>
                        <strong>
                          Auto-assign {yearLabel(fromYear + 1)} Itemized Fee Structure
                        </strong>{" "}
                        (excludes 1st Year Registration/Eligibility fees)
                      </span>
                    </label>
                  )}
                  <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                    <input
                      type="checkbox"
                      checked={carryForwardDues}
                      onChange={(e) => setCarryForwardDues(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <span>
                      <strong>
                        Carry forward any unpaid previous-year balance into Student Ledger
                      </strong>{" "}
                      (prior dues &amp; receipts are never deleted)
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                    <input
                      type="checkbox"
                      checked={allowWithPending}
                      onChange={(e) => setAllowWithPending(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <span>Allow promoting students with pending fees</span>
                  </label>
                </div>

                <div>
                  <Label>Batch Remarks (optional)</Label>
                  <Input
                    value={batchRemarks}
                    onChange={(e) => setBatchRemarks(e.target.value)}
                    placeholder="e.g., Annual Exam Results Published — July 2026"
                  />
                </div>
              </div>

              {/* Next-Year Fee Preview Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                <p className="font-bold text-slate-900">
                  Next-Year Fee Preview ({isFinalYear ? "Graduation — No Fee" : yearLabel(fromYear + 1)})
                </p>
                {isFinalYear ? (
                  <p className="text-slate-600">
                    Final year students marked <strong>Graduated / Alumni</strong> will keep all prior fee records intact with no new year fee assigned.
                  </p>
                ) : targetFeePreview ? (
                  <div className="space-y-1.5">
                    <p className="text-slate-500">
                      Template: <strong>{targetFeePreview.yearLabel}</strong> ({targetFeePreview.sessionLabel})
                    </p>
                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                      {targetFeePreview.items.map((item) => (
                        <div key={item.id} className="flex justify-between px-3 py-1.5">
                          <span className="text-slate-800">{item.headName}</span>
                          <span className="font-semibold tabular-nums">
                            {formatINR(item.amount)}
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between px-3 py-2 bg-slate-100 font-bold text-slate-900">
                        <span>Total Auto-Assigned / Student</span>
                        <span className="tabular-nums">
                          {formatINR(targetFeePreview.totalAmount)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      No <strong>{yearLabel(fromYear + 1)}</strong> itemized fee template found for this course yet. Configure it under{" "}
                      <Link href="/courses" className="underline font-semibold">
                        Courses &amp; Fees
                      </Link>{" "}
                      first if you want fees auto-assigned during promotion.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Step 3: Student Checklist */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-bold text-slate-900">
                Step 3 — Review Students &amp; Execute ({selectedCount} selected)
              </h2>
              <Button
                onClick={executeBatch}
                disabled={executing || selectedCount === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {executing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Promoting...
                  </>
                ) : (
                  <>
                    <ArrowUpRight className="h-4 w-4" /> Execute Promotion ({selectedCount})
                  </>
                )}
              </Button>
            </div>

            {loadingBatch ? (
              <TableSkeleton rows={5} cols={5} />
            ) : students.length === 0 ? (
              <EmptyState
                title="No students loaded"
                description='Choose College, Course, Current Session & Year above, then click "Load Batch".'
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="pl-5 pr-2 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={() => {
                            const nextVal = !allChecked;
                            const m: Record<string, boolean> = {};
                            students.forEach((s) => (m[s.id] = nextVal));
                            setSelectedMap(m);
                          }}
                          className="h-4 w-4 rounded cursor-pointer"
                        />
                      </th>
                      <th className="px-4 py-3 font-medium">Student</th>
                      <th className="px-4 py-3 font-medium">Current Year &amp; Session</th>
                      <th className="px-4 py-3 font-medium">Fee Status</th>
                      <th className="px-4 py-3 font-medium">Promotion Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {students.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/60">
                        <td className="pl-5 pr-2 py-3">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedMap[s.id])}
                            onChange={() =>
                              setSelectedMap((prev) => ({
                                ...prev,
                                [s.id]: !prev[s.id],
                              }))
                            }
                            className="h-4 w-4 rounded cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{s.fullName}</p>
                          <p className="font-mono text-[11px] text-blue-700">{s.enrollmentNo}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="info">{s.currentYearLabel}</Badge>
                          <span className="ml-1.5 text-slate-600">{s.sessionLabel}</span>
                        </td>
                        <td className="px-4 py-3">
                          {s.totalPending <= 0.01 ? (
                            <Badge variant="success">Paid</Badge>
                          ) : (
                            <Badge variant="warning">
                              Pending {formatINR(s.totalPending)}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 w-64">
                          <Select
                            value={actionMap[s.id] ?? (isFinalYear ? "GRADUATED" : "PROMOTED")}
                            onChange={(e) =>
                              setActionMap((prev) => ({
                                ...prev,
                                [s.id]: e.target.value as RowAction,
                              }))
                            }
                            className="h-8 text-xs"
                          >
                            {!isFinalYear && (
                              <>
                                <option value="PROMOTED">
                                  Promote to {yearLabel(fromYear + 1)}
                                </option>
                                <option value="PROMOTED_WITH_BACKLOGS">
                                  Promote with Carry-Over / Backlogs
                                </option>
                              </>
                            )}
                            <option value="DETAINED">Detain / Repeat Same Year</option>
                            <option value="GRADUATED">Mark Graduated / Alumni</option>
                            <option value="SKIP">Skip</option>
                          </Select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "history" && (
        <Card>
          {loadingHistory ? (
            <TableSkeleton rows={5} cols={7} />
          ) : history.length === 0 ? (
            <EmptyState
              title="No promotion history yet"
              description="Executed student promotion batches will appear here with rollback controls for Super Admin."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Batch / Date</th>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">From → To</th>
                    <th className="px-4 py-3 font-medium text-right">Dues Carried</th>
                    <th className="px-4 py-3 font-medium text-right">Auto Fees</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isSuperAdmin && (
                      <th className="px-4 py-3 font-medium text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {history.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-700">{h.batchId}</p>
                        <p className="text-[11px] text-slate-400">
                          {formatDate(h.promotedAt)} · {h.promotedByName || "Admin"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{h.student.fullName}</p>
                        <p className="font-mono text-[11px] text-blue-700">
                          {h.student.enrollmentNo} · {h.course.code}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span>{h.fromYearLabel} ({h.fromSession.label})</span>
                        <span className="mx-1.5 text-slate-400">→</span>
                        <strong className="text-blue-900">
                          {h.toYearLabel}
                          {h.toSession ? ` (${h.toSession.label})` : ""}
                        </strong>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700 font-medium">
                        {h.pendingDuesAtPromotion > 0
                          ? formatINR(h.pendingDuesAtPromotion)
                          : "₹0"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {h.feesAutoAssigned ? (
                          <span className="text-emerald-700 font-semibold">
                            {formatINR(h.assignedFeeTotal)} ({h.assignedFeeCount})
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {h.rolledBackAt ? (
                          <Badge variant="danger">Rolled Back</Badge>
                        ) : (
                          <Badge variant="success">{h.action.replaceAll("_", " ")}</Badge>
                        )}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-right">
                          {!h.rolledBackAt && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() => {
                                setRollbackTarget(h);
                                setRollbackReason("");
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Undo
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Super Admin Rollback Modal */}
      <Modal
        open={Boolean(rollbackTarget)}
        onClose={() => !rollingBack && setRollbackTarget(null)}
        title="Undo / Rollback Student Promotion"
        description="Reverts year/session and safely removes unpaid newly-generated next-year fees."
        size="md"
      >
        {rollbackTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900 space-y-1">
              <p className="font-semibold">
                {rollbackTarget.student.fullName} ({rollbackTarget.student.enrollmentNo})
              </p>
              <p>
                Will revert from <strong>{rollbackTarget.toYearLabel}</strong> back to{" "}
                <strong>{rollbackTarget.fromYearLabel} ({rollbackTarget.fromSession.label})</strong>.
              </p>
              <p>
                Any <strong>unpaid</strong> next-year fees from batch{" "}
                <code className="font-mono">{rollbackTarget.batchId}</code> will be removed automatically. Fees with recorded payments are preserved safely.
              </p>
            </div>
            <div>
              <Label>Rollback Reason (optional)</Label>
              <Input
                value={rollbackReason}
                onChange={(e) => setRollbackReason(e.target.value)}
                placeholder="e.g., Promoted by mistake"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={rollingBack}
                onClick={() => setRollbackTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={rollingBack}
                onClick={confirmRollback}
              >
                {rollingBack ? "Reverting..." : "Confirm Rollback"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
