"use client";

import * as React from "react";
import {
  AlertTriangle,
  Download,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDate } from "@/lib/utils";
import type { AttendanceStatus, UserRole } from "@prisma/client";
import type { AttendanceEntryMode } from "@/lib/attendance-policy";

const STATUS_OPTIONS: AttendanceStatus[] = [
  "PRESENT",
  "ABSENT",
  "LATE",
  "HALF_DAY",
  "LEAVE",
  "HOLIDAY",
];

const STATUS_META: Record<
  AttendanceStatus,
  { short: string; label: string; variant: "success" | "danger" | "warning" | "info" | "muted" }
> = {
  PRESENT: { short: "P", label: "Present", variant: "success" },
  ABSENT: { short: "A", label: "Absent", variant: "danger" },
  LATE: { short: "L", label: "Late", variant: "warning" },
  HALF_DAY: { short: "HD", label: "Half Day", variant: "warning" },
  LEAVE: { short: "LV", label: "Leave", variant: "info" },
  HOLIDAY: { short: "H", label: "Holiday", variant: "muted" },
};

interface AttSummary {
  studentId: string;
  fullName: string;
  enrollmentNo: string;
  courseCode: string;
  total: number;
  attended: number;
  percent: number;
  isLow: boolean;
}

interface StudentDailyRecord {
  id: string;
  status: AttendanceStatus;
  remarks: string | null;
  source: string;
  isManualOverride: boolean;
  updateReason: string | null;
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    course: { code: string; name: string };
  };
  session: {
    id: string;
    date: string;
    isLocked: boolean;
    subject: { code: string; name: string } | null;
  };
}

interface StaffLogRow {
  id: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string | null;
  checkOutTime: string | null;
  source: string;
  isManualOverride: boolean;
  isLocked: boolean;
  remarks: string | null;
  updateReason: string | null;
  college?: { code: string; name: string } | null;
  staff: {
    id: string;
    employeeCode: string;
    fullName: string;
    salutation?: string | null;
    department: string;
    designation?: string | null;
  };
}

interface CourseOpt {
  id: string;
  code: string;
  name: string;
  college?: { id: string; code: string; name: string } | null;
}

interface SubjectOpt {
  id: string;
  code: string;
  name: string;
  course: { id: string };
}

interface StudentOpt {
  id: string;
  fullName: string;
  enrollmentNo: string;
  course: { code: string };
}

interface StaffOpt {
  id: string;
  fullName: string;
  salutation?: string | null;
  employeeCode: string;
  department: string;
}

function renderSourceBadge(source: string, isManualOverride: boolean) {
  if (source === "BIOMETRIC_EDITED") {
    return (
      <Badge variant="warning" className="gap-1 whitespace-nowrap">
        <Lock className="h-3 w-3" /> Biometric Override
      </Badge>
    );
  }
  if (source === "BIOMETRIC") {
    return (
      <Badge variant="info" className="whitespace-nowrap">
        Biometric
      </Badge>
    );
  }
  return (
    <Badge variant={isManualOverride ? "default" : "muted"} className="gap-1 whitespace-nowrap">
      <Lock className="h-3 w-3" /> {isManualOverride ? "Manual Override" : "Manual"}
    </Badge>
  );
}

function staffDisplayName(staff: { fullName: string; salutation?: string | null }) {
  return staff.salutation ? `${staff.salutation} ${staff.fullName}` : staff.fullName;
}

