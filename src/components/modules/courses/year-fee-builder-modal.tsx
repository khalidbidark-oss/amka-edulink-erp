"use client";

import * as React from "react";
import {
  Copy,
  Layers,
  Loader2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { formatINR } from "@/lib/utils";
import type { FeeHeadFrequency } from "@prisma/client";

interface FeeHeadOption {
  id: string;
  name: string;
  code: string;
  frequency: FeeHeadFrequency;
  eligibilityScope: string;
  sortOrder: number;
}

interface YearFeeItemDraft {
  feeHeadId: string;
  headName: string;
  headCode: string;
  amount: string;
  frequency: FeeHeadFrequency;
  isOptional: boolean;
  eligibilityScope: "ALL" | "NON_KARNATAKA";
}

interface YearStructureData {
  id: string;
  yearNumber: number;
  yearLabel: string;
  channel?: "COLLEGE_DIRECT" | "AMKA_DIRECT";
  totalAmount: string;
  notes: string | null;
  sessionId: string;
  items: Array<{
    id: string;
    feeHeadId: string;
    headName: string;
    headCode: string;
    amount: string;
    frequency: FeeHeadFrequency;
    isOptional: boolean;
    eligibilityScope: string;
    sortOrder: number;
  }>;
}

interface SessionOpt {
  id: string;
  label: string;
  collegeId: string | null;
  isCurrent?: boolean;
}

function yearLabelOf(n: number): string {
  if (n === 1) return "1st Year";
  if (n === 2) return "2nd Year";
  if (n === 3) return "3rd Year";
  return `${n}th Year`;
}

export function YearFeeBuilderModal({
  course,
  isSuperAdmin,
  onClose,
  onSaved,
}: {
  course: {
    id: string;
    name: string;
    code: string;
    collegeId: string;
    durationMonths: number;
  } | null;
  isSuperAdmin: boolean;
  onClose: () => void;
  onSaved?: () => Promise<void>;
}) {
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [copying, setCopying] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const [sessions, setSessions] = React.useState<SessionOpt[]>([]);
  const [sessionId, setSessionId] = React.useState("");
  const [channel, setChannel] = React.useState<"COLLEGE_DIRECT" | "AMKA_DIRECT">("COLLEGE_DIRECT");
  const [feeHeads, setFeeHeads] = React.useState<FeeHeadOption[]>([]);
  const [structures, setStructures] = React.useState<YearStructureData[]>([]);
  const [yearNumbers, setYearNumbers] = React.useState<number[]>([1, 2, 3, 4]);
  const [activeYear, setActiveYear] = React.useState(1);

  const [rows, setRows] = React.useState<YearFeeItemDraft[]>([]);
  const [notes, setNotes] = React.useState("");

  // Quick custom head creator
  const [addingCustom, setAddingCustom] = React.useState(false);
  const [customHead, setCustomHead] = React.useState({
    name: "",
    code: "",
    frequency: "ANNUAL" as FeeHeadFrequency,
    eligibilityScope: "ALL" as "ALL" | "NON_KARNATAKA",
  });

  const loadData = React.useCallback(
    async (selectedSession?: string) => {
      if (!course) return;
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          courseId: course.id,
          ...(selectedSession ? { sessionId: selectedSession } : {}),
        });
        const res = await fetch(`/api/fee-structures/year-wise?${qs}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          toast.error(json.error || "Failed to load year-wise fee structures.");
          return;
        }
        const loadedSessions: SessionOpt[] = json.sessions ?? [];
        setSessions(loadedSessions);
        const effSession =
          selectedSession ||
          loadedSessions.find((s) => s.isCurrent)?.id ||
          loadedSessions[0]?.id ||
          "";
        if (!selectedSession && effSession) setSessionId(effSession);

        setFeeHeads(json.feeHeads ?? []);
        const structs: YearStructureData[] = (json.structures ?? []).filter(
          (s: YearStructureData) => !effSession || s.sessionId === effSession
        );
        setStructures(structs);

        const defaultYrs = Math.max(1, Number(json.defaultYears || 4));
        const maxSavedYr = structs.reduce((m, s) => Math.max(m, s.yearNumber), 0);
        const count = Math.max(defaultYrs, maxSavedYr);
        setYearNumbers(Array.from({ length: count }, (_, idx) => idx + 1));
      } catch {
        toast.error("Network error while loading fee structures.");
      } finally {
        setLoading(false);
      }
    },
    [course]
  );

  React.useEffect(() => {
    if (!course) return;
    setActiveYear(1);
    setSessionId("");
    loadData();
  }, [course, loadData]);

  // Populate draft rows when activeYear, channel, structures, or feeHeads change
  React.useEffect(() => {
    if (!course) return;
    const found = structures.find(
      (s) =>
        s.yearNumber === activeYear &&
        (s.channel || "COLLEGE_DIRECT") === channel &&
        (!sessionId || s.sessionId === sessionId)
    );
    if (found && found.items.length > 0) {
      setRows(
        found.items.map((item) => ({
          feeHeadId: item.feeHeadId,
          headName: item.headName,
          headCode: item.headCode,
          amount: String(Number(item.amount)),
          frequency: item.frequency,
          isOptional: item.isOptional,
          eligibilityScope:
            item.eligibilityScope === "NON_KARNATAKA" ? "NON_KARNATAKA" : "ALL",
        }))
      );
      setNotes(found.notes ?? "");
    } else {
      setRows([]);
      setNotes("");
    }
  }, [course, activeYear, channel, structures, sessionId]);

  const activeStructure = structures.find(
    (s) => s.yearNumber === activeYear && (!sessionId || s.sessionId === sessionId)
  );

  const yearTotal = React.useMemo(
    () =>
      Math.round(
        rows.reduce((s, r) => s + Math.max(0, Number(r.amount) || 0), 0) * 100
      ) / 100,
    [rows]
  );

  const remainingYears = yearNumbers.filter((y) => y > activeYear);

  function loadRecommendedDefaults(yearNum: number) {
    const picked = feeHeads.filter((h) => {
      if (yearNum === 1) {
        return ["TUITION", "UNIV_REG", "ELIGIBILITY", "LIBRARY", "SPORTS", "ID_UNIFORM"].includes(
          h.code
        );
      }
      return h.frequency === "ANNUAL" && ["TUITION", "LIBRARY", "SPORTS", "LAB_CLINICAL"].includes(h.code);
    });
    if (picked.length === 0) {
      toast.info("No matching standard heads found. Add rows manually below.");
      return;
    }
    setRows(
      picked.map((h) => ({
        feeHeadId: h.id,
        headName: h.name,
        headCode: h.code,
        amount: "",
        frequency: h.frequency,
        isOptional: h.frequency === "OPTIONAL",
        eligibilityScope:
          h.eligibilityScope === "NON_KARNATAKA" ? "NON_KARNATAKA" : "ALL",
      }))
    );
    toast.success(`Loaded ${picked.length} recommended heads for ${yearLabelOf(yearNum)}. Enter INR amounts and click Save.`);
  }

  function addRow() {
    const usedIds = new Set(rows.map((r) => r.feeHeadId));
    const nextHead = feeHeads.find((h) => !usedIds.has(h.id)) ?? feeHeads[0];
    if (!nextHead) {
      toast.error("Please add a fee head first.");
      return;
    }
    setRows((prev) => [
      ...prev,
      {
        feeHeadId: nextHead.id,
        headName: nextHead.name,
        headCode: nextHead.code,
        amount: "",
        frequency: nextHead.frequency,
        isOptional: nextHead.frequency === "OPTIONAL",
        eligibilityScope:
          nextHead.eligibilityScope === "NON_KARNATAKA" ? "NON_KARNATAKA" : "ALL",
      },
    ]);
  }

  async function handleCreateCustomHead(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    if (!customHead.name.trim() || !customHead.code.trim()) {
      toast.error("Enter both head name and short code.");
      return;
    }
    try {
      const res = await fetch("/api/fees/heads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: course.collegeId,
          name: customHead.name.trim(),
          code: customHead.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_"),
          frequency: customHead.frequency,
          eligibilityScope: customHead.eligibilityScope,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create fee head.");
        return;
      }
      const created: FeeHeadOption = json.data;
      setFeeHeads((prev) => [...prev, created]);
      setRows((prev) => [
        ...prev,
        {
          feeHeadId: created.id,
          headName: created.name,
          headCode: created.code,
          amount: "",
          frequency: created.frequency,
          isOptional: created.frequency === "OPTIONAL",
          eligibilityScope:
            created.eligibilityScope === "NON_KARNATAKA" ? "NON_KARNATAKA" : "ALL",
        },
      ]);
      setCustomHead({ name: "", code: "", frequency: "ANNUAL", eligibilityScope: "ALL" });
      setAddingCustom(false);
      toast.success(`Added "${created.name}" to Fee Heads Master & this year.`);
    } catch {
      toast.error("Network error creating fee head.");
    }
  }

  async function handleSaveYear() {
    if (!course) return;
    if (!sessionId) {
      toast.error("Please select an Academic Session first.");
      return;
    }
    const itemsPayload = rows
      .filter((r) => r.feeHeadId && (Number(r.amount) || 0) > 0)
      .map((r, idx) => ({
        feeHeadId: r.feeHeadId,
        amount: Number(r.amount),
        frequency: r.frequency,
        isOptional: r.isOptional,
        eligibilityScope: r.eligibilityScope,
        sortOrder: idx + 1,
      }));
    if (itemsPayload.length === 0) {
      toast.error("Enter an amount greater than ₹0 for at least one fee head.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/fee-structures/year-wise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: course.collegeId,
          courseId: course.id,
          sessionId,
          yearNumber: activeYear,
          channel,
          notes: notes.trim() || undefined,
          items: itemsPayload,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save fee structure.");
        return;
      }
      toast.success(json.message || `${yearLabelOf(activeYear)} fees saved!`);
      await loadData(sessionId);
      if (onSaved) await onSaved();
    } catch {
      toast.error("Network error saving fee structure.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyToRemainingYears() {
    if (!course || !sessionId || remainingYears.length === 0) return;
    if (!activeStructure) {
      toast.error(`Please click "Save ${yearLabelOf(activeYear)} Fees" first before copying.`);
      return;
    }
    setCopying(true);
    try {
      const res = await fetch("/api/fee-structures/year-wise/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          sessionId,
          sourceYear: activeYear,
          targetYears: remainingYears,
          excludeOneTime: activeYear === 1,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Copy failed.");
        return;
      }
      toast.success(json.message);
      await loadData(sessionId);
      if (onSaved) await onSaved();
    } catch {
      toast.error("Network error copying fees.");
    } finally {
      setCopying(false);
    }
  }

  async function handleDeleteYear() {
    if (!activeStructure) return;
    if (!confirm(`Delete ${activeStructure.yearLabel} fee structure template?`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/fee-structures/year-wise/${activeStructure.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Delete failed.");
        return;
      }
      toast.success(json.message || "Deleted.");
      await loadData(sessionId);
      if (onSaved) await onSaved();
    } catch {
      toast.error("Network error deleting fee structure.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      open={Boolean(course)}
      onClose={onClose}
      title={course ? `Year-Wise Itemized Fees — ${course.name}` : "Year-Wise Fees"}
      description="Set 1st Year with one-time Registration & Eligibility fees, set 2nd Year recurring fees, then copy to 3rd & 4th Year in 1 click."
      size="xl"
    >
      {course && (
        <div className="space-y-4">
          {/* Session Picker */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex-1 max-w-xs">
              <Label>Academic Session</Label>
              <Select
                value={sessionId}
                onChange={(e) => {
                  const next = e.target.value;
                  setSessionId(next);
                  loadData(next);
                }}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {!s.collegeId ? " (Global)" : ""}
                    {s.isCurrent ? " — Current" : ""}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex-1 max-w-xs">
              <Label>Fee Channel (SSOT Waterfall)</Label>
              <Select
                value={channel}
                onChange={(e) => setChannel(e.target.value as "COLLEGE_DIRECT" | "AMKA_DIRECT")}
              >
                <option value="COLLEGE_DIRECT">College Direct (Base Rate)</option>
                <option value="AMKA_DIRECT">AMKA EduLink Direct (Optional)</option>
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>Course Code: <strong className="font-mono">{course.code}</strong></span>
              <span>·</span>
              <span>Duration: <strong>{course.durationMonths} months</strong></span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={yearNumbers.length >= 6}
                onClick={() => {
                  const next = yearNumbers.length + 1;
                  setYearNumbers((prev) => [...prev, next]);
                  setActiveYear(next);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Year
              </Button>
            </div>
          </div>

          {/* Year Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {yearNumbers.map((y) => {
              const savedStruct = structures.find(
                (s) => s.yearNumber === y && (!sessionId || s.sessionId === sessionId)
              );
              const isActive = y === activeYear;
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => setActiveYear(y)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-2 ${
                    isActive
                      ? "bg-blue-900 text-white border-blue-900 shadow-sm"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <span>{yearLabelOf(y)}</span>
                  {savedStruct ? (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive ? "bg-blue-700 text-blue-50" : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {formatINR(savedStruct.totalAmount)}
                    </span>
                  ) : (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        isActive ? "bg-blue-800 text-blue-200" : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      Not set
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading fee heads &amp; templates...
            </div>
          ) : (
            <div className="space-y-3">
              {/* Action bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={addRow}>
                    <Plus className="h-3.5 w-3.5" /> Add Fee Head Row
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => loadRecommendedDefaults(activeYear)}
                  >
                    <Layers className="h-3.5 w-3.5" /> Load {yearLabelOf(activeYear)} Defaults
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setAddingCustom((v) => !v)}
                  >
                    + Custom Head
                  </Button>
                </div>

                {remainingYears.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={copying || !activeStructure}
                    onClick={handleCopyToRemainingYears}
                  >
                    {copying ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy {yearLabelOf(activeYear)} to{" "}
                    {remainingYears.map(yearLabelOf).join(" & ")}
                  </Button>
                )}
              </div>

              {addingCustom && (
                <form
                  onSubmit={handleCreateCustomHead}
                  className="grid grid-cols-1 sm:grid-cols-5 gap-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 text-xs"
                >
                  <Input
                    placeholder="Custom Head Name *"
                    value={customHead.name}
                    onChange={(e) =>
                      setCustomHead({
                        ...customHead,
                        name: e.target.value,
                        code: e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]+/g, "_")
                          .slice(0, 18),
                      })
                    }
                    className="sm:col-span-2 bg-white h-8"
                  />
                  <Input
                    placeholder="CODE *"
                    value={customHead.code}
                    onChange={(e) => setCustomHead({ ...customHead, code: e.target.value.toUpperCase() })}
                    className="bg-white h-8 font-mono"
                  />
                  <Select
                    value={customHead.frequency}
                    onChange={(e) =>
                      setCustomHead({
                        ...customHead,
                        frequency: e.target.value as FeeHeadFrequency,
                      })
                    }
                    className="bg-white h-8"
                  >
                    <option value="ANNUAL">Annual</option>
                    <option value="ONE_TIME_YEAR_1">1st Year Only</option>
                    <option value="OPTIONAL">Optional</option>
                  </Select>
                  <Button type="submit" size="sm" className="h-8">
                    Create &amp; Add
                  </Button>
                </form>
              )}

              {/* Fee Head Rows */}
              {rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center text-xs text-slate-600 space-y-2">
                  <p>No fee heads configured for <strong>{yearLabelOf(activeYear)}</strong> yet.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => loadRecommendedDefaults(activeYear)}
                  >
                    Load Recommended {yearLabelOf(activeYear)} Heads
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Fee Head</th>
                        <th className="px-3 py-2 font-semibold w-36">Amount (INR)</th>
                        <th className="px-3 py-2 font-semibold w-40">Frequency</th>
                        <th className="px-3 py-2 font-semibold w-44">Applicability</th>
                        <th className="px-3 py-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row, idx) => (
                        <tr key={`${row.feeHeadId}-${idx}`}>
                          <td className="px-3 py-2">
                            <Select
                              value={row.feeHeadId}
                              onChange={(e) => {
                                const h = feeHeads.find((x) => x.id === e.target.value);
                                if (!h) return;
                                setRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          feeHeadId: h.id,
                                          headName: h.name,
                                          headCode: h.code,
                                          frequency: h.frequency,
                                          eligibilityScope:
                                            h.eligibilityScope === "NON_KARNATAKA"
                                              ? "NON_KARNATAKA"
                                              : "ALL",
                                        }
                                      : r
                                  )
                                );
                              }}
                              className="h-8 text-xs"
                            >
                              {feeHeads.map((h) => (
                                <option key={h.id} value={h.id}>
                                  {h.name} ({h.code})
                                </option>
                              ))}
                            </Select>
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="0"
                              value={row.amount}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, amount: e.target.value } : r
                                  )
                                )
                              }
                              className="h-8 text-xs font-semibold tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Select
                              value={row.frequency}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          frequency: e.target.value as FeeHeadFrequency,
                                          isOptional: e.target.value === "OPTIONAL",
                                        }
                                      : r
                                  )
                                )
                              }
                              className="h-8 text-xs"
                            >
                              <option value="ANNUAL">Annual (Every Yr)</option>
                              <option value="ONE_TIME_YEAR_1">1st Year Only</option>
                              <option value="OPTIONAL">Optional</option>
                            </Select>
                          </td>
                          <td className="px-3 py-2">
                            <Select
                              value={row.eligibilityScope}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          eligibilityScope: e.target.value as
                                            | "ALL"
                                            | "NON_KARNATAKA",
                                        }
                                      : r
                                  )
                                )
                              }
                              className="h-8 text-xs"
                            >
                              <option value="ALL">All Students</option>
                              <option value="NON_KARNATAKA">
                                Non-Karnataka Only
                              </option>
                            </Select>
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setRows((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                              title="Remove row"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <Label>Notes (optional)</Label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Includes University Registration & Eligibility for 1st Year"
                />
              </div>

              {/* Total Strip + Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-900 text-white px-4 py-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-slate-300">
                    {yearLabelOf(activeYear)} Total (Auto-Calculated)
                  </p>
                  <p className="text-xl font-bold tabular-nums">
                    {formatINR(yearTotal)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeStructure && (
                    <Badge variant="success">Saved ({activeStructure.items.length} heads)</Badge>
                  )}
                  {isSuperAdmin && activeStructure && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleting}
                      onClick={handleDeleteYear}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  )}
                  <Button
                    type="button"
                    disabled={saving || rows.length === 0}
                    onClick={handleSaveYear}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" /> Save {yearLabelOf(activeYear)} Fees
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
