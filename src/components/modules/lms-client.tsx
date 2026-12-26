"use client";

import * as React from "react";
import { Plus, ExternalLink, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDateTime } from "@/lib/utils";

interface MaterialItem {
  id: string;
  title: string;
  description: string | null;
  externalUrl: string | null;
  originalName: string | null;
  subject: { code: string; name: string; course: { code: string } };
  createdAt: string;
}

interface AssignmentItem {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  maxMarks: string;
  subject: { code: string; name: string };
  submissions: Array<{
    id: string;
    answerText: string | null;
    marksObtained: string | null;
    feedback: string | null;
    student: { fullName: string; enrollmentNo: string };
  }>;
}

export function LmsClient({
  canManage,
  canSubmit,
}: {
  canManage: boolean;
  canSubmit: boolean;
}) {
  const [tab, setTab] = React.useState<"materials" | "assignments">("materials");
  const [materials, setMaterials] = React.useState<MaterialItem[]>([]);
  const [assignments, setAssignments] = React.useState<AssignmentItem[]>([]);
  const [subjects, setSubjects] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [matModal, setMatModal] = React.useState(false);
  const [asnModal, setAsnModal] = React.useState(false);
  const [submitTarget, setSubmitTarget] = React.useState<AssignmentItem | null>(null);
  const [answerText, setAnswerText] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const [matForm, setMatForm] = React.useState({ subjectId: "", title: "", description: "", externalUrl: "" });
  const [asnForm, setAsnForm] = React.useState({ subjectId: "", title: "", description: "", dueAt: "", maxMarks: "25" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, aRes] = await Promise.all([
        fetch("/api/lms/materials"),
        fetch("/api/lms/assignments"),
      ]);
      const mJson = await mRes.json();
      if (!mRes.ok) throw new Error(mJson.error || "Failed to load materials");
      setMaterials(mJson.data ?? []);
      const aJson = await aRes.json();
      if (aRes.ok) setAssignments(aJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    if (canManage) {
      fetch("/api/academics/subjects").then((r) => r.json()).then((j) => setSubjects(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canManage]);

  async function saveMaterial(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/lms/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(matForm),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not upload material"); return; }
      toast.success("Study material published");
      setMatModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function saveAssignment(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/lms/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...asnForm, maxMarks: Number(asnForm.maxMarks) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not create assignment"); return; }
      toast.success("Assignment created");
      setAsnModal(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!submitTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/lms/assignments/${submitTarget.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerText }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Submission failed"); return; }
      toast.success("Assignment submitted!");
      setSubmitTarget(null);
      setAnswerText("");
      load();
    } finally {
      setSubmitting(false);
    }
  }

  async function gradeSubmission(subId: string, maxMarks: string) {
    const raw = prompt(`Enter marks (out of ${maxMarks}):`, maxMarks);
    if (raw === null) return;
    const marksObtained = Number(raw);
    const res = await fetch(`/api/lms/submissions/${subId}/grade`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ marksObtained, feedback: "Evaluated" }),
    });
    const json = await res.json();
    if (!res.ok) { toast.error(json.error || "Grading failed"); return; }
    toast.success("Submission graded");
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">LMS &amp; Assignments</h1>
          <p className="mt-1 text-sm text-slate-500">
            Share lecture notes, post assignments, collect student submissions, and record grades.
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setMatForm({ subjectId: subjects[0]?.id ?? "", title: "", description: "", externalUrl: "" }); setMatModal(true); }}>
              <Plus className="h-4 w-4" /> Study Material
            </Button>
            <Button onClick={() => { setAsnForm({ subjectId: subjects[0]?.id ?? "", title: "", description: "", dueAt: "", maxMarks: "25" }); setAsnModal(true); }}>
              <Plus className="h-4 w-4" /> Assignment
            </Button>
          </div>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "materials" ? "default" : "ghost"} size="sm" onClick={() => setTab("materials")}>
          Study Materials ({materials.length})
        </Button>
        <Button variant={tab === "assignments" ? "default" : "ghost"} size="sm" onClick={() => setTab("assignments")}>
          Assignments ({assignments.length})
        </Button>
      </div>

      <Card>
        {loading ? (
          <TableSkeleton rows={4} cols={4} />
        ) : tab === "materials" ? (
          materials.length === 0 ? (
            <EmptyState title="No study materials uploaded" description="Publish lecture notes or links for your subjects." />
          ) : (
            <div className="divide-y divide-slate-100">
              {materials.map((m) => (
                <div key={m.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-5">
                  <div>
                    <p className="font-semibold text-slate-900">{m.title}</p>
                    <p className="text-xs text-slate-500">{m.description}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge variant="info">{m.subject.code}</Badge>
                      <span className="text-[11px] text-slate-400">{formatDateTime(m.createdAt)}</span>
                    </div>
                  </div>
                  {m.externalUrl && (
                    <a href={m.externalUrl} target="_blank" rel="noreferrer">
                      <Button variant="outline" size="sm"><ExternalLink className="h-3.5 w-3.5" /> Open Link</Button>
                    </a>
                  )}
                </div>
              ))}
            </div>
          )
        ) : assignments.length === 0 ? (
          <EmptyState title="No assignments posted" description="Create an assignment for students to submit." />
        ) : (
          <div className="divide-y divide-slate-200">
            {assignments.map((a) => (
              <div key={a.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{a.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{a.description}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="info">{a.subject.code}</Badge>
                      <span className="text-slate-500">Due: {formatDateTime(a.dueAt)}</span>
                      <span className="text-slate-500">Max Marks: {Number(a.maxMarks)}</span>
                    </div>
                  </div>
                  {canSubmit && (
                    <Button size="sm" onClick={() => { setSubmitTarget(a); setAnswerText(a.submissions[0]?.answerText ?? ""); }}>
                      <Send className="h-3.5 w-3.5" /> {a.submissions.length > 0 ? "Update Submission" : "Submit"}
                    </Button>
                  )}
                </div>
                {a.submissions.length > 0 && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200 divide-y divide-slate-200">
                    {a.submissions.map((sub) => (
                      <div key={sub.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                        <div>
                          <p className="font-semibold text-slate-800">{sub.student.fullName} ({sub.student.enrollmentNo})</p>
                          <p className="text-slate-500">{sub.answerText}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {sub.marksObtained !== null ? (
                            <Badge variant="success">{Number(sub.marksObtained)} / {Number(a.maxMarks)}</Badge>
                          ) : (
                            <Badge variant="warning">Pending Grade</Badge>
                          )}
                          {canManage && (
                            <Button variant="outline" size="sm" onClick={() => gradeSubmission(sub.id, a.maxMarks)}>Grade</Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={matModal} onClose={() => setMatModal(false)} title="Publish Study Material">
        <form onSubmit={saveMaterial} className="space-y-4">
          <div><Label>Subject *</Label><Select value={matForm.subjectId} onChange={(e) => setMatForm({ ...matForm, subjectId: e.target.value })} required>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
          <div><Label>Title *</Label><Input value={matForm.title} onChange={(e) => setMatForm({ ...matForm, title: e.target.value })} required /></div>
          <div><Label>Description</Label><Textarea rows={2} value={matForm.description} onChange={(e) => setMatForm({ ...matForm, description: e.target.value })} /></div>
          <div><Label>Resource Link (URL)</Label><Input type="url" placeholder="https://..." value={matForm.externalUrl} onChange={(e) => setMatForm({ ...matForm, externalUrl: e.target.value })} /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setMatModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Publish</Button></div>
        </form>
      </Modal>

      <Modal open={asnModal} onClose={() => setAsnModal(false)} title="Create Assignment">
        <form onSubmit={saveAssignment} className="space-y-4">
          <div><Label>Subject *</Label><Select value={asnForm.subjectId} onChange={(e) => setAsnForm({ ...asnForm, subjectId: e.target.value })} required>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
          <div><Label>Title *</Label><Input value={asnForm.title} onChange={(e) => setAsnForm({ ...asnForm, title: e.target.value })} required /></div>
          <div><Label>Instructions *</Label><Textarea rows={3} value={asnForm.description} onChange={(e) => setAsnForm({ ...asnForm, description: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Due Date *</Label><Input type="datetime-local" value={asnForm.dueAt} onChange={(e) => setAsnForm({ ...asnForm, dueAt: e.target.value })} required /></div>
            <div><Label>Max Marks</Label><Input type="number" min={1} value={asnForm.maxMarks} onChange={(e) => setAsnForm({ ...asnForm, maxMarks: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setAsnModal(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Post Assignment</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(submitTarget)} onClose={() => setSubmitTarget(null)} title={`Submit — ${submitTarget?.title ?? ""}`}>
        <form onSubmit={submitAssignment} className="space-y-4">
          <div><Label>Your Answer / Submission Link *</Label><Textarea rows={4} value={answerText} onChange={(e) => setAnswerText(e.target.value)} required /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSubmitTarget(null)}>Cancel</Button><Button type="submit" disabled={submitting}>Submit</Button></div>
        </form>
      </Modal>
    </div>
  );
}
