"use client";

import * as React from "react";
import {
  Plus,
  Search,
  Pencil,
  Download,
  IndianRupee,
  Layers,
  Trash2,
} from "lucide-react";
import { YearFeeBuilderModal } from "./courses/year-fee-builder-modal";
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
import { formatINR } from "@/lib/utils";

interface FeeBreakdownItem {
  head: string;
  amount: number;
  frequency: "ONE_TIME" | "ANNUAL" | "SEMESTER" | "MONTHLY";
}

interface CourseItem {
  id: string;
  collegeId: string;
  universityId: string;
  department: string;
  code: string;
  name: string;
  level: "UG" | "PG" | "DIPLOMA" | "CERTIFICATE";
  durationMonths: number;
  totalSeats: number;
  filledSeats: number;
  eligibility: string;
  description: string | null;
  isActive: boolean;
  college: { id: string; name: string; code: string };
  university: { id: string; name: string; code: string };
  feeStructures: Array<{
    id: string;
    title: string;
    totalAmount: string;
    installmentsCount: number;
    breakdown: FeeBreakdownItem[];
    session: { id: string; label: string };
  }>;
}

interface Option {
  id: string;
  name: string;
  code: string;
}

interface SessionOption {
  id: string;
  label: string;
  collegeId: string;
}

