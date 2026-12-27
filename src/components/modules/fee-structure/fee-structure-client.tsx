"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, TableSkeleton } from "@/components/states/states";
import { YearFeeBuilderModal } from "@/components/modules/courses/year-fee-builder-modal";
import { formatINR } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

type FeeStructTab = "plans" | "heads" | "sync";

interface CollegeOpt {
  id: string;
  name: string;
  code: string;
  university: { name: string; code: string };
}

interface SessionOpt {
  id: string;
  label: string;
  collegeId: string | null;
  isCurrent: boolean;
}

interface OfferingRow {
  id: string;
  collegeId: string;
  name: string;
  code: string;
  durationMonths: number;
  effectiveDurationLabel: string;
  effectiveYears: number;
  totalSeats: number;
  filledSeats: number;
  isActive: boolean;
  admissionsOpen: boolean;
  college: { id: string; name: string; code: string };
  yearFeeStructures: Array<{
    id: string;
    yearNumber: number;
    yearLabel: string;
    totalAmount: string;
    session: { label: string };
  }>;
}

interface FeeHeadRow {
  id: string;
  code: string;
  name: string;
  frequency: "ANNUAL" | "ONE_TIME_YEAR_1" | "OPTIONAL";
  eligibilityScope: "ALL" | "NON_KARNATAKA";
  isActive: boolean;
  college: { id: string; code: string; name: string };
}