export function AttendanceClient({
  role,
  isSuperAdmin,
  initialPolicyMode,
  canMark,
  canExport,
}: {
  role: UserRole;
  isSuperAdmin: boolean;
  initialPolicyMode: AttendanceEntryMode;
  canMark: boolean;
  canExport: boolean;
}) {
  const [tab, setTab] = React.useState<"students" | "staff">("students");
  const [policyMode, setPolicyMode] = React.useState<AttendanceEntryMode>(initialPolicyMode);
  const [policySaving, setPolicySaving] = React.useState(false);

  const [summary, setSummary] = React.useState<AttSummary[]>([]);
  const [alerts, setAlerts] = React.useState<AttSummary[]>([]);
  const [studentRecords, setStudentRecords] = React.useState<StudentDailyRecord[]>([]);
  const [staffLogs, setStaffLogs] = React.useState<StaffLogRow[]>([]);

  const [courses, setCourses] = React.useState<CourseOpt[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOpt[]>([]);
  const [students, setStudents] = React.useState<StudentOpt[]>([]);
  const [studentsLoading, setStudentsLoading] = React.useState(false);
  const [staffList, setStaffList] = React.useState<StaffOpt[]>([]);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Filters
  const [studentSearch, setStudentSearch] = React.useState("");
  const [studentDateFilter, setStudentDateFilter] = React.useState("");
  const [staffSearch, setStaffSearch] = React.useState("");
  const [staffDateFilter, setStaffDateFilter] = React.useState("");

  // Mark Student Modal
  const [markOpen, setMarkOpen] = React.useState(false);
  const [date, setDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [courseId, setCourseId] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [studentMarkReason, setStudentMarkReason] = React.useState("");
  const [studentStatuses, setStudentStatuses] = React.useState<Record<string, AttendanceStatus>>({});
  const [studentRowRemarks, setStudentRowRemarks] = React.useState<Record<string, string>>({});

  // Mark Staff Modal (Super Admin only)
  const [staffMarkOpen, setStaffMarkOpen] = React.useState(false);
  const [staffDate, setStaffDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [staffMarkReason, setStaffMarkReason] = React.useState("");
  const [staffStatuses, setStaffStatuses] = React.useState<Record<string, AttendanceStatus>>({});
  const [staffCheckIns, setStaffCheckIns] = React.useState<Record<string, string>>({});
  const [staffCheckOuts, setStaffCheckOuts] = React.useState<Record<string, string>>({});

  // Edit Staff Modal (Super Admin only)
  const [editStaffTarget, setEditStaffTarget] = React.useState<StaffLogRow | null>(null);
  const [editStaffStatus, setEditStaffStatus] = React.useState<AttendanceStatus>("PRESENT");
  const [editStaffIn, setEditStaffIn] = React.useState("");
  const [editStaffOut, setEditStaffOut] = React.useState("");
  const [editStaffRemarks, setEditStaffRemarks] = React.useState("");
  const [editStaffReason, setEditStaffReason] = React.useState("");

  // Edit Student Modal (Super Admin only)
  const [editStudentTarget, setEditStudentTarget] = React.useState<StudentDailyRecord | null>(null);
  const [editStudentStatus, setEditStudentStatus] = React.useState<AttendanceStatus>("PRESENT");
  const [editStudentRemarks, setEditStudentRemarks] = React.useState("");
  const [editStudentReason, setEditStudentReason] = React.useState("");

  // Delete Confirmation Modal (Super Admin only)
  const [deleteTarget, setDeleteTarget] = React.useState<{
    kind: "staff" | "student";
    id: string;
    name: string;
    date: string;
    status: AttendanceStatus;
  } | null>(null);
  const [deleteReason, setDeleteReason] = React.useState("");

  const [submitting, setSubmitting] = React.useState(false);

  const canSubmitInitialStudents =
    isSuperAdmin ||
    (policyMode === "ALLOW_INITIAL_STUDENT_SUBMIT" &&
      canMark &&
      (role === "COLLEGE_ADMIN" || role === "TEACHER_STAFF"));

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [stuRes, stfRes] = await Promise.all([
        fetch("/api/attendance/students", { cache: "no-store" }),
        role === "STUDENT"
          ? Promise.resolve(null)
          : fetch("/api/attendance/staff", { cache: "no-store" }),
      ]);
      const stuJson = await stuRes.json();
      if (!stuRes.ok) throw new Error(stuJson.error || "Failed to load attendance");
      setSummary(stuJson.summary ?? []);
      setAlerts(stuJson.lowAttendanceAlerts ?? []);
      setStudentRecords(stuJson.recentRecords ?? []);
      if (stuJson.policyMode === "SUPER_ADMIN_ONLY" || stuJson.policyMode === "ALLOW_INITIAL_STUDENT_SUBMIT") {
        setPolicyMode(stuJson.policyMode);
      }
      if (stfRes) {
        const stfJson = await stfRes.json();
        if (stfRes.ok) setStaffLogs(stfJson.data ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [role]);

  React.useEffect(() => {
    load();
  }, [load]);

  React.useEffect(() => {
    if (!canSubmitInitialStudents && !isSuperAdmin) return;
    fetch("/api/courses?all=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        const list: CourseOpt[] = j.data ?? [];
        setCourses(list);
        setCourseId((prev) => prev || list[0]?.id || "");
      })
      .catch(() => undefined);
    fetch("/api/academics/subjects", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setSubjects(j.data ?? []))
      .catch(() => undefined);
  }, [canSubmitInitialStudents, isSuperAdmin]);

  React.useEffect(() => {
    if (!isSuperAdmin) return;
    fetch("/api/academics/staff", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setStaffList(j.data ?? []))
      .catch(() => undefined);
  }, [isSuperAdmin]);

  // Load students filtered by selected course when Mark Students modal opens or course changes
  React.useEffect(() => {
    if (!markOpen || !courseId) return;
    let active = true;
    setStudentsLoading(true);
    fetch(`/api/students?limit=100&courseId=${encodeURIComponent(courseId)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((j) => {
        if (!active) return;
        setStudents(j.data ?? []);
      })
      .catch(() => {
        if (active) setStudents([]);
      })
      .finally(() => {
        if (active) setStudentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [markOpen, courseId]);

  const filteredSubjects = React.useMemo(
    () => subjects.filter((s) => !courseId || s.course?.id === courseId),
    [subjects, courseId]
  );

  const filteredStudentRecords = React.useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return studentRecords.filter((r) => {
      if (studentDateFilter && r.session.date.slice(0, 10) !== studentDateFilter) return false;
      if (!q) return true;
      return (
        r.student.fullName.toLowerCase().includes(q) ||
        r.student.enrollmentNo.toLowerCase().includes(q) ||
        r.student.course.code.toLowerCase().includes(q) ||
        (r.session.subject?.code ?? "DAILY").toLowerCase().includes(q)
      );
    });
  }, [studentRecords, studentSearch, studentDateFilter]);

  const filteredStaffLogs = React.useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffLogs.filter((l) => {
      if (staffDateFilter && l.date.slice(0, 10) !== staffDateFilter) return false;
      if (!q) return true;
      return (
        l.staff.fullName.toLowerCase().includes(q) ||
        l.staff.employeeCode.toLowerCase().includes(q) ||
        l.staff.department.toLowerCase().includes(q) ||
        (l.college?.code ?? "").toLowerCase().includes(q)
      );
    });
  }, [staffLogs, staffSearch, staffDateFilter]);

  async function updatePolicyMode(nextMode: AttendanceEntryMode) {
    if (!isSuperAdmin || nextMode === policyMode) return;
    setPolicySaving(true);
    try {
      const res = await fetch("/api/attendance/policy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ mode: nextMode }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to update policy");
        return;
      }
      setPolicyMode(json.mode);
      toast.success(json.message || "Attendance lock policy updated");
    } catch {
      toast.error("Network error while updating policy");
    } finally {
      setPolicySaving(false);
    }
  }

  async function submitStudentAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId) {
      toast.error("Select a course first.");
      return;
    }
    const entries = students.map((s) => ({
      studentId: s.id,
      status: studentStatuses[s.id] ?? "PRESENT",
      remarks: studentRowRemarks[s.id] ?? "",
    }));
    if (entries.length === 0) {
      toast.error("No students enrolled in this course to mark.");
      return;
    }
    setSubmitting(true);
    try {
      const selectedCourse = courses.find((c) => c.id === courseId);
      const res = await fetch("/api/attendance/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          collegeId: selectedCourse?.college?.id || undefined,
          courseId,
          subjectId: subjectId || null,
          date,
          reason: studentMarkReason.trim() || undefined,
          entries,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save attendance");
        return;
      }
      toast.success(json.message || "Student attendance saved and locked");
      setMarkOpen(false);
      setStudentMarkReason("");
      load();
    } catch {
      toast.error("Network error while saving student attendance");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitStaffAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const entries = staffList.map((s) => ({
      staffId: s.id,
      status: staffStatuses[s.id] ?? "PRESENT",
      checkInTime: staffCheckIns[s.id] || null,
      checkOutTime: staffCheckOuts[s.id] || null,
    }));
    if (entries.length === 0) {
      toast.error("No active staff or faculty found.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/attendance/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          date: staffDate,
          reason: staffMarkReason.trim() || undefined,
          entries,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save staff attendance");
        return;
      }
      toast.success(json.message || "Staff attendance saved");
      setStaffMarkOpen(false);
      setStaffMarkReason("");
      load();
    } catch {
      toast.error("Network error while saving staff attendance");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditStaff(row: StaffLogRow) {
    setEditStaffTarget(row);
    setEditStaffStatus(row.status);
    setEditStaffIn(row.checkInTime ?? "");
    setEditStaffOut(row.checkOutTime ?? "");
    setEditStaffRemarks(row.remarks ?? "");
    setEditStaffReason(row.updateReason ?? "");
  }

  async function submitEditStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!editStaffTarget || !isSuperAdmin) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/attendance/staff/${editStaffTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          status: editStaffStatus,
          checkInTime: editStaffIn || null,
          checkOutTime: editStaffOut || null,
          remarks: editStaffRemarks.trim() || null,
          reason: editStaffReason.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to update staff attendance");
        return;
      }
      toast.success(json.message || "Staff attendance updated");
      setEditStaffTarget(null);
      load();
    } catch {
      toast.error("Network error while updating staff attendance");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditStudent(rec: StudentDailyRecord) {
    setEditStudentTarget(rec);
    setEditStudentStatus(rec.status);
    setEditStudentRemarks(rec.remarks ?? "");
    setEditStudentReason(rec.updateReason ?? "");
  }

  async function submitEditStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!editStudentTarget || !isSuperAdmin) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/attendance/students/${editStudentTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          status: editStudentStatus,
          remarks: editStudentRemarks.trim() || null,
          reason: editStudentReason.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to update student attendance");
        return;
      }
      toast.success(json.message || "Student attendance updated");
      setEditStudentTarget(null);
      load();
    } catch {
      toast.error("Network error while updating student attendance");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || !isSuperAdmin) return;
    setSubmitting(true);
    try {
      const endpoint =
        deleteTarget.kind === "staff"
          ? `/api/attendance/staff/${deleteTarget.id}`
          : `/api/attendance/students/${deleteTarget.id}`;
      const res = await fetch(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ reason: deleteReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to delete attendance record");
        return;
      }
      toast.success(json.message || "Attendance record deleted");
      setDeleteTarget(null);
      setDeleteReason("");
      load();
    } catch {
      toast.error("Network error while deleting record");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Attendance &amp; Alerts
            </h1>
            {isSuperAdmin && (
              <Badge variant="success" className="gap-1 py-1">
                <ShieldCheck className="h-3.5 w-3.5" /> Super Admin Control Active
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Daily &amp; subject-wise student attendance, staff logs, and automatic &lt;75% low-attendance alerts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && (
            <a href="/api/exports/attendance">
              <Button variant="outline">
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          )}
          {isSuperAdmin && (
            <Button
              variant="outline"
              onClick={() => {
                setStaffStatuses({});
                setStaffCheckIns({});
                setStaffCheckOuts({});
                setStaffMarkReason("");
                setStaffMarkOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Mark Staff
            </Button>
          )}
          {canSubmitInitialStudents && (
            <Button
              onClick={() => {
                setStudentStatuses({});
                setStudentRowRemarks({});
                setStudentMarkReason("");
                setMarkOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Mark Students
            </Button>
          )}
        </div>
      </div>

      {/* Super Admin Policy Control OR Non-Super Admin Lock Notice */}
      {isSuperAdmin ? (
        <Card className="p-4 border-indigo-200/80 bg-indigo-50/40">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-indigo-600" />
                Manual Attendance Entry Mode
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Staff manual attendance and ALL updates/overrides/deletes are permanently locked to Super Admin only.
                All manual entries &amp; edits are audited and flagged as protected overrides.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 shrink-0">
              <button
                type="button"
                disabled={policySaving}
                onClick={() => updatePolicyMode("SUPER_ADMIN_ONLY")}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  policyMode === "SUPER_ADMIN_ONLY"
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <p className="font-semibold">Option A: Strict (Default)</p>
                <p className={policyMode === "SUPER_ADMIN_ONLY" ? "text-indigo-100" : "text-slate-500"}>
                  Super Admin only for all entry &amp; edits
                </p>
              </button>
              <button
                type="button"
                disabled={policySaving}
                onClick={() => updatePolicyMode("ALLOW_INITIAL_STUDENT_SUBMIT")}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  policyMode === "ALLOW_INITIAL_STUDENT_SUBMIT"
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <p className="font-semibold">Option B: Initial Student Submit</p>
                <p
                  className={
                    policyMode === "ALLOW_INITIAL_STUDENT_SUBMIT"
                      ? "text-indigo-100"
                      : "text-slate-500"
                  }
                >
                  Faculty/Admin mark unmarked once (auto-locked)
                </p>
              </button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex items-start gap-2.5">
          <Lock className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
          <div>
            <p className="font-semibold text-slate-800">
              Attendance is locked. Only Super Admin can enter manual attendance or make updates.
            </p>
            {policyMode === "ALLOW_INITIAL_STUDENT_SUBMIT" &&
              (role === "COLLEGE_ADMIN" || role === "TEACHER_STAFF") && (
                <p className="mt-0.5 text-slate-600">
                  Initial Student Attendance mode is enabled: you may submit an unmarked student sheet once; it locks immediately upon saving. Staff attendance and all edits remain Super Admin-only.
                </p>
              )}
          </div>
        </div>
      )}

      {alerts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-semibold">
              Low Attendance Alert ({alerts.length} student{alerts.length > 1 ? "s" : ""} below 75%)
            </p>
            <p className="mt-0.5 text-amber-800">
              {alerts.map((a) => `${a.fullName} (${a.percent}%)`).join(", ")}
            </p>
          </div>
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <Button
          variant={tab === "students" ? "default" : "ghost"}
          size="sm"
          onClick={() => setTab("students")}
        >
          Student Attendance ({summary.length})
        </Button>
        {role !== "STUDENT" && (
          <Button
            variant={tab === "staff" ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab("staff")}
          >
            Staff Attendance ({staffLogs.length})
          </Button>
        )}
      </div>

      {tab === "students" ? (
        <div className="space-y-5">
          <Card>
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Student Attendance Summary</h2>
              <span className="text-xs text-slate-500">
                P/L = 1.0 • HD = 0.5 • Holiday excluded
              </span>
            </div>
            {loading ? (
              <TableSkeleton rows={4} cols={5} />
            ) : summary.length === 0 ? (
              <EmptyState
                title="No attendance records yet"
                description={
                  canSubmitInitialStudents
                    ? "Mark daily or subject-wise student attendance to generate reports."
                    : "Attendance records appear here once entered by Super Admin."
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3 font-medium">Student</th>
                      <th className="px-5 py-3 font-medium">Course</th>
                      <th className="px-5 py-3 font-medium text-right">Attended / Total</th>
                      <th className="px-5 py-3 font-medium text-right">Percentage</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.map((s) => (
                      <tr key={s.studentId}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{s.fullName}</p>
                          <p className="text-[11px] font-mono text-slate-500">{s.enrollmentNo}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge variant="info">{s.courseCode}</Badge>
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                          {s.attended} / {s.total}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums font-bold text-slate-900">
                          {s.percent}%
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge variant={s.isLow ? "danger" : "success"}>
                            {s.isLow ? "Low (<75%)" : "Healthy"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <div className="px-5 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Daily Student Records ({filteredStudentRecords.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Saved sessions lock immediately; only Super Admin can edit or delete entries.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    className="pl-8 h-8 w-44 text-xs"
                    placeholder="Search student/course..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                </div>
                <Input
                  type="date"
                  className="h-8 w-36 text-xs"
                  value={studentDateFilter}
                  onChange={(e) => setStudentDateFilter(e.target.value)}
                />
                {studentDateFilter && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setStudentDateFilter("")}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
            {loading ? (
              <TableSkeleton rows={4} cols={isSuperAdmin ? 7 : 6} />
            ) : filteredStudentRecords.length === 0 ? (
              <EmptyState
                title="No daily student entries found"
                description="Try clearing the date/search filter or mark a new student sheet."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Student</th>
                      <th className="px-4 py-3 font-medium">Course / Subject</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Source / Lock</th>
                      <th className="px-4 py-3 font-medium">Remarks / Reason</th>
                      {isSuperAdmin && (
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudentRecords.map((rec) => {
                      const meta = STATUS_META[rec.status] ?? STATUS_META.PRESENT;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                            {formatDate(rec.session.date)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{rec.student.fullName}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {rec.student.enrollmentNo}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <Badge variant="info">{rec.student.course.code}</Badge>
                            <span className="ml-1.5 text-slate-600">
                              {rec.session.subject ? rec.session.subject.code : "Daily"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={meta.variant} className="whitespace-nowrap">
                              {meta.short} — {meta.label}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            {renderSourceBadge(rec.source, rec.isManualOverride)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                            {rec.remarks || rec.updateReason || "—"}
                          </td>
                          {isSuperAdmin && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEditStudent(rec)}
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: "student",
                                      id: rec.id,
                                      name: rec.student.fullName,
                                      date: rec.session.date,
                                      status: rec.status,
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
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
          </Card>
        </div>
      ) : (
        <Card>
          <div className="px-5 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Staff &amp; Faculty Attendance Logs ({filteredStaffLogs.length})
              </h2>
              <p className="text-xs text-slate-500">
                Manual staff entry, biometric overrides, check-in/out edits, and deletes are strictly Super Admin-only.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  className="pl-8 h-8 w-44 text-xs"
                  placeholder="Search staff/code/dept..."
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                />
              </div>
              <Input
                type="date"
                className="h-8 w-36 text-xs"
                value={staffDateFilter}
                onChange={(e) => setStaffDateFilter(e.target.value)}
              />
              {staffDateFilter && (
                <Button variant="ghost" size="sm" onClick={() => setStaffDateFilter("")}>
                  Clear
                </Button>
              )}
            </div>
          </div>
          {loading ? (
            <TableSkeleton rows={4} cols={isSuperAdmin ? 7 : 6} />
          ) : filteredStaffLogs.length === 0 ? (
            <EmptyState
              title="No staff attendance logs"
              description={
                isSuperAdmin
                  ? "Mark daily staff attendance using the + Mark Staff button above."
                  : "Staff attendance records are read-only and managed exclusively by Super Admin."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Staff</th>
                    <th className="px-4 py-3 font-medium">Check-In / Out</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Source / Lock</th>
                    <th className="px-4 py-3 font-medium">Reason / Remarks</th>
                    {isSuperAdmin && (
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaffLogs.map((l) => {
                    const meta = STATUS_META[l.status] ?? STATUS_META.PRESENT;
                    return (
                      <tr key={l.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(l.date)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {staffDisplayName(l.staff)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            <span className="font-mono">{l.staff.employeeCode}</span> •{" "}
                            {l.staff.department}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-slate-700 whitespace-nowrap">
                          {l.checkInTime || "—"} / {l.checkOutTime || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={meta.variant} className="whitespace-nowrap">
                            {meta.short} — {meta.label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          {renderSourceBadge(l.source, l.isManualOverride)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                          {l.updateReason || l.remarks || "—"}
                        </td>
                        {isSuperAdmin && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEditStaff(l)}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "staff",
                                    id: l.id,
                                    name: staffDisplayName(l.staff),
                                    date: l.date,
                                    status: l.status,
                                  })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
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
        </Card>
      )}

      {/* Mark Student Attendance Modal */}
      <Modal
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        title="Mark Student Attendance"
        size="lg"
      >
        <form onSubmit={submitStudentAttendance} className="space-y-4">
          {!isSuperAdmin && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Note: Once saved, this attendance sheet is immediately locked. Only Super Admin can modify saved attendance.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Date *</Label>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Course *</Label>
              <Select
                value={courseId}
                onChange={(e) => {
                  setCourseId(e.target.value);
                  setSubjectId("");
                }}
                required
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                    {isSuperAdmin && c.college?.code ? ` (${c.college.code})` : ""}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Subject (or Daily)</Label>
              <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">Daily Attendance</option>
                {filteredSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div className="flex-1">
              <Label>Entry / Override Reason (Optional — recorded in Audit Logs)</Label>
              <Input
                placeholder="e.g., Morning roll call / Biometric correction"
                value={studentMarkReason}
                onChange={(e) => setStudentMarkReason(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const next: Record<string, AttendanceStatus> = {};
                for (const s of students) next[s.id] = "PRESENT";
                setStudentStatuses(next);
              }}
            >
              Mark All Present
            </Button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            {studentsLoading ? (
              <p className="p-4 text-xs text-slate-500">Loading students for this course...</p>
            ) : students.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                No enrolled students found for this course.
              </p>
            ) : (
              students.map((st) => (
                <div
                  key={st.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{st.fullName}</p>
                    <p className="text-slate-400 font-mono">{st.enrollmentNo}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Input
                      className="h-8 w-36 text-xs"
                      placeholder="Remark (opt.)"
                      value={studentRowRemarks[st.id] ?? ""}
                      onChange={(e) =>
                        setStudentRowRemarks({ ...studentRowRemarks, [st.id]: e.target.value })
                      }
                    />
                    <Select
                      className="w-36 h-8 text-xs"
                      value={studentStatuses[st.id] ?? "PRESENT"}
                      onChange={(e) =>
                        setStudentStatuses({
                          ...studentStatuses,
                          [st.id]: e.target.value as AttendanceStatus,
                        })
                      }
                    >
                      {STATUS_OPTIONS.map((code) => (
                        <option key={code} value={code}>
                          {STATUS_META[code].short} — {STATUS_META[code].label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMarkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || studentsLoading}>
              {submitting ? "Saving..." : "Save & Lock Attendance"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Mark Staff Attendance Modal (Super Admin Only) */}
      {isSuperAdmin && (
        <Modal
          open={staffMarkOpen}
          onClose={() => setStaffMarkOpen(false)}
          title="Mark Staff Attendance (Super Admin Manual Entry)"
          size="lg"
        >
          <form onSubmit={submitStaffAttendance} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Date *</Label>
                <Input
                  type="date"
                  value={staffDate}
                  onChange={(e) => setStaffDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Manual Entry / Override Reason</Label>
                <Input
                  placeholder="e.g., Missed punch / Field duty"
                  value={staffMarkReason}
                  onChange={(e) => setStaffMarkReason(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Entries saved here are flagged as{" "}
                <strong>Manual Override</strong> and protected from future biometric overwrites.
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const next: Record<string, AttendanceStatus> = {};
                  for (const s of staffList) next[s.id] = "PRESENT";
                  setStaffStatuses(next);
                }}
              >
                Mark All Present
              </Button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
              {staffList.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No active faculty or staff found.</p>
              ) : (
                staffList.map((st) => (
                  <div
                    key={st.id}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 truncate">
                        {staffDisplayName(st)}
                      </p>
                      <p className="text-slate-400">
                        <span className="font-mono">{st.employeeCode}</span> • {st.department}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Input
                        type="time"
                        title="Check-In Time"
                        className="h-8 w-28 text-xs"
                        value={staffCheckIns[st.id] ?? ""}
                        onChange={(e) =>
                          setStaffCheckIns({ ...staffCheckIns, [st.id]: e.target.value })
                        }
                      />
                      <Input
                        type="time"
                        title="Check-Out Time"
                        className="h-8 w-28 text-xs"
                        value={staffCheckOuts[st.id] ?? ""}
                        onChange={(e) =>
                          setStaffCheckOuts({ ...staffCheckOuts, [st.id]: e.target.value })
                        }
                      />
                      <Select
                        className="w-36 h-8 text-xs"
                        value={staffStatuses[st.id] ?? "PRESENT"}
                        onChange={(e) =>
                          setStaffStatuses({
                            ...staffStatuses,
                            [st.id]: e.target.value as AttendanceStatus,
                          })
                        }
                      >
                        {STATUS_OPTIONS.map((code) => (
                          <option key={code} value={code}>
                            {STATUS_META[code].short} — {STATUS_META[code].label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setStaffMarkOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Staff Attendance"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Staff Attendance Modal (Super Admin Only) */}
      {isSuperAdmin && (
        <Modal
          open={Boolean(editStaffTarget)}
          onClose={() => setEditStaffTarget(null)}
          title="Edit / Override Staff Attendance"
        >
          {editStaffTarget && (
            <form onSubmit={submitEditStaff} className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <p className="font-semibold text-slate-900">
                  {staffDisplayName(editStaffTarget.staff)}{" "}
                  <span className="font-mono text-slate-500">
                    ({editStaffTarget.staff.employeeCode})
                  </span>
                </p>
                <p className="text-slate-600 mt-0.5">
                  Date: {formatDate(editStaffTarget.date)} • Current:{" "}
                  {STATUS_META[editStaffTarget.status]?.label ?? editStaffTarget.status}
                </p>
                {(editStaffTarget.source === "BIOMETRIC" ||
                  editStaffTarget.source === "BIOMETRIC_EDITED") && (
                  <p className="mt-1 text-amber-700 font-medium">
                    Saving marks this record as a Biometric Override protected from future machine syncs.
                  </p>
                )}
              </div>
              <div>
                <Label>Status *</Label>
                <Select
                  value={editStaffStatus}
                  onChange={(e) => setEditStaffStatus(e.target.value as AttendanceStatus)}
                  required
                >
                  {STATUS_OPTIONS.map((code) => (
                    <option key={code} value={code}>
                      {STATUS_META[code].short} — {STATUS_META[code].label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Check-In Time</Label>
                  <Input
                    type="time"
                    value={editStaffIn}
                    onChange={(e) => setEditStaffIn(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Check-Out Time</Label>
                  <Input
                    type="time"
                    value={editStaffOut}
                    onChange={(e) => setEditStaffOut(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label>Remarks</Label>
                <Input
                  value={editStaffRemarks}
                  onChange={(e) => setEditStaffRemarks(e.target.value)}
                  placeholder="Optional note"
                />
              </div>
              <div>
                <Label>Reason for Update (Audit Log)</Label>
                <Input
                  value={editStaffReason}
                  onChange={(e) => setEditStaffReason(e.target.value)}
                  placeholder="e.g., Approved late arrival / Biometric mismatch"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditStaffTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Updating..." : "Save Update"}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* Edit Student Attendance Modal (Super Admin Only) */}
      {isSuperAdmin && (
        <Modal
          open={Boolean(editStudentTarget)}
          onClose={() => setEditStudentTarget(null)}
          title="Edit Student Attendance"
        >
          {editStudentTarget && (
            <form onSubmit={submitEditStudent} className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <p className="font-semibold text-slate-900">
                  {editStudentTarget.student.fullName}{" "}
                  <span className="font-mono text-slate-500">
                    ({editStudentTarget.student.enrollmentNo})
                  </span>
                </p>
                <p className="text-slate-600 mt-0.5">
                  Date: {formatDate(editStudentTarget.session.date)} •{" "}
                  {editStudentTarget.session.subject
                    ? editStudentTarget.session.subject.code
                    : "Daily Attendance"}
                </p>
              </div>
              <div>
                <Label>Status *</Label>
                <Select
                  value={editStudentStatus}
                  onChange={(e) => setEditStudentStatus(e.target.value as AttendanceStatus)}
                  required
                >
                  {STATUS_OPTIONS.map((code) => (
                    <option key={code} value={code}>
                      {STATUS_META[code].short} — {STATUS_META[code].label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Remarks</Label>
                <Input
                  value={editStudentRemarks}
                  onChange={(e) => setEditStudentRemarks(e.target.value)}
                  placeholder="Optional remark"
                />
              </div>
              <div>
                <Label>Reason for Update (Audit Log)</Label>
                <Input
                  value={editStudentReason}
                  onChange={(e) => setEditStudentReason(e.target.value)}
                  placeholder="e.g., Medical leave approved / Marking error"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditStudentTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Updating..." : "Save Update"}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* Delete Confirmation Modal (Super Admin Only) */}
      {isSuperAdmin && (
        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => {
            setDeleteTarget(null);
            setDeleteReason("");
          }}
          title="Delete Attendance Record"
        >
          {deleteTarget && (
            <div className="space-y-4">
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900">
                <p className="font-semibold">
                  Permanently delete this {deleteTarget.kind} attendance entry?
                </p>
                <p className="mt-1">
                  <strong>{deleteTarget.name}</strong> • {formatDate(deleteTarget.date)} •{" "}
                  Status: {STATUS_META[deleteTarget.status]?.label ?? deleteTarget.status}
                </p>
                <p className="mt-1 text-red-700">
                  This deletion will be permanently recorded in Audit Logs.
                </p>
              </div>
              <div>
                <Label>Reason for Deletion (Audit Log)</Label>
                <Input
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="e.g., Duplicate or wrong date entry"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeleteTarget(null);
                    setDeleteReason("");
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={submitting}
                  onClick={confirmDelete}
                >
                  {submitting ? "Deleting..." : "Delete Record"}
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
