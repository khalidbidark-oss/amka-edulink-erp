"use client";

import * as React from "react";
import { Plus, Trash2, Clock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { DAY_LABELS } from "@/lib/validators/phase4";

interface SlotRow {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomNo: string;
  course: { id: string; code: string; name: string };
  subject: { id: string; code: string; name: string };
  teacher: { id: string; fullName: string } | null;
}

export function TimetableClient({ canWrite }: { canWrite: boolean }) {
  const [slots, setSlots] = React.useState<SlotRow[]>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [subjects, setSubjects] = React.useState<Array<{ id: string; code: string; name: string; course: { id: string } }>>([]);
  const [staff, setStaff] = React.useState<Array<{ id: string; fullName: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [slotModal, setSlotModal] = React.useState(false);
  const [subModal, setSubModal] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    courseId: "", subjectId: "", teacherId: "", dayOfWeek: "1", startTime: "09:30", endTime: "10:30", roomNo: "Room-101",
  });
  const [subForm, setSubForm] = React.useState({ courseId: "", code: "", name: "", semester: "1" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/timetable");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load timetable");
      setSlots(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    if (canWrite) {
      fetch("/api/courses?all=true").then((r) => r.json()).then((j) => { setCourses(j.data ?? []); }).catch(() => undefined);
      fetch("/api/academics/subjects").then((r) => r.json()).then((j) => setSubjects(j.data ?? [])).catch(() => undefined);
      fetch("/api/academics/staff").then((r) => r.json()).then((j) => setStaff(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canWrite]);

  async function saveSlot(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/timetable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, dayOfWeek: Number(form.dayOfWeek), teacherId: form.teacherId || null }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Clash detected or invalid slot"); return; }
      toast.success("Class slot added (zero clashes detected)");
      setSlotModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function saveSubject(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/academics/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...subForm, semester: Number(subForm.semester) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not create subject"); return; }
      toast.success("Subject added");
      setSubModal(false);
      fetch("/api/academics/subjects").then((r) => r.json()).then((j) => setSubjects(j.data ?? []));
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteSlot(id: string) {
    if (!confirm("Remove this timetable slot?")) return;
    const res = await fetch(`/api/timetable/${id}`, { method: "DELETE" });
    if (res.ok) { toast.success("Slot removed"); load(); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Class Timetable</h1>
          <p className="mt-1 text-sm text-slate-500">
            Weekly schedule with automatic server-side room, teacher, and batch clash detection.
          </p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setSubForm({ courseId: courses[0]?.id ?? "", code: "", name: "", semester: "1" }); setSubModal(true); }}>
              <Plus className="h-4 w-4" /> Subject
            </Button>
            <Button onClick={() => { setForm({ ...form, courseId: courses[0]?.id ?? "", subjectId: subjects[0]?.id ?? "", teacherId: staff[0]?.id ?? "" }); setSlotModal(true); }}>
              <Plus className="h-4 w-4" /> Add Class Slot
            </Button>
          </div>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {loading ? (
        <Card><TableSkeleton rows={4} cols={5} /></Card>
      ) : slots.length === 0 ? (
        <Card><EmptyState title="No classes scheduled" description="Add timetable slots — clashes for rooms, teachers, or batches are rejected automatically." /></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((day) => {
            const daySlots = slots.filter((s) => s.dayOfWeek === day);
            if (daySlots.length === 0) return null;
            return (
              <Card key={day} className="overflow-hidden">
                <div className="bg-slate-50 border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800">
                  {DAY_LABELS[day]}
                </div>
                <div className="divide-y divide-slate-100">
                  {daySlots.map((s) => (
                    <div key={s.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                          <Clock className="h-3.5 w-3.5" /> {s.startTime} – {s.endTime}
                        </span>
                        {canWrite && (
                          <button type="button" onClick={() => deleteSlot(s.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="font-semibold text-slate-900">{s.subject.name}</p>
                      <p className="text-slate-500">{s.teacher?.fullName ?? "TBA"} · Room {s.roomNo}</p>
                      <Badge variant="info">{s.course.code}</Badge>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={slotModal} onClose={() => setSlotModal(false)} title="Schedule Class Slot" description="Server automatically blocks overlapping teacher, room, or batch timings.">
        <form onSubmit={saveSlot} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Course *</Label><Select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} required>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</Select></div>
            <div><Label>Subject *</Label><Select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} required>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
            <div><Label>Faculty</Label><Select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}><option value="">TBA</option>{staff.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}</Select></div>
            <div><Label>Day *</Label><Select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })}>{Object.entries(DAY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
            <div><Label>Start Time *</Label><Input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} required /></div>
            <div><Label>End Time *</Label><Input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} required /></div>
            <div className="col-span-2"><Label>Room / Lab *</Label><Input value={form.roomNo} onChange={(e) => setForm({ ...form, roomNo: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSlotModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Checking clashes..." : "Save Slot"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={subModal} onClose={() => setSubModal(false)} title="Add Subject">
        <form onSubmit={saveSubject} className="space-y-4">
          <div><Label>Course *</Label><Select value={subForm.courseId} onChange={(e) => setSubForm({ ...subForm, courseId: e.target.value })} required>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Code *</Label><Input value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value.toUpperCase() })} placeholder="BCA-103" required /></div>
            <div><Label>Semester</Label><Input type="number" min={1} max={12} value={subForm.semester} onChange={(e) => setSubForm({ ...subForm, semester: e.target.value })} required /></div>
          </div>
          <div><Label>Subject Name *</Label><Input value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} required /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSubModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Save Subject</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
