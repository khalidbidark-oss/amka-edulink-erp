"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  CheckSquare,
  Download,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, TableSkeleton } from "@/components/states/states";
import {
  PROGRAM_LEVEL_LABELS,
  STANDARD_COURSE_DEPARTMENTS,
  buildDurationLabel,
} from "@/lib/course-duration";
import type { CourseLevel } from "@prisma/client";

type TabKey = "master" | "assign" | "matrix";

interface CollegeOpt {
  id: string;
  name: string;
  code: string;
  university: { name: string; code: string };
}

interface MasterCourseRow {
  id: string;
  name: string;
  code: string;
  department: string;
  level: CourseLevel;
  durationYears: number;
  durationMonthsExtra: number;
  totalMonths: number;
  durationLabel: string;
  durationNote: string | null;
  eligibility: string;
  description: string | null;
  isActive: boolean;
  _count: { collegeOfferings: number };
}

interface ChecklistRow {
  masterCourseId: string;
  name: string;
  code: string;
  department: string;
  level: CourseLevel;
  defaultDurationYears: number;
  defaultDurationMonthsExtra: number;
  defaultTotalMonths: number;
  defaultDurationLabel: string;
  durationNote: string | null;
  masterIsActive: boolean;
  assigned: boolean;
  courseId: string | null;
  totalSeats: number;
  filledSeats: number;
  customDurationYears: number | null;
  customDurationMonthsExtra: number | null;
  customDurationLabel: string | null;
  affiliationCourseCode: string;
  isActive: boolean;
  admissionsOpen: boolean;
  linkedRecords: number;
  studentsCount: number;
}

interface OfferingRow {
  id: string;
  collegeId: string;
  name: string;
  code: string;
  level: CourseLevel;
  department: string;
  durationMonths: number;
  effectiveDurationLabel: string;
  effectiveYears: number;
  totalSeats: number;
  filledSeats: number;
  isActive: boolean;
  admissionsOpen: boolean;
  college: { id: string; name: string; code: string };
  university: { name: string; code: string };
  yearFeeStructures: Array<{
    id: string;
    yearNumber: number;
    yearLabel: string;
    totalAmount: string;
    session: { label: string };
  }>;
  _count: { students: number; applications: number };
}

