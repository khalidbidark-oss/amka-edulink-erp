"use client";

import * as React from "react";
import { Plus, Lock, FileText, Award, TicketCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDate } from "@/lib/utils";

interface ExamRow {
  id: string;
  name: string;
  isPublished: boolean;
  isLocked: boolean;
  course: { id: string; code: string; name: string };
  session: { id: string; label: string };
  college: { code: string };
  schedules: Array<{
    id: string;
    examDate: string;
    startTime: string;
    endTime: string;
    roomNo: string;
    maxMarks: string;
    passMarks: string;
    subject: { id: string; code: string; name: string };
    _count: { marks: number };
  }>;
  admitCards: Array<{ id: string; seatNo: string; student: { fullName: string; enrollmentNo: string } }>;
  results: Array<{
    id: string;
    totalMarks: string;
    maxTotal: string;
    percentage: string;
    overallGrade: string;
    resultStatus: string;
    student: { fullName: string; enrollmentNo: string };
  }>;
}

export function ExamsClient({
  canManage,
  canEnterMarks,
  canPublish,
}: {
  canManage: boolean;
  canEnterMarks: boolean;
  canPublish: boolean;
}) {
  const [exams, setExams] = React.useState<ExamRow[]>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string }>>([]);
  const [sessions, setSessions] = React.useState<Array<{ id: string; label: string }>>([]);
  const [subjects, setSubjects] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [examModal, setExamModal] = React.useState(false);
  const [schedExamId, setSchedExamId] = React.useState<string | null>(null);
  const [marksTarget, setMarksTarget] = React.useState<{ examId: string; scheduleId: string; subject: string; maxMarks: string } | null>(null);
  const [markInputs, setMarkInputs] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);

  const [examForm, setExamForm] = React.useState({ courseId: "", sessionId: "", name: "" });
  const [schedForm, setSchedForm] = React.useState({ subjectId: "", examDate: "", startTime: "10:00", endTime: "13:00", roomNo: "Hall-A", maxMarks: "100", passMarks: "40" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/exams");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load exams");
      setExams(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    if (canManage || canEnterMarks) {
      fetch("/api/courses?all=true").then((r) => r.json()).then((j) => setCourses(j.data ?? [])).catch(() => undefined);
      fetch("/api/sessions?all=true").then((r) => r.json()).then((j) => setSessions(j.data ?? [])).catch(() => undefined);
      fetch("/api/academics/subjects").then((r) => r.json()).then((j) => setSubjects(j.data ?? [])).catch(() => undefined);
      fetch("/api/students?limit=100").then((r) => r.json()).then((j) => setStudents(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canManage, canEnterMarks]);

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/exams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(examForm) });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to create exam"); return; }
      toast.success("Exam created");
      setExamModal(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function addSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!schedExamId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/exams/${schedExamId}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...schedForm, maxMarks: Number(schedForm.maxMarks), passMarks: Number(schedForm.passMarks) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to add schedule"); return; }
      toast.success("Exam schedule added");
      setSchedExamId(null);
      load();
    } finally { setSubmitting(false); }
  }

  async function issueAdmitCards(examId: string) {
    const res = await fetch(`/api/exams/${examId}/admit-cards`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) { toast.error(json.error || "Failed to issue admit cards"); return; }
    toast.success(`Issued ${json.issued} admit card(s)`);
    load();
  }

  async function saveMarks(e: React.FormEvent) {
    e.preventDefault();
    if (!marksTarget) return;
    const entries = students.map((s) => ({
      studentId: s.id,
      marksObtained: Number(markInputs[s.id] ?? 0),
      isAbsent: false,
    }));
    setSubmitting(true);
    try {
      const res = await fetch(`/api/exams/${marksTarget.examId}/marks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId: marksTarget.scheduleId, entries }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Marks entry blocked"); return; }
      toast.success("Marks saved & graded");
      setMarksTarget(null);
      load();
    } finally { setSubmitting(false); }
  }

  async function publishResult(exam: ExamRow) {
    if (!confirm(`Publish and permanently LOCK results for "${exam.name}"? Marks cannot be edited afterwards.`)) return;
    const res = await fetch(`/api/exams/${exam.id}/publish`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) { toast.error(json.error || "Publish failed"); return; }
    toast.success(`Results published & locked for ${json.studentsPublished} student(s)!`);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Examinations &amp; Results</h1>
          <p className="mt-1 text-sm text-slate-500">
            Exam schedules, admit card PDFs, marks entry with auto-grading, result locking &amp; marksheet PDFs.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => { setExamForm({ courseId: courses[0]?.id ?? "", sessionId: sessions[0]?.id ?? "", name: "" }); setExamModal(true); }}>
            <Plus className="h-4 w-4" /> Create Exam
          </Button>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {loading ? (
        <Card><TableSkeleton rows={3} cols={4} /></Card>
      ) : exams.length === 0 ? (
        <Card><EmptyState title="No examinations found" description="Create an exam to schedule papers, issue admit cards, and publish results." /></Card>
      ) : (
        <div className="space-y-5">
          {exams.map((exam) => (
            <Card key={exam.id} className="overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{exam.name}</h2>
                    <Badge variant="info">{exam.college.code} · {exam.course.code}</Badge>
                    {exam.isLocked ? (
                      <Badge variant="success"><Lock className="h-3 w-3 mr-1" /> Published &amp; Locked</Badge>
                    ) : (
                      <Badge variant="warning">Draft / Open</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Session: {exam.session.label}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canManage && !exam.isLocked && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => { setSchedForm({ ...schedForm, subjectId: subjects[0]?.id ?? "" }); setSchedExamId(exam.id); }}>
                        <Plus className="h-3.5 w-3.5" /> Paper
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => issueAdmitCards(exam.id)}>
                        <TicketCheck className="h-3.5 w-3.5" /> Issue Admit Cards
                      </Button>
                    </>
                  )}
                  {canPublish && !exam.isLocked && (
                    <Button size="sm" onClick={() => publishResult(exam)}>
                      <Lock className="h-3.5 w-3.5" /> Publish &amp; Lock
                    </Button>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* Schedules */}
                {exam.schedules.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-slate-500 uppercase border-b border-slate-100">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Subject</th>
                          <th className="py-2 pr-3 font-medium">Date &amp; Time</th>
                          <th className="py-2 pr-3 font-medium">Room</th>
                          <th className="py-2 pr-3 font-medium">Marks</th>
                          {canEnterMarks && !exam.isLocked && <th className="py-2 text-right font-medium">Entry</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {exam.schedules.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 pr-3 font-semibold text-slate-900">{s.subject.code} — {s.subject.name}</td>
                            <td className="py-2.5 pr-3 text-slate-600">{formatDate(s.examDate)} · {s.startTime}–{s.endTime}</td>
                            <td className="py-2.5 pr-3 text-slate-600">{s.roomNo}</td>
                            <td className="py-2.5 pr-3 text-slate-600">Max {Number(s.maxMarks)} (Pass {Number(s.passMarks)})</td>
                            {canEnterMarks && !exam.isLocked && (
                              <td className="py-2.5 text-right">
                                <Button variant="outline" size="sm" onClick={() => { setMarkInputs({}); setMarksTarget({ examId: exam.id, scheduleId: s.id, subject: s.subject.name, maxMarks: s.maxMarks }); }}>
                                  Enter Marks
                                </Button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Admit Cards */}
                {exam.admitCards.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {exam.admitCards.map((ac) => (
                      <a key={ac.id} href={`/api/pdf/admit-cards/${ac.id}`} target="_blank" rel="noreferrer">
                        <Button variant="outline" size="sm">
                          <FileText className="h-3.5 w-3.5" /> Admit Card · {ac.student.fullName} ({ac.seatNo})
                        </Button>
                      </a>
                    ))}
                  </div>
                )}

                {/* Published Results */}
                {exam.results.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"><Award className="h-3.5 w-3.5 text-blue-700" /> Published Marksheets</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {exam.results.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                          <div>
                            <p className="font-semibold text-slate-900">{r.student.fullName}</p>
                            <p className="text-slate-500">{Number(r.totalMarks)}/{Number(r.maxTotal)} ({Number(r.percentage).toFixed(1)}%) · Grade {r.overallGrade}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={r.resultStatus === "PASS" ? "success" : "danger"}>{r.resultStatus}</Badge>
                            <a href={`/api/pdf/marksheets/${r.id}`} target="_blank" rel="noreferrer">
                              <Button size="sm" variant="outline">Marksheet PDF</Button>
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={examModal} onClose={() => setExamModal(false)} title="Create Examination">
        <form onSubmit={createExam} className="space-y-4">
          <div><Label>Exam Name *</Label><Input value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} placeholder="Semester 2 End Exam" required /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Course *</Label><Select value={examForm.courseId} onChange={(e) => setExamForm({ ...examForm, courseId: e.target.value })} required>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</Select></div>
            <div><Label>Session *</Label><Select value={examForm.sessionId} onChange={(e) => setExamForm({ ...examForm, sessionId: e.target.value })} required>{sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setExamModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Create</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(schedExamId)} onClose={() => setSchedExamId(null)} title="Add Exam Paper Schedule">
        <form onSubmit={addSchedule} className="space-y-4">
          <div><Label>Subject *</Label><Select value={schedForm.subjectId} onChange={(e) => setSchedForm({ ...schedForm, subjectId: e.target.value })} required>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Date *</Label><Input type="date" value={schedForm.examDate} onChange={(e) => setSchedForm({ ...schedForm, examDate: e.target.value })} required /></div>
            <div><Label>Room *</Label><Input value={schedForm.roomNo} onChange={(e) => setSchedForm({ ...schedForm, roomNo: e.target.value })} required /></div>
            <div><Label>Start Time</Label><Input type="time" value={schedForm.startTime} onChange={(e) => setSchedForm({ ...schedForm, startTime: e.target.value })} required /></div>
            <div><Label>End Time</Label><Input type="time" value={schedForm.endTime} onChange={(e) => setSchedForm({ ...schedForm, endTime: e.target.value })} required /></div>
            <div><Label>Max Marks</Label><Input type="number" value={schedForm.maxMarks} onChange={(e) => setSchedForm({ ...schedForm, maxMarks: e.target.value })} required /></div>
            <div><Label>Pass Marks</Label><Input type="number" value={schedForm.passMarks} onChange={(e) => setSchedForm({ ...schedForm, passMarks: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSchedExamId(null)}>Cancel</Button><Button type="submit" disabled={submitting}>Add Paper</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(marksTarget)} onClose={() => setMarksTarget(null)} title={`Marks Entry — ${marksTarget?.subject ?? ""}`}>
        <form onSubmit={saveMarks} className="space-y-4">
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            {students.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div><p className="font-semibold text-slate-800">{s.fullName}</p><p className="text-slate-400 font-mono">{s.enrollmentNo}</p></div>
                <Input type="number" min={0} max={Number(marksTarget?.maxMarks ?? 100)} className="w-24 h-8 text-xs" value={markInputs[s.id] ?? ""} onChange={(e) => setMarkInputs({ ...markInputs, [s.id]: e.target.value })} placeholder={`/ ${marksTarget?.maxMarks}`} required />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setMarksTarget(null)}>Cancel</Button><Button type="submit" disabled={submitting}>Save Marks</Button></div>
        </form>
      </Modal>
    </div>
  );
}