export function CoursesClient({
  isSuperAdmin,
  canWriteCourse,
  canWriteFee,
  canExport,
}: {
  isSuperAdmin: boolean;
  canWriteCourse: boolean;
  canWriteFee: boolean;
  canExport: boolean;
}) {
  const [items, setItems] = React.useState<CourseItem[]>([]);
  const [colleges, setColleges] = React.useState<Option[]>([]);
  const [sessions, setSessions] = React.useState<SessionOption[]>([]);
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [levelFilter, setLevelFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [courseModal, setCourseModal] = React.useState(false);
  const [editingCourse, setEditingCourse] = React.useState<CourseItem | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    collegeId: "",
    department: "",
    code: "",
    name: "",
    level: "UG" as CourseItem["level"],
    durationMonths: "36",
    totalSeats: "60",
    eligibility: "",
    description: "",
  });

  // Fee Structure Modal
  const [feeModal, setFeeModal] = React.useState(false);
  const [feeCourse, setFeeCourse] = React.useState<CourseItem | null>(null);
  const [yearFeeCourse, setYearFeeCourse] = React.useState<CourseItem | null>(null);
  const [feeForm, setFeeForm] = React.useState({
    sessionId: "",
    title: "",
    installmentsCount: "2",
    notes: "",
    breakdown: [
      { head: "Admission Fee", amount: 10000, frequency: "ONE_TIME" },
      { head: "Tuition Fee", amount: 50000, frequency: "ANNUAL" },
    ] as FeeBreakdownItem[],
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        ...(search ? { search } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
        ...(levelFilter ? { level: levelFilter } : {}),
      });
      const res = await fetch(`/api/courses?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load courses");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading courses.");
    } finally {
      setLoading(false);
    }
  }, [page, search, collegeFilter, levelFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (isSuperAdmin) {
      fetch("/api/colleges?all=true")
        .then((r) => r.json())
        .then((j) => setColleges(j.data ?? []))
        .catch(() => undefined);
    }
    fetch("/api/sessions?all=true")
      .then((r) => r.json())
      .then((j) => setSessions(j.data ?? []))
      .catch(() => undefined);
  }, [isSuperAdmin]);

  function openCreateCourse() {
    setEditingCourse(null);
    setForm({
      collegeId: colleges[0]?.id ?? "",
      department: "",
      code: "",
      name: "",
      level: "UG",
      durationMonths: "36",
      totalSeats: "60",
      eligibility: "",
      description: "",
    });
    setCourseModal(true);
  }

  function openEditCourse(c: CourseItem) {
    setEditingCourse(c);
    setForm({
      collegeId: c.collegeId,
      department: c.department,
      code: c.code,
      name: c.name,
      level: c.level,
      durationMonths: String(c.durationMonths),
      totalSeats: String(c.totalSeats),
      eligibility: c.eligibility,
      description: c.description ?? "",
    });
    setCourseModal(true);
  }

  function openFeeModal(c: CourseItem) {
    setFeeCourse(c);
    const courseSessions = sessions.filter((s) => !s.collegeId || s.collegeId === c.collegeId);
    const existing = c.feeStructures[0];
    setFeeForm({
      sessionId: existing?.session.id ?? courseSessions[0]?.id ?? "",
      title: existing?.title ?? `${c.code} Fee Plan`,
      installmentsCount: String(existing?.installmentsCount ?? 2),
      notes: "",
      breakdown: existing?.breakdown?.length
        ? existing.breakdown
        : [
            { head: "Admission Fee", amount: 10000, frequency: "ONE_TIME" },
            { head: "Tuition Fee", amount: 45000, frequency: "ANNUAL" },
          ],
    });
    setFeeModal(true);
  }

  async function saveCourse(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const url = editingCourse ? `/api/courses/${editingCourse.id}` : "/api/courses";
      const res = await fetch(url, {
        method: editingCourse ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          durationMonths: Number(form.durationMonths),
          totalSeats: Number(form.totalSeats),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save course");
        setSubmitting(false);
        return;
      }
      toast.success(editingCourse ? "Course updated" : "Course created");
      setCourseModal(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveFeeStructure(e: React.FormEvent) {
    e.preventDefault();
    if (!feeCourse) return;
    setSubmitting(true);
    try {
      const existing = feeCourse.feeStructures.find(
        (fs) => fs.session.id === feeForm.sessionId
      );
      const url = existing
        ? `/api/fee-structures/${existing.id}`
        : "/api/fee-structures";
      const res = await fetch(url, {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: feeCourse.collegeId,
          courseId: feeCourse.id,
          sessionId: feeForm.sessionId,
          title: feeForm.title,
          installmentsCount: Number(feeForm.installmentsCount),
          breakdown: feeForm.breakdown.map((b) => ({
            head: b.head,
            amount: Number(b.amount),
            frequency: b.frequency,
          })),
          notes: feeForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save fee structure");
        setSubmitting(false);
        return;
      }
      toast.success("Fee structure saved");
      setFeeModal(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  const feeTotal = feeForm.breakdown.reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0
  );

  const exportUrl = `/api/exports/courses${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Courses &amp; Fee Structures
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage affiliated programs, seat intake, eligibility, and annual fee plans.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <a href={exportUrl}>
              <Button variant="outline">
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          )}
          {canWriteCourse && (
            <Button onClick={openCreateCourse}>
              <Plus className="h-4 w-4" /> Add Course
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
              placeholder="Search course name, code, department..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          {isSuperAdmin && (
            <Select
              value={collegeFilter}
              onChange={(e) => {
                setCollegeFilter(e.target.value);
                setPage(1);
              }}
              className="sm:w-52"
            >
              <option value="">All Colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          )}
          <Select
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-36"
          >
            <option value="">All Levels</option>
            <option value="UG">UG</option>
            <option value="PG">PG</option>
            <option value="DIPLOMA">Diploma</option>
            <option value="CERTIFICATE">Certificate</option>
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No courses found"
            description="Add courses for your college to configure seat intake and fee plans."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Course</th>
                  <th className="px-5 py-3 font-medium">College / Univ</th>
                  <th className="px-5 py-3 font-medium">Level</th>
                  <th className="px-5 py-3 font-medium text-right">Seats</th>
                  <th className="px-5 py-3 font-medium text-right">Fee Plan</th>
                  {(canWriteCourse || canWriteFee) && (
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((c) => {
                  const latestFee = c.feeStructures[0];
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {c.name}{" "}
                          <span className="font-mono text-xs font-normal text-slate-500">
                            ({c.code})
                          </span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {c.department} · {c.durationMonths} months
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">
                          Eligibility: {c.eligibility}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="info">{c.college.code}</Badge>
                        <span className="block mt-1 text-[11px] text-slate-500">
                          {c.university.code}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant="default">{c.level}</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        <p className="font-medium text-slate-900">
                          {c.filledSeats} / {c.totalSeats}
                        </p>
                        <p className="text-[11px] text-emerald-700">
                          {Math.max(0, c.totalSeats - c.filledSeats)} available
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        {latestFee ? (
                          <>
                            <p className="font-semibold text-slate-900">
                              {formatINR(latestFee.totalAmount)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {latestFee.session.label} · {latestFee.installmentsCount} inst.
                            </p>
                          </>
                        ) : (
                          <span className="text-xs text-amber-600">Not configured</span>
                        )}
                      </td>
                      {(canWriteCourse || canWriteFee) && (
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canWriteFee && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setYearFeeCourse(c)}
                                  title="Configure Year-Wise Itemized Fees (1st, 2nd, 3rd, 4th Year)"
                                >
                                  <Layers className="h-3.5 w-3.5 text-blue-700" /> Year-Wise Fees
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openFeeModal(c)}
                                  title="Legacy Single Fee Template"
                                >
                                  <IndianRupee className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                            {canWriteCourse && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditCourse(c)}
                                title="Edit Course"
                              >
                                <Pencil className="h-4 w-4 text-slate-600" />
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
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

      {/* Course Add/Edit Modal */}
      <Modal
        open={courseModal}
        onClose={() => setCourseModal(false)}
        title={editingCourse ? "Edit Course" : "Add Affiliated Course"}
        size="lg"
      >
        <form onSubmit={saveCourse} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isSuperAdmin && !editingCourse && (
              <div className="sm:col-span-2">
                <Label htmlFor="cr-col">College *</Label>
                <Select
                  id="cr-col"
                  value={form.collegeId}
                  onChange={(e) => setForm({ ...form, collegeId: e.target.value })}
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
              <Label htmlFor="cr-name">Course Name *</Label>
              <Input
                id="cr-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Bachelor of Computer Applications"
                required
              />
            </div>
            <div>
              <Label htmlFor="cr-code">Course Code *</Label>
              <Input
                id="cr-code"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="BCA"
                required
              />
            </div>
            <div>
              <Label htmlFor="cr-dept">Department *</Label>
              <Input
                id="cr-dept"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Computer Applications"
                required
              />
            </div>
            <div>
              <Label htmlFor="cr-level">Program Level *</Label>
              <Select
                id="cr-level"
                value={form.level}
                onChange={(e) =>
                  setForm({ ...form, level: e.target.value as CourseItem["level"] })
                }
              >
                <option value="UG">Undergraduate (UG)</option>
                <option value="PG">Postgraduate (PG)</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="CERTIFICATE">Certificate</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="cr-dur">Duration (Months) *</Label>
              <Input
                id="cr-dur"
                type="number"
                min={1}
                max={120}
                value={form.durationMonths}
                onChange={(e) => setForm({ ...form, durationMonths: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="cr-seats">Total Seats *</Label>
              <Input
                id="cr-seats"
                type="number"
                min={1}
                max={5000}
                value={form.totalSeats}
                onChange={(e) => setForm({ ...form, totalSeats: e.target.value })}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cr-elig">Eligibility Criteria *</Label>
              <Input
                id="cr-elig"
                value={form.eligibility}
                onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
                placeholder="10+2 with Mathematics (min 50%)"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cr-desc">Description</Label>
              <Textarea
                id="cr-desc"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCourseModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : editingCourse ? "Save Changes" : "Create Course"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Fee Structure Builder Modal */}
      <Modal
        open={feeModal}
        onClose={() => setFeeModal(false)}
        title={`Fee Structure — ${feeCourse?.name ?? ""}`}
        description="Configure itemized INR fee heads and installment count."
        size="lg"
      >
        <form onSubmit={saveFeeStructure} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="fs-session">Academic Session *</Label>
              <Select
                id="fs-session"
                value={feeForm.sessionId}
                onChange={(e) => setFeeForm({ ...feeForm, sessionId: e.target.value })}
                required
              >
                <option value="">Select session...</option>
                {sessions
                  .filter((s) => !s.collegeId || s.collegeId === feeCourse?.collegeId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="fs-title">Plan Title *</Label>
              <Input
                id="fs-title"
                value={feeForm.title}
                onChange={(e) => setFeeForm({ ...feeForm, title: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="fs-inst">Installments *</Label>
              <Input
                id="fs-inst"
                type="number"
                min={1}
                max={24}
                value={feeForm.installmentsCount}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, installmentsCount: e.target.value })
                }
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="mb-0">Fee Breakdown (INR)</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setFeeForm({
                    ...feeForm,
                    breakdown: [
                      ...feeForm.breakdown,
                      { head: "", amount: 0, frequency: "ANNUAL" },
                    ],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Head
              </Button>
            </div>

            {feeForm.breakdown.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <Input
                  className="col-span-5"
                  placeholder="Fee head (e.g. Tuition Fee)"
                  value={row.head}
                  onChange={(e) => {
                    const next = [...feeForm.breakdown];
                    next[idx] = { ...next[idx], head: e.target.value };
                    setFeeForm({ ...feeForm, breakdown: next });
                  }}
                  required
                />
                <Input
                  className="col-span-3"
                  type="number"
                  min={0}
                  placeholder="Amount"
                  value={row.amount}
                  onChange={(e) => {
                    const next = [...feeForm.breakdown];
                    next[idx] = { ...next[idx], amount: Number(e.target.value) };
                    setFeeForm({ ...feeForm, breakdown: next });
                  }}
                  required
                />
                <Select
                  className="col-span-3"
                  value={row.frequency}
                  onChange={(e) => {
                    const next = [...feeForm.breakdown];
                    next[idx] = {
                      ...next[idx],
                      frequency: e.target.value as FeeBreakdownItem["frequency"],
                    };
                    setFeeForm({ ...feeForm, breakdown: next });
                  }}
                >
                  <option value="ONE_TIME">One-Time</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="SEMESTER">Semester</option>
                  <option value="MONTHLY">Monthly</option>
                </Select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="col-span-1"
                  disabled={feeForm.breakdown.length <= 1}
                  onClick={() =>
                    setFeeForm({
                      ...feeForm,
                      breakdown: feeForm.breakdown.filter((_, i) => i !== idx),
                    })
                  }
                >
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-4 py-3">
            <span className="text-xs font-medium text-slate-600">Total Fee Amount</span>
            <span className="text-lg font-bold text-slate-900 tabular-nums">
              {formatINR(feeTotal)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFeeModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Fee Structure"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Year-Wise Itemized Course Fee Builder Modal */}
      <YearFeeBuilderModal
        course={yearFeeCourse}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setYearFeeCourse(null)}
        onSaved={load}
      />
    </div>
  );
}
