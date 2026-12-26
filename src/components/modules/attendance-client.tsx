"use client";

import * as React from "react";
import { AlertTriangle, Download, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDate } from "@/lib/utils";
import type { AttendanceStatus, UserRole } from "@prisma/client";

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

export function AttendanceClient({
  role,
  canMark,
  canExport,
}: {
  role: UserRole;
  canMark: boolean;
  canExport: boolean;
}) {
  const [tab, setTab] = React.useState<"students" | "staff">("students");
  const [summary, setSummary] = React.useState<AttSummary[]>([]);
  const [alerts, setAlerts] = React.useState<AttSummary[]>([]);
  const [staffLogs, setStaffLogs] = React.useState<Array<{ id: string; date: string; status: string; staff: { employeeCode: string; fullName: string; department: string } }>>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [subjects, setSubjects] = React.useState<Array<{ id: string; code: string; name: string; course: { id: string } }>>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string; course: { code: string } }>>([]);
  const [staffList, setStaffList] = React.useState<Array<{ id: string; fullName: string; employeeCode: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [markOpen, setMarkOpen] = React.useState(false);
  const [staffMarkOpen, setStaffMarkOpen] = React.useState(false);
  const [date, setDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [courseId, setCourseId] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [statuses, setStatuses] = React.useState<Record<string, AttendanceStatus>>({});
  const [submitting, setSubmitting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [stuRes, stfRes] = await Promise.all([
        fetch("/api/attendance/students"),
        role === "STUDENT" ? Promise.resolve(null) : fetch("/api/attendance/staff"),
      ]);
      const stuJson = await stuRes.json();
      if (!stuRes.ok) throw new Error(stuJson.error || "Failed to load attendance");
      setSummary(stuJson.summary ?? []);
      setAlerts(stuJson.lowAttendanceAlerts ?? []);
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
    if (canMark) {
      fetch("/api/courses?all=true").then((r) => r.json()).then((j) => { setCourses(j.data ?? []); setCourseId(j.data?.[0]?.id ?? ""); }).catch(() => undefined);
      fetch("/api/academics/subjects").then((r) => r.json()).then((j) => setSubjects(j.data ?? [])).catch(() => undefined);
      fetch("/api/students?limit=100").then((r) => r.json()).then((j) => setStudents(j.data ?? [])).catch(() => undefined);
      fetch("/api/academics/staff").then((r) => r.json()).then((j) => setStaffList(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canMark]);

  async function submitStudentAttendance(e: React.FormEvent) {
    e.preventDefault();
    const entries = students.map((s) => ({
      studentId: s.id,
      status: statuses[s.id] ?? "PRESENT",
    }));
    if (entries.length === 0) { toast.error("No students available to mark."); return; }
    setSubmitting(true);
    try {
      const res = await fetch("/api/attendance/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, subjectId: subjectId || null, date, entries }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save attendance"); return; }
      toast.success("Student attendance saved");
      setMarkOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitStaffAttendance(e: React.FormEvent) {
    e.preventDefault();
    const entries = staffList.map((s) => ({ staffId: s.id, status: statuses[s.id] ?? "PRESENT" }));
    if (entries.length === 0) { toast.error("No staff found."); return; }
    setSubmitting(true);
    try {
      const res = await fetch("/api/attendance/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, entries }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save staff attendance"); return; }
      toast.success("Staff attendance saved");
      setStaffMarkOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Attendance &amp; Alerts</h1>
          <p className="mt-1 text-sm text-slate-500">
            Daily &amp; subject-wise student attendance, staff logs, and automatic &lt;75% low-attendance alerts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && (
            <a href="/api/exports/attendance">
              <Button variant="outline"><Download className="h-4 w-4" /> Export Excel</Button>
            </a>
          )}
          {canMark && (
            <>
              <Button variant="outline" onClick={() => { setStatuses({}); setStaffMarkOpen(true); }}>
                <Plus className="h-4 w-4" /> Mark Staff
              </Button>
              <Button onClick={() => { setStatuses({}); setMarkOpen(true); }}>
                <Plus className="h-4 w-4" /> Mark Students
              </Button>
            </>
          )}
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-semibold">Low Attendance Alert ({alerts.length} student{alerts.length > 1 ? "s" : ""} below 75%)</p>
            <p className="mt-0.5 text-amber-800">
              {alerts.map((a) => `${a.fullName} (${a.percent}%)`).join(", ")}
            </p>
          </div>
        </div>
      )}

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "students" ? "default" : "ghost"} size="sm" onClick={() => setTab("students")}>
          Student Attendance ({summary.length})
        </Button>
        {role !== "STUDENT" && (
          <Button variant={tab === "staff" ? "default" : "ghost"} size="sm" onClick={() => setTab("staff")}>
            Staff Attendance ({staffLogs.length})
          </Button>
        )}
      </div>

      <Card>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : tab === "students" ? (
          summary.length === 0 ? (
            <EmptyState title="No attendance records yet" description="Mark daily or subject-wise student attendance to generate reports." />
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
                      <td className="px-5 py-3.5"><Badge variant="info">{s.courseCode}</Badge></td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">{s.attended} / {s.total}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-bold text-slate-900">{s.percent}%</td>
                      <td className="px-5 py-3.5">
                        <Badge variant={s.isLow ? "danger" : "success"}>{s.isLow ? "Low (<75%)" : "Healthy"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : staffLogs.length === 0 ? (
          <EmptyState title="No staff attendance logs" description="Mark daily staff attendance using the button above." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Staff</th>
                  <th className="px-5 py-3 font-medium">Department</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDate(l.date)}</td>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{l.staff.fullName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{l.staff.employeeCode}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{l.staff.department}</td>
                    <td className="px-5 py-3"><Badge variant={l.status === "PRESENT" ? "success" : "warning"}>{l.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={markOpen} onClose={() => setMarkOpen(false)} title="Mark Student Attendance" size="lg">
        <form onSubmit={submitStudentAttendance} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><Label>Date *</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
            <div>
              <Label>Course *</Label>
              <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Subject (or Daily)</Label>
              <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">Daily Attendance</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </Select>
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            {students.map((st) => (
              <div key={st.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">{st.fullName}</p>
                  <p className="text-slate-400 font-mono">{st.enrollmentNo}</p>
                </div>
                <Select
                  className="w-32 h-8 text-xs"
                  value={statuses[st.id] ?? "PRESENT"}
                  onChange={(e) => setStatuses({ ...statuses, [st.id]: e.target.value as AttendanceStatus })}
                >
                  <option value="PRESENT">Present</option>
                  <option value="ABSENT">Absent</option>
                  <option value="LATE">Late</option>
                  <option value="LEAVE">Leave</option>
                </Select>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMarkOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Attendance"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={staffMarkOpen} onClose={() => setStaffMarkOpen(false)} title="Mark Staff Attendance">
        <form onSubmit={submitStaffAttendance} className="space-y-4">
          <div><Label>Date *</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            {staffList.map((st) => (
              <div key={st.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">{st.fullName}</p>
                  <p className="text-slate-400 font-mono">{st.employeeCode}</p>
                </div>
                <Select
                  className="w-32 h-8 text-xs"
                  value={statuses[st.id] ?? "PRESENT"}
                  onChange={(e) => setStatuses({ ...statuses, [st.id]: e.target.value as AttendanceStatus })}
                >
                  <option value="PRESENT">Present</option>
                  <option value="ABSENT">Absent</option>
                  <option value="LATE">Late</option>
                  <option value="LEAVE">Leave</option>
                </Select>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStaffMarkOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Staff Attendance"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