export function CoursesHubClient({
  isSuperAdmin,
  canWriteCourse,
  canReadFeeStructure,
  canExport,
  colleges,
  initialTab,
  initialCollegeId,
}: {
  isSuperAdmin: boolean;
  canWriteCourse: boolean;
  canReadFeeStructure: boolean;
  canExport: boolean;
  colleges: CollegeOpt[];
  initialTab: TabKey;
  initialCollegeId: string;
}) {
  const [tab, setTab] = React.useState<TabKey>(initialTab);

  // Tab 1: Master Course Catalog
  const [masters, setMasters] = React.useState<MasterCourseRow[]>([]);
  const [masterSearch, setMasterSearch] = React.useState("");
  const [masterLevel, setMasterLevel] = React.useState("");
  const [loadingMasters, setLoadingMasters] = React.useState(true);
  const [masterModalOpen, setMasterModalOpen] = React.useState(false);
  const [editingMaster, setEditingMaster] = React.useState<MasterCourseRow | null>(null);
  const [savingMaster, setSavingMaster] = React.useState(false);
  const [customDept, setCustomDept] = React.useState("");
  const [masterForm, setMasterForm] = React.useState({
    name: "",
    code: "",
    department: "Nursing",
    level: "UG" as CourseLevel,
    durationYears: 4,
    durationMonthsExtra: 0,
    durationNote: "",
    eligibility: "10+2 / PUC with PCB (50% marks)",
    description: "",
    isActive: true,
  });

  // Tab 2: Assign Courses to College (Tick-Mark Checklist)
  const [selectedCollegeId, setSelectedCollegeId] = React.useState(
    initialCollegeId || colleges[0]?.id || ""
  );
  const [checklist, setChecklist] = React.useState<ChecklistRow[]>([]);
  const [assignSearch, setAssignSearch] = React.useState("");
  const [assignFilter, setAssignFilter] = React.useState<
    "ALL" | "UG" | "PG" | "DIPLOMA" | "ASSIGNED"
  >("ALL");
  const [loadingChecklist, setLoadingChecklist] = React.useState(false);
  const [savingAssign, setSavingAssign] = React.useState(false);

  // Tab 3: College-Wise Course & Seat Matrix (Purely Academic)
  const [offerings, setOfferings] = React.useState<OfferingRow[]>([]);
  const [matrixCollegeFilter, setMatrixCollegeFilter] = React.useState("");
  const [matrixCourseSearch, setMatrixCourseSearch] = React.useState("");
  const [loadingOfferings, setLoadingOfferings] = React.useState(false);
  const [masterFormError, setMasterFormError] = React.useState<string | null>(null);

  const loadMasters = React.useCallback(async () => {
    setLoadingMasters(true);
    try {
      const qs = new URLSearchParams({
        ...(masterSearch ? { search: masterSearch } : {}),
        ...(masterLevel ? { level: masterLevel } : {}),
      });
      const res = await fetch(`/api/master-courses?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setMasters(json.data ?? []);
      else toast.error(json.error || "Failed to load master courses.");
    } finally {
      setLoadingMasters(false);
    }
  }, [masterSearch, masterLevel]);

  const loadChecklist = React.useCallback(async (colId: string) => {
    if (!colId) return;
    setLoadingChecklist(true);
    try {
      const res = await fetch(`/api/college-courses?collegeId=${colId}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) setChecklist(json.checklist ?? []);
      else toast.error(json.error || "Failed to load college course checklist.");
    } finally {
      setLoadingChecklist(false);
    }
  }, []);

  const loadOfferings = React.useCallback(async () => {
    setLoadingOfferings(true);
    try {
      const qs = new URLSearchParams({
        overview: "true",
        ...(matrixCollegeFilter ? { collegeId: matrixCollegeFilter } : {}),
      });
      const res = await fetch(`/api/college-courses?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setOfferings(json.data ?? []);
      else toast.error(json.error || "Failed to load college course matrix.");
    } finally {
      setLoadingOfferings(false);
    }
  }, [matrixCollegeFilter]);

  React.useEffect(() => {
    if (tab === "master") {
      const t = setTimeout(loadMasters, 150);
      return () => clearTimeout(t);
    }
    if (tab === "assign" && selectedCollegeId) {
      loadChecklist(selectedCollegeId);
    }
    if (tab === "matrix") {
      loadOfferings();
    }
  }, [tab, loadMasters, loadChecklist, loadOfferings, selectedCollegeId]);

  function openCreateMaster() {
    setEditingMaster(null);
    setCustomDept("");
    setMasterFormError(null);
    setMasterForm({
      name: "",
      code: "",
      department: "Nursing",
      level: "UG",
      durationYears: 4,
      durationMonthsExtra: 0,
      durationNote: "",
      eligibility: "10+2 / PUC Pass with PCB (50% Marks)",
      description: "",
      isActive: true,
    });
    setMasterModalOpen(true);
  }

  function openEditMaster(mc: MasterCourseRow) {
    const isStandard = STANDARD_COURSE_DEPARTMENTS.includes(mc.department);
    setEditingMaster(mc);
    setCustomDept(isStandard ? "" : mc.department);
    setMasterFormError(null);
    setMasterForm({
      name: mc.name,
      code: mc.code,
      department: isStandard ? mc.department : "Other (Custom)",
      level: mc.level,
      durationYears: mc.durationYears,
      durationMonthsExtra: mc.durationMonthsExtra,
      durationNote: mc.durationNote ?? "",
      eligibility: mc.eligibility,
      description: mc.description ?? "",
      isActive: mc.isActive,
    });
    setMasterModalOpen(true);
  }

  async function saveMasterCourse(e: React.FormEvent) {
    e.preventDefault();
    const dept =
      masterForm.department === "Other (Custom)"
        ? customDept.trim()
        : masterForm.department;
    if (!dept) {
      toast.error("Please enter a custom department name.");
      return;
    }
    if (masterForm.durationYears * 12 + masterForm.durationMonthsExtra < 1) {
      toast.error("Course duration must be at least 1 month.");
      return;
    }
    setSavingMaster(true);
    setMasterFormError(null);
    try {
      const url = editingMaster
        ? `/api/master-courses/${editingMaster.id}`
        : "/api/master-courses";
      const method = editingMaster ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...masterForm,
          department: dept,
          code: masterForm.code.trim().toUpperCase(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not save Master Course.";
        setMasterFormError(msg);
        toast.error(msg);
        return;
      }
      toast.success(json.message || "Master Course saved!");
      setMasterModalOpen(false);
      await loadMasters();
    } catch {
      toast.error("Network error saving Master Course.");
    } finally {
      setSavingMaster(false);
    }
  }

  async function deleteMasterCourse(mc: MasterCourseRow) {
    if (mc._count.collegeOfferings > 0) {
      toast.error(
        `Cannot delete "${mc.name}" — it is assigned to ${mc._count.collegeOfferings} college(s). Untick it from those colleges first.`
      );
      return;
    }
    if (!confirm(`Delete "${mc.name}" (${mc.code}) from the Master Course Catalog?`)) return;
    const res = await fetch(`/api/master-courses/${mc.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Delete failed.");
      return;
    }
    toast.success(json.message || "Deleted.");
    await loadMasters();
  }

  async function saveCollegeAssignments() {
    if (!selectedCollegeId) return;
    setSavingAssign(true);
    try {
      const res = await fetch("/api/college-courses/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: selectedCollegeId,
          items: checklist.map((c) => ({
            masterCourseId: c.masterCourseId,
            assigned: c.assigned,
            totalSeats: Math.max(1, Number(c.totalSeats) || 60),
            customDurationYears: c.customDurationYears,
            customDurationMonthsExtra: c.customDurationMonthsExtra,
            affiliationCourseCode: c.affiliationCourseCode || "",
            isActive: c.isActive,
            admissionsOpen: c.admissionsOpen,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save college course assignments.");
        return;
      }
      toast.success(json.message || "College courses saved!");
      await loadChecklist(selectedCollegeId);
      await loadMasters();
    } catch {
      toast.error("Network error saving assignments.");
    } finally {
      setSavingAssign(false);
    }
  }

  const filteredChecklist = React.useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return checklist.filter((row) => {
      if (assignFilter === "ASSIGNED" && !row.assigned) return false;
      if (
        (assignFilter === "UG" || assignFilter === "PG" || assignFilter === "DIPLOMA") &&
        row.level !== assignFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.code.toLowerCase().includes(q) ||
        row.department.toLowerCase().includes(q)
      );
    });
  }, [checklist, assignSearch, assignFilter]);

  const filteredOfferings = React.useMemo(() => {
    const q = matrixCourseSearch.trim().toLowerCase();
    if (!q) return offerings;
    return offerings.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q) ||
        o.college.name.toLowerCase().includes(q)
    );
  }, [offerings, matrixCourseSearch]);

  const selectedCollege = colleges.find((c) => c.id === selectedCollegeId);
  const selectedCoursesCount = checklist.filter((c) => c.assigned).length;
  const previewDurationLabel = buildDurationLabel(
    masterForm.durationYears,
    masterForm.durationMonthsExtra,
    masterForm.durationNote
  );
  const previewTotalMonths =
    masterForm.durationYears * 12 + masterForm.durationMonthsExtra;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Courses
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Purely academic Master Course Catalog, tick-mark College assignment, and College-wise Seat Matrix.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href="/api/exports/courses">
              <Button variant="outline">
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          )}
          {isSuperAdmin && tab === "master" && (
            <Button onClick={openCreateMaster}>
              <Plus className="h-4 w-4" /> Add Master Course
            </Button>
          )}
        </div>
      </div>

      {/* 3-Tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("master")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
            tab === "master"
              ? "bg-blue-900 text-white border-blue-900 shadow-sm"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" /> 1. Master Course Catalog ({masters.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("assign")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
            tab === "assign"
              ? "bg-blue-900 text-white border-blue-900 shadow-sm"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <CheckSquare className="h-3.5 w-3.5" /> 2. Assign Courses to College
        </button>
        <button
          type="button"
          onClick={() => setTab("matrix")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
            tab === "matrix"
              ? "bg-blue-900 text-white border-blue-900 shadow-sm"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" /> 3. College-Wise Course &amp; Seat Matrix
        </button>
      </div>

      {/* TAB 1: MASTER COURSE CATALOG */}
      {tab === "master" && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] max-w-sm flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Search course name, code, department..."
                  value={masterSearch}
                  onChange={(e) => setMasterSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select
                value={masterLevel}
                onChange={(e) => setMasterLevel(e.target.value)}
                className="w-44"
              >
                <option value="">All Levels</option>
                <option value="UG">Bachelor&apos;s / UG</option>
                <option value="PG">Master&apos;s / PG</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="CERTIFICATE">Certificate</option>
              </Select>
            </div>
            {isSuperAdmin && (
              <Button size="sm" onClick={openCreateMaster}>
                <Plus className="h-3.5 w-3.5" /> Add Master Course
              </Button>
            )}
          </div>

          {loadingMasters ? (
            <TableSkeleton rows={5} cols={6} />
          ) : masters.length === 0 ? (
            <EmptyState
              title="No master courses yet"
              description="Add reusable courses once here (no college needed), then tick-assign them to colleges."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 font-medium">Course Name &amp; Code</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Program Level</th>
                    <th className="px-4 py-3 font-medium">Duration</th>
                    <th className="px-4 py-3 font-medium">Assigned Colleges</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isSuperAdmin && (
                      <th className="px-5 py-3 font-medium text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {masters.map((mc) => (
                    <tr key={mc.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900 text-sm">{mc.name}</p>
                        <p className="font-mono text-[11px] text-blue-700">{mc.code}</p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{mc.department}</td>
                      <td className="px-4 py-3.5">
                        <Badge variant={mc.level === "PG" ? "info" : "default"}>
                          {PROGRAM_LEVEL_LABELS[mc.level]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{mc.durationLabel}</p>
                        <p className="text-[11px] text-slate-400">
                          {mc.totalMonths} months
                          {mc.durationNote ? ` · ${mc.durationNote}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={mc._count.collegeOfferings > 0 ? "success" : "muted"}>
                          {mc._count.collegeOfferings} College{mc._count.collegeOfferings === 1 ? "" : "s"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={mc.isActive ? "success" : "danger"}>
                          {mc.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      {isSuperAdmin && (
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditMaster(mc)}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Delete Master Course"
                              className="text-red-600 hover:bg-red-50"
                              onClick={() => deleteMasterCourse(mc)}
                            >
                              <Trash2 className="h-4 w-4" />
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

      {/* TAB 2: ASSIGN COURSES TO COLLEGE (TICK-MARK CHECKLIST) */}
      {tab === "assign" && (
        <div className="space-y-4 pb-20">
          <Card className="p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div className="md:col-span-2">
                <Label>Step 1 — Select Affiliated College *</Label>
                <Select
                  value={selectedCollegeId}
                  onChange={(e) => setSelectedCollegeId(e.target.value)}
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code}) — {c.university.code}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Filter courses..."
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { k: "ALL", label: "All Courses" },
                  { k: "ASSIGNED", label: `Assigned Only (${selectedCoursesCount})` },
                  { k: "UG", label: "Bachelor's / UG" },
                  { k: "PG", label: "Master's / PG" },
                  { k: "DIPLOMA", label: "Diploma" },
                ] as const
              ).map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => setAssignFilter(f.k)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
                    assignFilter === f.k
                      ? "bg-blue-100 text-blue-900 border-blue-300"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </Card>

          <Card>
            {loadingChecklist ? (
              <TableSkeleton rows={6} cols={5} />
            ) : filteredChecklist.length === 0 ? (
              <EmptyState
                title="No matching courses"
                description="Add Master Courses in Tab 1 or adjust your filter."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="pl-4 pr-2 py-3 w-10">Pick</th>
                      <th className="px-3 py-3">Course / Default Duration</th>
                      <th className="px-3 py-3 w-28">Intake Seats *</th>
                      <th className="px-3 py-3 w-52">Custom Duration Override</th>
                      <th className="px-3 py-3 w-36">Admissions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredChecklist.map((row) => {
                      const updateRow = (patch: Partial<ChecklistRow>) => {
                        setChecklist((prev) =>
                          prev.map((r) =>
                            r.masterCourseId === row.masterCourseId ? { ...r, ...patch } : r
                          )
                        );
                      };
                      return (
                        <tr
                          key={row.masterCourseId}
                          className={row.assigned ? "bg-blue-50/30" : "hover:bg-slate-50/60"}
                        >
                          <td className="pl-4 pr-2 py-3 align-top">
                            <input
                              type="checkbox"
                              checked={row.assigned}
                              disabled={!canWriteCourse}
                              onChange={(e) => updateRow({ assigned: e.target.checked })}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 cursor-pointer mt-1"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-900 text-sm">{row.name}</span>
                              <Badge variant={row.level === "PG" ? "info" : "default"}>
                                {PROGRAM_LEVEL_LABELS[row.level]}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              <span className="font-mono">{row.code}</span> · {row.department} · Default:{" "}
                              <strong>{row.defaultDurationLabel}</strong>
                            </p>
                            {!row.assigned && row.linkedRecords > 0 && (
                              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                                <AlertTriangle className="h-3.5 w-3.5" /> Has {row.studentsCount} student(s) / linked records — unticking will keep data safe &amp; mark Inactive.
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top">
                            <Input
                              type="number"
                              min={1}
                              max={2000}
                              disabled={!row.assigned || !canWriteCourse}
                              value={row.totalSeats}
                              onChange={(e) => updateRow({ totalSeats: Number(e.target.value) })}
                              className="h-8 text-xs font-semibold tabular-nums"
                            />
                            {row.assigned && row.filledSeats > 0 && (
                              <p className="text-[10px] text-slate-500 mt-0.5">{row.filledSeats} filled</p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top">
                            {row.assigned ? (
                              <div className="flex items-center gap-1.5">
                                <Input
                                  type="number"
                                  min={0}
                                  max={6}
                                  placeholder={`${row.defaultDurationYears}y`}
                                  value={row.customDurationYears ?? ""}
                                  onChange={(e) =>
                                    updateRow({
                                      customDurationYears:
                                        e.target.value === "" ? null : Number(e.target.value),
                                    })
                                  }
                                  className="h-8 w-16 text-xs"
                                  title="Override Years (blank = use Master Course duration)"
                                />
                                <span className="text-slate-400">yr</span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={11}
                                  placeholder={`${row.defaultDurationMonthsExtra}m`}
                                  value={row.customDurationMonthsExtra ?? ""}
                                  onChange={(e) =>
                                    updateRow({
                                      customDurationMonthsExtra:
                                        e.target.value === "" ? null : Number(e.target.value),
                                    })
                                  }
                                  className="h-8 w-16 text-xs"
                                  title="Override Extra Months"
                                />
                                <span className="text-slate-400">mo</span>
                              </div>
                            ) : (
                              <span className="text-slate-400">Default: {row.defaultDurationLabel}</span>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top">
                            {row.assigned ? (
                              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                                <input
                                  type="checkbox"
                                  checked={row.admissionsOpen && row.isActive}
                                  disabled={!canWriteCourse}
                                  onChange={(e) =>
                                    updateRow({
                                      admissionsOpen: e.target.checked,
                                      isActive: e.target.checked,
                                    })
                                  }
                                  className="h-4 w-4 rounded"
                                />
                                <span className={row.admissionsOpen && row.isActive ? "text-emerald-700" : "text-slate-500"}>
                                  {row.admissionsOpen && row.isActive ? "Open" : "Inactive"}
                                </span>
                              </label>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Sticky Summary Save Bar */}
          {canWriteCourse && selectedCollege && (
            <div className="sticky bottom-4 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-900 text-white px-5 py-3.5 shadow-xl border border-slate-800">
              <div className="flex items-center gap-2.5 text-sm">
                <Building2 className="h-5 w-5 text-blue-300 shrink-0" />
                <span>
                  <strong>{selectedCoursesCount}</strong> Course{selectedCoursesCount === 1 ? "" : "s"} Selected for{" "}
                  <strong>{selectedCollege.name}</strong> ({selectedCollege.code})
                </span>
              </div>
              <Button
                onClick={saveCollegeAssignments}
                disabled={savingAssign || loadingChecklist}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {savingAssign ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" /> Save College Courses
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COLLEGE-WISE COURSE & SEAT MATRIX (PURELY ACADEMIC) */}
      {tab === "matrix" && (
        <Card>
          <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 p-4">
            <Select
              value={matrixCollegeFilter}
              onChange={(e) => setMatrixCollegeFilter(e.target.value)}
              className="w-64"
            >
              <option value="">All Affiliated Colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search assigned course or college..."
                value={matrixCourseSearch}
                onChange={(e) => setMatrixCourseSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {canReadFeeStructure && (
              <Link
                href="/fee-structure"
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                Open Fee Structure <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {loadingOfferings ? (
            <TableSkeleton rows={5} cols={7} />
          ) : filteredOfferings.length === 0 ? (
            <EmptyState
              title="No assigned courses found"
              description="Tick-assign Master Courses to colleges in Tab 2 to populate the seat matrix."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3">College &amp; Course</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Exact Duration</th>
                    <th className="px-4 py-3 text-right">Total Seats</th>
                    <th className="px-4 py-3 text-right">Admitted</th>
                    <th className="px-4 py-3 text-right">Vacant</th>
                    <th className="px-4 py-3">Status</th>
                    {canReadFeeStructure && (
                      <th className="px-4 py-3 text-right">Fee Plan Link</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOfferings.map((o) => {
                    const admitted = o._count.students || o.filledSeats;
                    const vacant = Math.max(0, o.totalSeats - admitted);
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="info">{o.college.code}</Badge>
                            <span className="font-semibold text-slate-900 text-sm">{o.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {o.college.name} · <span className="font-mono">{o.code}</span>
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={o.level === "PG" ? "info" : "default"}>
                            {PROGRAM_LEVEL_LABELS[o.level]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                          {o.effectiveDurationLabel}
                          <p className="text-[10px] text-slate-400">{o.effectiveYears} academic year(s)</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">
                          {o.totalSeats}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-blue-700 font-semibold">
                          {admitted}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">
                          {vacant}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={o.isActive && o.admissionsOpen ? "success" : "muted"}>
                            {o.isActive && o.admissionsOpen ? "Open" : "Inactive"}
                          </Badge>
                        </td>
                        {canReadFeeStructure && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Link
                              href={`/fee-structure?tab=plans&collegeId=${o.collegeId}&courseId=${o.id}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                            >
                              Configure Fee Plan <ArrowRight className="h-3 w-3" />
                            </Link>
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
      )}

      {/* Add / Edit Master Course Modal (NO College Dropdown!) */}
      <Modal
        open={masterModalOpen}
        onClose={() => !savingMaster && setMasterModalOpen(false)}
        title={editingMaster ? `Edit Master Course — ${editingMaster.name}` : "Add Master Course (Global Catalog)"}
        description="Define a course ONCE globally without selecting any college. Tick-assign it to colleges in Tab 2."
        size="lg"
      >
        <form onSubmit={saveMasterCourse} className="space-y-4">
          {masterFormError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{masterFormError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Course Name *</Label>
              <Input
                value={masterForm.name}
                onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                placeholder="e.g. Bachelor of Science in Nursing"
                required
              />
            </div>
            <div>
              <Label>Course Code *</Label>
              <Input
                value={masterForm.code}
                onChange={(e) => setMasterForm({ ...masterForm, code: e.target.value.toUpperCase() })}
                placeholder="e.g. BSC-NURSING"
                className="font-mono"
                required
              />
            </div>
            <div>
              <Label>Department *</Label>
              <Select
                value={masterForm.department}
                onChange={(e) => setMasterForm({ ...masterForm, department: e.target.value })}
              >
                {STANDARD_COURSE_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </Select>
              {masterForm.department === "Other (Custom)" && (
                <Input
                  value={customDept}
                  onChange={(e) => setCustomDept(e.target.value)}
                  placeholder="Type custom department..."
                  className="mt-2"
                  required
                />
              )}
            </div>
            <div>
              <Label>Program Level *</Label>
              <Select
                value={masterForm.level}
                onChange={(e) => setMasterForm({ ...masterForm, level: e.target.value as CourseLevel })}
              >
                <option value="UG">Bachelor&apos;s / UG</option>
                <option value="PG">Master&apos;s / PG</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="CERTIFICATE">Certificate</option>
              </Select>
            </div>
          </div>

          {/* Custom Duration Control (Years + Extra Months + Optional Note) */}
          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-blue-950">Course Duration</p>
              <Badge variant="info">
                {previewDurationLabel} ({previewTotalMonths} Months)
              </Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <Label>Years (0–6)</Label>
                <Select
                  value={String(masterForm.durationYears)}
                  onChange={(e) => setMasterForm({ ...masterForm, durationYears: Number(e.target.value) })}
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((y) => (
                    <option key={y} value={String(y)}>{y} Year{y === 1 ? "" : "s"}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Extra Months (0–11)</Label>
                <Select
                  value={String(masterForm.durationMonthsExtra)}
                  onChange={(e) => setMasterForm({ ...masterForm, durationMonthsExtra: Number(e.target.value) })}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((m) => (
                    <option key={m} value={String(m)}>{m} Month{m === 1 ? "" : "s"}</option>
                  ))}
                </Select>
              </div>
              <div className="col-span-2">
                <Label>Internship / Custom Note (optional)</Label>
                <Input
                  value={masterForm.durationNote}
                  onChange={(e) => setMasterForm({ ...masterForm, durationNote: e.target.value })}
                  placeholder="e.g. Includes 6 Months Internship"
                />
              </div>
            </div>
          </div>

          <div>
            <Label>Eligibility Criteria *</Label>
            <Input
              value={masterForm.eligibility}
              onChange={(e) => setMasterForm({ ...masterForm, eligibility: e.target.value })}
              required
            />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea
              rows={2}
              value={masterForm.description}
              onChange={(e) => setMasterForm({ ...masterForm, description: e.target.value })}
              placeholder="Brief overview of program & internship"
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={masterForm.isActive}
              onChange={(e) => setMasterForm({ ...masterForm, isActive: e.target.checked })}
              className="h-4 w-4 rounded"
            />
            <span>Active (visible in Tick-Mark checklist &amp; Public Website catalog)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={savingMaster} onClick={() => setMasterModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingMaster}>
              {savingMaster ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : editingMaster ? "Save Changes" : "Create Master Course"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