export function FeeStructureClient({
  isSuperAdmin,
  canWriteFee,
  canManageSync,
  colleges,
  sessions,
  initialTab,
  initialCollegeId,
  initialCourseId,
  initialSessionId,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  canWriteFee: boolean;
  canManageSync: boolean;
  colleges: CollegeOpt[];
  sessions: SessionOpt[];
  initialTab: FeeStructTab;
  initialCollegeId: string;
  initialCourseId: string;
  initialSessionId: string;
}) {
  const [tab, setTab] = React.useState<FeeStructTab>(initialTab);

  // Offerings (all college-course pairs)
  const [offerings, setOfferings] = React.useState<OfferingRow[]>([]);
  const [loadingOfferings, setLoadingOfferings] = React.useState(true);
  const [filterCollegeId, setFilterCollegeId] = React.useState(initialCollegeId);
  const [selectedCourseId, setSelectedCourseId] = React.useState(initialCourseId);
  const [selectedSessionId, setSelectedSessionId] = React.useState(initialSessionId);
  const [tableSearch, setTableSearch] = React.useState("");

  // Fee Heads
  const [heads, setHeads] = React.useState<FeeHeadRow[]>([]);
  const [loadingHeads, setLoadingHeads] = React.useState(false);
  const [headCollegeFilter, setHeadCollegeFilter] = React.useState("");
  const [headModalOpen, setHeadModalOpen] = React.useState(false);
  const [editingHead, setEditingHead] = React.useState<FeeHeadRow | null>(null);
  const [savingHead, setSavingHead] = React.useState(false);
  const [headForm, setHeadForm] = React.useState({
    collegeId: initialCollegeId || colleges[0]?.id || "",
    name: "",
    code: "",
    frequency: "ANNUAL" as "ANNUAL" | "ONE_TIME_YEAR_1" | "OPTIONAL",
    eligibilityScope: "ALL" as "ALL" | "NON_KARNATAKA",
    isActive: true,
  });

  // Year-wise builder modal
  const [builderCourse, setBuilderCourse] = React.useState<{
    id: string;
    name: string;
    code: string;
    collegeId: string;
    durationMonths: number;
  } | null>(null);

  // Duplicate session modal (Super Admin only)
  const [dupTargetCourse, setDupTargetCourse] = React.useState<OfferingRow | null>(null);
  const [dupSourceSession, setDupSourceSession] = React.useState(initialSessionId);
  const [dupTargetSession, setDupTargetSession] = React.useState("");
  const [dupOverwrite, setDupOverwrite] = React.useState(false);
  const [duplicating, setDuplicating] = React.useState(false);

  // Sync plan form
  const [syncCollegeId, setSyncCollegeId] = React.useState(initialCollegeId || colleges[0]?.id || "");
  const [syncCourseId, setSyncCourseId] = React.useState("");
  const [syncSessionId, setSyncSessionId] = React.useState(initialSessionId);
  const [syncYear, setSyncYear] = React.useState("1");
  const [syncDiscount, setSyncDiscount] = React.useState("0");
  const [syncReason, setSyncReason] = React.useState("");
  const [syncing, setSyncing] = React.useState(false);

  const loadOfferings = React.useCallback(async () => {
    setLoadingOfferings(true);
    try {
      const res = await fetch("/api/college-courses?overview=true", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setOfferings(json.data ?? []);
      else toast.error(json.error || "Failed to load college course offerings.");
    } catch {
      toast.error("Network error loading fee structures.");
    } finally {
      setLoadingOfferings(false);
    }
  }, []);

  const loadHeads = React.useCallback(async () => {
    setLoadingHeads(true);
    try {
      const qs = new URLSearchParams({
        includeInactive: "true",
        ...(headCollegeFilter ? { collegeId: headCollegeFilter } : {}),
      });
      const res = await fetch(`/api/fees/heads?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setHeads(json.data ?? []);
      else toast.error(json.error || "Failed to load fee heads.");
    } finally {
      setLoadingHeads(false);
    }
  }, [headCollegeFilter]);

  React.useEffect(() => {
    loadOfferings();
  }, [loadOfferings]);

  React.useEffect(() => {
    if (tab === "heads") loadHeads();
  }, [tab, loadHeads]);

  const offeringsForFilterCollege = React.useMemo(
    () =>
      offerings.filter(
        (o) => !filterCollegeId || o.collegeId === filterCollegeId
      ),
    [offerings, filterCollegeId]
  );

  const offeringsForSyncCollege = React.useMemo(
    () =>
      offerings.filter((o) => !syncCollegeId || o.collegeId === syncCollegeId),
    [offerings, syncCollegeId]
  );

  React.useEffect(() => {
    if (!selectedCourseId && offeringsForFilterCollege.length > 0 && filterCollegeId) {
      setSelectedCourseId(offeringsForFilterCollege[0].id);
    }
  }, [selectedCourseId, offeringsForFilterCollege, filterCollegeId]);

  React.useEffect(() => {
    if (offeringsForSyncCollege.length > 0 && !offeringsForSyncCollege.some((o) => o.id === syncCourseId)) {
      setSyncCourseId(offeringsForSyncCollege[0].id);
    }
  }, [offeringsForSyncCollege, syncCourseId]);

  const selectedOffering = offerings.find((o) => o.id === selectedCourseId) ?? null;

  const filteredSummaryRows = React.useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return offeringsForFilterCollege.filter((o) => {
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q) ||
        o.college.name.toLowerCase().includes(q)
      );
    });
  }, [offeringsForFilterCollege, tableSearch]);

  const configuredCount = offerings.filter((o) => o.yearFeeStructures.length > 0).length;
  const pendingCount = offerings.length - configuredCount;

  async function seedStandardHeads() {
    try {
      const res = await fetch("/api/fees/heads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedStandard: true,
          collegeId: headCollegeFilter || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not seed standard heads.");
        return;
      }
      toast.success(json.message || "Standard fee heads seeded.");
      await loadHeads();
    } catch {
      toast.error("Network error.");
    }
  }

  async function saveFeeHead(e: React.FormEvent) {
    e.preventDefault();
    setSavingHead(true);
    try {
      const url = editingHead ? `/api/fees/heads/${editingHead.id}` : "/api/fees/heads";
      const method = editingHead ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...headForm,
          code: headForm.code.trim().toUpperCase(),
          isRecurring: headForm.frequency === "ANNUAL",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save fee head.");
        return;
      }
      toast.success(editingHead ? "Fee head updated!" : "Fee head created!");
      setHeadModalOpen(false);
      setEditingHead(null);
      await loadHeads();
    } finally {
      setSavingHead(false);
    }
  }

  async function deleteFeeHead(h: FeeHeadRow) {
    if (!confirm(`Delete fee head "${h.name}" (${h.college.code})?`)) return;
    const res = await fetch(`/api/fees/heads/${h.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Could not delete fee head.");
      return;
    }
    toast.success(json.message || "Fee head deleted.");
    await loadHeads();
  }

  async function deleteYearStructure(id: string, yearLabel: string) {
    if (!confirm(`Delete ${yearLabel} fee structure? Existing student ledgers remain untouched.`)) return;
    const res = await fetch(`/api/fee-structures/year-wise/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Failed to delete fee structure.");
      return;
    }
    toast.success(json.message || "Deleted.");
    await loadOfferings();
  }

  async function submitDuplicate(e: React.FormEvent) {
    e.preventDefault();
    if (!dupTargetCourse || !dupSourceSession || !dupTargetSession) return;
    setDuplicating(true);
    try {
      const res = await fetch("/api/fee-structures/year-wise/duplicate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: dupTargetCourse.id,
          sourceSessionId: dupSourceSession,
          targetSessionId: dupTargetSession,
          overwrite: dupOverwrite,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not duplicate fee structure.");
        return;
      }
      toast.success(json.message || "Fee plan duplicated!");
      setDupTargetCourse(null);
      await loadOfferings();
    } finally {
      setDuplicating(false);
    }
  }

  async function submitSyncPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!syncCollegeId || !syncCourseId || !syncSessionId) {
      toast.error("Please choose College, Course, and Academic Session.");
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch("/api/fees/assignments/sync-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: syncCollegeId,
          courseId: syncCourseId,
          sessionId: syncSessionId,
          yearNumber: Number(syncYear),
          defaultTuitionDiscount: Number(syncDiscount || 0),
          discountReason: syncReason.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Sync failed.");
        return;
      }
      toast.success(json.message || "Fee plan synced safely!");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fee Structure
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Dedicated financial setup — Fee Heads Master, College + Course Year-Wise Fee Plans, and safe student fee sync.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/fee-collection">
            <Button variant="outline" size="sm">
              Open Fee Collection <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          {canManageSync && tab === "heads" && (
            <Button
              size="sm"
              onClick={() => {
                setEditingHead(null);
                setHeadForm({
                  collegeId: headCollegeFilter || colleges[0]?.id || "",
                  name: "",
                  code: "",
                  frequency: "ANNUAL",
                  eligibilityScope: "ALL",
                  isActive: true,
                });
                setHeadModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Fee Head
            </Button>
          )}
        </div>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Total College–Course Pairs</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{offerings.length}</p>
          <p className="text-xs text-slate-500 mt-0.5">Tick-assigned active programs</p>
        </Card>
        <Card className="p-4 border-emerald-200 bg-emerald-50/40">
          <p className="text-xs font-semibold uppercase text-emerald-700">Configured Fee Plans</p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-900 tabular-nums">{configuredCount}</p>
          <p className="text-xs text-emerald-700 mt-0.5">Ready for admissions &amp; promotion</p>
        </Card>
        <Card className="p-4 border-amber-200 bg-amber-50/40">
          <p className="text-xs font-semibold uppercase text-amber-700">Not Configured Yet</p>
          <p className="mt-1.5 text-2xl font-bold text-amber-900 tabular-nums">{pendingCount}</p>
          <p className="text-xs text-amber-700 mt-0.5">Click Setup below to add year-wise heads</p>
        </Card>
      </div>

      {/* 3 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { k: "plans", label: "1. Year-Wise Course Fee Plans", icon: Layers },
            { k: "heads", label: "2. Fee Heads Master", icon: Sparkles },
            ...(canManageSync
              ? [{ k: "sync", label: "3. Concessions & Fee Assignment Sync", icon: RefreshCw }]
              : []),
          ] as Array<{ k: FeeStructTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
                tab === t.k
                  ? "bg-blue-900 text-white border-blue-900 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: YEAR-WISE COURSE FEE PLANS */}
      {tab === "plans" && (
        <div className="space-y-5">
          {/* Quick Selector Bar */}
          <Card className="p-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <Label>College *</Label>
                <Select
                  value={filterCollegeId}
                  onChange={(e) => {
                    setFilterCollegeId(e.target.value);
                    setSelectedCourseId("");
                  }}
                >
                  <option value="">All Affiliated Colleges</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Assigned Course *</Label>
                <Select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                >
                  <option value="">Select course...</option>
                  {offeringsForFilterCollege.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.college.code})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Academic Session</Label>
                <Select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} {s.isCurrent ? "(Current)" : s.collegeId === null ? "(Global)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-2">
                {canWriteFee && selectedOffering && (
                  <Button
                    className="w-full"
                    onClick={() =>
                      setBuilderCourse({
                        id: selectedOffering.id,
                        name: selectedOffering.name,
                        code: selectedOffering.code,
                        collegeId: selectedOffering.collegeId,
                        durationMonths: selectedOffering.durationMonths,
                      })
                    }
                  >
                    <Layers className="h-4 w-4" /> Edit Year-Wise Fees
                  </Button>
                )}
              </div>
            </div>

            {/* Selected Course Full Preview */}
            {selectedOffering && (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {selectedOffering.name} — {selectedOffering.college.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      Duration: {selectedOffering.effectiveDurationLabel} ({selectedOffering.effectiveYears} academic year tabs)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info">
                      Full Course Total:{" "}
                      {formatINR(
                        selectedOffering.yearFeeStructures.reduce(
                          (s, yf) => s + Number(yf.totalAmount),
                          0
                        )
                      )}
                    </Badge>
                    {isSuperAdmin && selectedOffering.yearFeeStructures.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDupTargetCourse(selectedOffering);
                          setDupSourceSession(selectedSessionId || sessions[0]?.id || "");
                          setDupTargetSession(
                            sessions.find((s) => s.id !== selectedSessionId)?.id ?? ""
                          );
                          setDupOverwrite(false);
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" /> Duplicate to Session
                      </Button>
                    )}
                  </div>
                </div>

                {selectedOffering.yearFeeStructures.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {selectedOffering.yearFeeStructures.map((yf) => (
                      <div
                        key={yf.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-800">{yf.yearLabel}</p>
                          <p className="text-sm font-bold text-emerald-700 tabular-nums">
                            {formatINR(yf.totalAmount)}
                          </p>
                          <p className="text-[10px] text-slate-500">{yf.session.label}</p>
                        </div>
                        {isSuperAdmin && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Delete year plan"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => deleteYearStructure(yf.id, yf.yearLabel)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-amber-700">
                    Not configured yet — click &ldquo;Edit Year-Wise Fees&rdquo; to set 1st Year (incl. Registration/Eligibility) and copy 2nd Year to 3rd &amp; 4th Years.
                  </p>
                )}
              </div>
            )}
          </Card>

          {/* All Colleges & Courses Status Summary Table */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  All Colleges &amp; Courses Fee Setup Status
                </h2>
                <p className="text-xs text-slate-500">
                  1-click Setup / Edit for any program across your affiliated colleges.
                </p>
              </div>
              <div className="relative min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Search college or course..."
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            {loadingOfferings ? (
              <TableSkeleton rows={5} cols={6} />
            ) : filteredSummaryRows.length === 0 ? (
              <EmptyState
                title="No assigned courses found"
                description="Assign Master Courses to colleges under the Courses module first."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">College &amp; Course</th>
                      <th className="px-4 py-3">Duration</th>
                      <th className="px-4 py-3">Year-Wise Breakdown</th>
                      <th className="px-4 py-3 text-right">Course Total</th>
                      <th className="px-4 py-3">Status</th>
                      {canWriteFee && <th className="px-4 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSummaryRows.map((o) => {
                      const isConfigured = o.yearFeeStructures.length > 0;
                      const fullTotal = o.yearFeeStructures.reduce(
                        (sum, yf) => sum + Number(yf.totalAmount),
                        0
                      );
                      return (
                        <tr key={o.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="info">{o.college.code}</Badge>
                              <span className="font-semibold text-slate-900 text-sm">{o.name}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">{o.college.name}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                            {o.effectiveDurationLabel}
                          </td>
                          <td className="px-4 py-3">
                            {isConfigured ? (
                              <div className="flex flex-wrap gap-1">
                                {o.yearFeeStructures.map((yf) => (
                                  <span
                                    key={yf.id}
                                    className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                                  >
                                    {yf.yearLabel}: {formatINR(yf.totalAmount)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400">No fee heads added yet</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">
                            {isConfigured ? formatINR(fullTotal) : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={isConfigured ? "success" : "warning"}>
                              {isConfigured ? "Configured" : "Not Configured"}
                            </Badge>
                          </td>
                          {canWriteFee && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <Button
                                size="sm"
                                variant={isConfigured ? "outline" : "default"}
                                onClick={() =>
                                  setBuilderCourse({
                                    id: o.id,
                                    name: o.name,
                                    code: o.code,
                                    collegeId: o.collegeId,
                                    durationMonths: o.durationMonths,
                                  })
                                }
                              >
                                <Layers className="h-3.5 w-3.5" />{" "}
                                {isConfigured ? "Edit" : "Setup"}
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: FEE HEADS MASTER */}
      {tab === "heads" && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <Select
              value={headCollegeFilter}
              onChange={(e) => setHeadCollegeFilter(e.target.value)}
              className="w-64"
            >
              <option value="">All Colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
            {canManageSync && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={seedStandardHeads}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Seed 10 Standard Heads
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingHead(null);
                    setHeadForm({
                      collegeId: headCollegeFilter || colleges[0]?.id || "",
                      name: "",
                      code: "",
                      frequency: "ANNUAL",
                      eligibilityScope: "ALL",
                      isActive: true,
                    });
                    setHeadModalOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Fee Head
                </Button>
              </div>
            )}
          </div>

          {loadingHeads ? (
            <TableSkeleton rows={6} cols={6} />
          ) : heads.length === 0 ? (
            <EmptyState
              title="No fee heads configured"
              description="Click Seed 10 Standard Heads to add Tuition, Registration, Eligibility, Library, Sports & more."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3">Fee Head Name</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">College</th>
                    <th className="px-4 py-3">Frequency</th>
                    <th className="px-4 py-3">Eligibility</th>
                    <th className="px-4 py-3">Status</th>
                    {isSuperAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {heads.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-semibold text-slate-900">{h.name}</td>
                      <td className="px-4 py-3 font-mono text-blue-700">{h.code}</td>
                      <td className="px-4 py-3"><Badge variant="info">{h.college.code}</Badge></td>
                      <td className="px-4 py-3">
                        <Badge variant={h.frequency === "ONE_TIME_YEAR_1" ? "warning" : "default"}>
                          {h.frequency === "ONE_TIME_YEAR_1"
                            ? "One-Time (Year 1)"
                            : h.frequency === "OPTIONAL"
                              ? "Optional"
                              : "Annual"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {h.eligibilityScope === "NON_KARNATAKA" ? "Non-Karnataka Only" : "All Students"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={h.isActive ? "success" : "muted"}>
                          {h.isActive ? "Active" : "Disabled"}
                        </Badge>
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingHead(h);
                                setHeadForm({
                                  collegeId: h.college.id,
                                  name: h.name,
                                  code: h.code,
                                  frequency: h.frequency,
                                  eligibilityScope: h.eligibilityScope,
                                  isActive: h.isActive,
                                });
                                setHeadModalOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50"
                              onClick={() => deleteFeeHead(h)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
      )}

      {/* TAB 3: CONCESSIONS & SAFE FEE ASSIGNMENT SYNC */}
      {tab === "sync" && canManageSync && (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Apply / Sync Fee Plan to Enrolled Students</CardTitle>
            <CardDescription>
              Safely assigns missing itemized year-wise fee heads to active students matching the selected College, Course, Session &amp; Year. Existing fee assignments and paid receipts are NEVER overwritten or deleted.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitSyncPlan} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <Label>College *</Label>
                  <Select
                    value={syncCollegeId}
                    onChange={(e) => setSyncCollegeId(e.target.value)}
                    required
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
                    value={syncCourseId}
                    onChange={(e) => setSyncCourseId(e.target.value)}
                    required
                  >
                    {offeringsForSyncCollege.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.code})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Academic Session *</Label>
                  <Select
                    value={syncSessionId}
                    onChange={(e) => setSyncSessionId(e.target.value)}
                    required
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} {s.isCurrent ? "(Current)" : ""}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Academic Year *</Label>
                  <Select value={syncYear} onChange={(e) => setSyncYear(e.target.value)} required>
                    {[1, 2, 3, 4, 5, 6].map((y) => (
                      <option key={y} value={String(y)}>
                        {y === 1 ? "1st Year" : y === 2 ? "2nd Year" : y === 3 ? "3rd Year" : `${y}th Year`}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Default Tuition Concession (INR, optional)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={syncDiscount}
                    onChange={(e) => setSyncDiscount(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Concession Reason (optional)</Label>
                  <Input
                    placeholder="e.g., Merit Scholarship"
                    value={syncReason}
                    onChange={(e) => setSyncReason(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={syncing}>
                  {syncing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Syncing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4" /> Sync Missing Fee Heads
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Year-Wise Fee Builder Modal */}
      <YearFeeBuilderModal
        course={builderCourse}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setBuilderCourse(null)}
        onSaved={loadOfferings}
      />

      {/* Add / Edit Fee Head Modal */}
      <Modal
        open={headModalOpen}
        onClose={() => setHeadModalOpen(false)}
        title={editingHead ? `Edit Fee Head — ${editingHead.name}` : "Add Fee Head"}
      >
        <form onSubmit={saveFeeHead} className="space-y-3.5">
          {!editingHead && (
            <div>
              <Label>College *</Label>
              <Select
                value={headForm.collegeId}
                onChange={(e) => setHeadForm({ ...headForm, collegeId: e.target.value })}
                required
              >
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Fee Head Name *</Label>
              <Input
                value={headForm.name}
                onChange={(e) => setHeadForm({ ...headForm, name: e.target.value })}
                placeholder="e.g. Clinical Posting Fee"
                required
              />
            </div>
            <div>
              <Label>Code *</Label>
              <Input
                value={headForm.code}
                onChange={(e) => setHeadForm({ ...headForm, code: e.target.value.toUpperCase() })}
                placeholder="e.g. CLINICAL"
                className="font-mono"
                required
              />
            </div>
            <div>
              <Label>Default Frequency *</Label>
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
                <option value="ONE_TIME_YEAR_1">One-Time (Year 1 Only)</option>
                <option value="OPTIONAL">Optional</option>
              </Select>
            </div>
            <div>
              <Label>Eligibility Scope</Label>
              <Select
                value={headForm.eligibilityScope}
                onChange={(e) =>
                  setHeadForm({
                    ...headForm,
                    eligibilityScope: e.target.value as "ALL" | "NON_KARNATAKA",
                  })
                }
              >
                <option value="ALL">All Students</option>
                <option value="NON_KARNATAKA">Non-Karnataka Only</option>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={headForm.isActive}
              onChange={(e) => setHeadForm({ ...headForm, isActive: e.target.checked })}
              className="h-4 w-4 rounded"
            />
            <span>Active</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setHeadModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingHead}>
              {savingHead ? "Saving..." : editingHead ? "Save Changes" : "Create Fee Head"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Duplicate to Session Modal (Super Admin Only) */}
      {isSuperAdmin && (
        <Modal
          open={Boolean(dupTargetCourse)}
          onClose={() => setDupTargetCourse(null)}
          title="Duplicate Fee Plan to Another Session"
        >
          {dupTargetCourse && (
            <form onSubmit={submitDuplicate} className="space-y-4">
              <p className="text-xs text-slate-600">
                Copy all saved year-wise fee structures for <strong>{dupTargetCourse.name}</strong> ({dupTargetCourse.college.code}) to another academic session.
              </p>
              <div>
                <Label>Source Session *</Label>
                <Select value={dupSourceSession} onChange={(e) => setDupSourceSession(e.target.value)} required>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Target Session *</Label>
                <Select value={dupTargetSession} onChange={(e) => setDupTargetSession(e.target.value)} required>
                  <option value="">Select target session...</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </Select>
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={dupOverwrite}
                  onChange={(e) => setDupOverwrite(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                <span>Overwrite existing plans in target session</span>
              </label>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDupTargetCourse(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={duplicating}>
                  {duplicating ? "Duplicating..." : "Duplicate Fee Plan"}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
