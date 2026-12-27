"use client";

import * as React from "react";
import {
  Bell,
  BookOpen,
  ClipboardList,
  ExternalLink,
  FileSpreadsheet,
  GraduationCap,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  buildNoticeWhatsAppText,
  MATERIAL_TYPE_LABELS,
  NOTICE_PRIORITY_META,
} from "@/lib/library-lms-2026";
import { cn, formatDate } from "@/lib/utils";

type TabId = "materials" | "assignments" | "notices";

interface CollegeOpt { id: string; name: string; code: string }
interface CourseOpt { id: string; name: string; code: string; collegeId: string }
interface SubjectOpt { id: string; code: string; name: string; courseId: string; academicYear: number }
interface MaterialRow {
  id: string;
  title: string;
  description: string | null;
  materialType: string;
  externalUrl: string | null;
  originalName: string | null;
  isPublished: boolean;
  createdAt: string;
  subject: { id: string; code: string; name: string; academicYear: number; course: { id: string; name: string; code: string } };
}
interface SubmissionRow {
  id: string;
  answerText: string | null;
  originalName: string | null;
  isLate: boolean;
  status: string;
  marksObtained: string | number | null;
  feedback: string | null;
  submittedAt: string;
  student: { id: string; fullName: string; enrollmentNo: string };
}
interface AssignmentRow {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  maxMarks: string | number;
  allowLateSubmission: boolean;
  college: { code: string; name: string };
  subject: { id: string; code: string; name: string; academicYear: number; course: { id: string; name: string; code: string } };
  submissions: SubmissionRow[];
}
interface NoticeRow {
  id: string;
  title: string;
  message: string;
  priority: string;
  createdAt: string;
  academicYear: number | null;
  college: { name: string; code: string };
  course: { name: string; code: string } | null;
}

export function LmsClient({
  userRole,
  isSuperAdmin,
  canManage,
}: {
  userRole: string;
  isSuperAdmin: boolean;
  canManage: boolean;
}) {
  const isStudent = userRole === "STUDENT";
  const [tab, setTab] = React.useState<TabId>("materials");
  const [loading, setLoading] = React.useState(true);

  const [colleges, setColleges] = React.useState<CollegeOpt[]>([]);
  const [courses, setCourses] = React.useState<CourseOpt[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOpt[]>([]);
  const [materials, setMaterials] = React.useState<MaterialRow[]>([]);
  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [notices, setNotices] = React.useState<NoticeRow[]>([]);

  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [courseFilter, setCourseFilter] = React.useState("");
  const [subjectFilter, setSubjectFilter] = React.useState("");

  // Modals
  const [matOpen, setMatOpen] = React.useState(false);
  const [matForm, setMatForm] = React.useState({ subjectId: "", title: "", description: "", materialType: "PDF_NOTES", externalUrl: "" });
  const [matFile, setMatFile] = React.useState<File | null>(null);
  const [savingMat, setSavingMat] = React.useState(false);

  const [asgOpen, setAsgOpen] = React.useState(false);
  const [asgForm, setAsgForm] = React.useState({ subjectId: "", title: "", description: "", dueAt: "", maxMarks: 10 });
  const [savingAsg, setSavingAsg] = React.useState(false);

  const [gradeTarget, setGradeTarget] = React.useState<AssignmentRow | null>(null);
  const [marksDraft, setMarksDraft] = React.useState<Record<string, { marks: string; fb: string }>>({});

  const [submitTarget, setSubmitTarget] = React.useState<AssignmentRow | null>(null);
  const [submitText, setSubmitText] = React.useState("");
  const [submitFile, setSubmitFile] = React.useState<File | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [noticeOpen, setNoticeOpen] = React.useState(false);
  const [nForm, setNForm] = React.useState({ collegeId: "", courseId: "", title: "", message: "", priority: "NORMAL" });
  const [savingNotice, setSavingNotice] = React.useState(false);

  const loadAll = React.useCallback(async (colId?: string) => {
    setLoading(true);
    try {
      const qs = colId ? `?collegeId=${encodeURIComponent(colId)}` : "";
      const res = await fetch(`/api/lms/meta${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return void toast.error(json.error || "Failed to load LMS.");
      setColleges(json.colleges || []);
      setCourses(json.courses || []);
      setSubjects(json.subjects || []);
      setMaterials(json.materials || []);
      setAssignments(json.assignments || []);
      setNotices(json.announcements || []);
    } finally { setLoading(false); }
  }, []);

  React.useEffect(() => { loadAll(collegeFilter); }, [loadAll, collegeFilter]);

  const filteredMaterials = React.useMemo(
    () => materials.filter((m) => (!courseFilter || m.subject.course.id === courseFilter) && (!subjectFilter || m.subject.id === subjectFilter)),
    [materials, courseFilter, subjectFilter]
  );
  const filteredAssignments = React.useMemo(
    () => assignments.filter((a) => (!courseFilter || a.subject.course.id === courseFilter) && (!subjectFilter || a.subject.id === subjectFilter)),
    [assignments, courseFilter, subjectFilter]
  );

  async function saveMaterial(e: React.FormEvent) {
    e.preventDefault();
    setSavingMat(true);
    try {
      const fd = new FormData();
      Object.entries(matForm).forEach(([k, v]) => fd.append(k, String(v)));
      if (matFile) fd.append("file", matFile);
      const res = await fetch("/api/lms/materials", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Upload failed.");
      toast.success("Study material published!");
      setMatOpen(false);
      setMatFile(null);
      await loadAll(collegeFilter);
    } finally { setSavingMat(false); }
  }

  async function togglePublished(m: MaterialRow) {
    await fetch(`/api/lms/materials/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublished: !m.isPublished }),
    });
    await loadAll(collegeFilter);
  }

  async function deleteMaterial(id: string) {
    if (!confirm("Delete this study material?")) return;
    const res = await fetch(`/api/lms/materials/${id}`, { method: "DELETE" });
    if (!res.ok) return void toast.error("Delete failed.");
    toast.success("Deleted.");
    await loadAll(collegeFilter);
  }

  async function saveAssignment(e: React.FormEvent) {
    e.preventDefault();
    setSavingAsg(true);
    try {
      const res = await fetch("/api/lms/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(asgForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not create assignment.");
      toast.success("Assignment created!");
      setAsgOpen(false);
      await loadAll(collegeFilter);
    } finally { setSavingAsg(false); }
  }

  async function saveGrade(sub: SubmissionRow) {
    const draft = marksDraft[sub.id];
    const marks = Number(draft?.marks ?? sub.marksObtained ?? 0);
    const res = await fetch(`/api/lms/submissions/${sub.id}/grade`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ marksObtained: marks, feedback: draft?.fb ?? sub.feedback ?? "" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Grade failed.");
    toast.success(`Saved grade for ${sub.student.fullName}!`);
    await loadAll(collegeFilter);
  }

  async function submitAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!submitTarget) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("answerText", submitText);
      if (submitFile) fd.append("file", submitFile);
      const res = await fetch(`/api/lms/assignments/${submitTarget.id}/submit`, { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Submission failed.");
      toast.success(json.message || "Assignment submitted!");
      setSubmitTarget(null);
      setSubmitText("");
      setSubmitFile(null);
      await loadAll(collegeFilter);
    } finally { setSubmitting(false); }
  }

  async function saveNotice(e: React.FormEvent) {
    e.preventDefault();
    setSavingNotice(true);
    try {
      const res = await fetch("/api/lms/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...nForm, collegeId: nForm.collegeId || collegeFilter || colleges[0]?.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Post failed.");
      toast.success("Announcement posted!");
      setNoticeOpen(false);
      await loadAll(collegeFilter);
    } finally { setSavingNotice(false); }
  }

  async function deleteNotice(id: string) {
    if (!confirm("Delete notice?")) return;
    await fetch(`/api/lms/announcements?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadAll(collegeFilter);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><GraduationCap className="h-7 w-7 text-blue-900" /> {isStudent ? "My Learning Portal (LMS)" : "LMS, Study Notes & Assignments"}</h1>
          <p className="text-sm text-slate-600">Subject-wise study notes, PPTs, recorded lectures, online assignments, grading &amp; batch notice board.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => loadAll(collegeFilter)} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      {!isStudent && (
        <Card className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select value={collegeFilter} onChange={(e) => { setCollegeFilter(e.target.value); setCourseFilter(""); setSubjectFilter(""); }}>
            <option value="">All Colleges</option>
            {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={courseFilter} onChange={(e) => { setCourseFilter(e.target.value); setSubjectFilter(""); }}>
            <option value="">All Courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)}>
            <option value="">All Subjects</option>
            {subjects.filter((s) => !courseFilter || s.courseId === courseFilter).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
        </Card>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {([
          { id: "materials", label: `1. Study Materials (${filteredMaterials.length})`, icon: BookOpen },
          { id: "assignments", label: `2. Assignments (${filteredAssignments.length})`, icon: ClipboardList },
          { id: "notices", label: `3. Batch Notice Board (${notices.length})`, icon: Bell },
        ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>).map((t) => {
          const I = t.icon;
          return <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer", tab === t.id ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}><I className="h-3.5 w-3.5" /> {t.label}</button>;
        })}
      </div>

      {tab === "materials" && (
        <div className="space-y-3">
          {canManage && <div className="flex justify-end"><Button size="sm" onClick={() => { setMatForm({ subjectId: subjects[0]?.id ?? "", title: "", description: "", materialType: "PDF_NOTES", externalUrl: "" }); setMatOpen(true); }}><Plus className="h-3.5 w-3.5" /> Upload Material / Link</Button></div>}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredMaterials.map((m) => (
              <Card key={m.id} className="p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="info">{MATERIAL_TYPE_LABELS[m.materialType] || m.materialType}</Badge>
                    {!isStudent && canManage && (
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => togglePublished(m)} className="text-[10px] font-bold text-slate-600 hover:underline cursor-pointer">{m.isPublished ? "Published" : "Hidden"}</button>
                        {isSuperAdmin && <button type="button" onClick={() => deleteMaterial(m.id)} className="p-1 text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>}
                      </div>
                    )}
                  </div>
                  <p className="font-bold text-sm text-slate-900">{m.title}</p>
                  <p className="text-[11px] text-blue-900 font-semibold">{m.subject.code} — {m.subject.name}</p>
                  {m.description && <p className="text-xs text-slate-600">{m.description}</p>}
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  {m.externalUrl && <a href={m.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:underline"><ExternalLink className="h-3.5 w-3.5" /> Open Link</a>}
                  {m.originalName && <span className="text-[11px] text-slate-500">📎 {m.originalName}</span>}
                </div>
              </Card>
            ))}
            {filteredMaterials.length === 0 && <Card className="p-8 col-span-full text-center text-xs text-slate-500">No study materials published yet.</Card>}
          </div>
        </div>
      )}

      {tab === "assignments" && (
        <div className="space-y-3">
          {canManage && <div className="flex justify-end"><Button size="sm" onClick={() => { setAsgForm({ subjectId: subjects[0]?.id ?? "", title: "", description: "", dueAt: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16), maxMarks: 10 }); setAsgOpen(true); }}><Plus className="h-3.5 w-3.5" /> Create Assignment</Button></div>}
          <div className="grid gap-3">
            {filteredAssignments.map((a) => {
              const mySub = isStudent ? a.submissions[0] : null;
              return (
                <Card key={a.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-bold text-sm text-slate-900">{a.title}</p>
                    <p className="text-xs text-blue-900 font-semibold">{a.subject.code} — {a.subject.name} · Max {Number(a.maxMarks)} Marks · Due: {formatDate(a.dueAt)}</p>
                    <p className="text-xs text-slate-600">{a.description}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 items-center shrink-0">
                    {isStudent ? (
                      <>
                        {mySub ? (
                          <Badge variant={mySub.marksObtained !== null ? "success" : "info"}>
                            {mySub.marksObtained !== null ? `Graded: ${Number(mySub.marksObtained)}/${Number(a.maxMarks)}` : "Submitted ✓"}
                          </Badge>
                        ) : null}
                        <Button size="sm" onClick={() => { setSubmitTarget(a); setSubmitText(mySub?.answerText || ""); }}><Upload className="h-3.5 w-3.5" /> {mySub ? "Resubmit" : "Upload & Submit"}</Button>
                      </>
                    ) : (
                      <>
                        <Badge variant="info">{a.submissions.length} Submitted</Badge>
                        <a href={`/api/exports/lms?assignmentId=${a.id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"><FileSpreadsheet className="h-3.5 w-3.5" /> Marks Excel</a>
                        <Button size="sm" onClick={() => setGradeTarget(a)}>View &amp; Grade</Button>
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
            {filteredAssignments.length === 0 && <Card className="p-8 text-center text-xs text-slate-500">No assignments posted yet.</Card>}
          </div>
        </div>
      )}

      {tab === "notices" && (
        <div className="space-y-3">
          {canManage && <div className="flex justify-end"><Button size="sm" onClick={() => { setNForm({ collegeId: collegeFilter || colleges[0]?.id || "", courseId: "", title: "", message: "", priority: "NORMAL" }); setNoticeOpen(true); }}><Plus className="h-3.5 w-3.5" /> Post Notice</Button></div>}
          <div className="grid gap-3">
            {notices.map((n) => {
              const pm = NOTICE_PRIORITY_META[n.priority] ?? NOTICE_PRIORITY_META.NORMAL;
              const wa = `https://wa.me/?text=${encodeURIComponent(buildNoticeWhatsAppText({ collegeName: n.college.name, title: n.title, message: n.message, priority: n.priority }))}`;
              return (
                <Card key={n.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", pm.badgeClass)}>{pm.label}</span>
                      <p className="font-bold text-sm text-slate-900">{n.title}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"><MessageCircle className="h-3 w-3" /> Share WA</a>
                      {isSuperAdmin && <button type="button" onClick={() => deleteNotice(n.id)} className="p-1 text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>}
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-line">{n.message}</p>
                  <p className="text-[10px] text-slate-500">{n.college.name} · {n.course?.name || "All Courses"} · {formatDate(n.createdAt)}</p>
                </Card>
              );
            })}
            {notices.length === 0 && <Card className="p-8 text-center text-xs text-slate-500">No batch notices posted yet.</Card>}
          </div>
        </div>
      )}

      {/* Modal: Study Material */}
      <Modal open={matOpen} onClose={() => setMatOpen(false)} title="Upload Study Material / Lecture Link" size="md">
        <form onSubmit={saveMaterial} className="space-y-3 text-xs">
          <div><Label>Subject *</Label><Select required value={matForm.subjectId} onChange={(e) => setMatForm((f) => ({ ...f, subjectId: e.target.value }))} className="mt-1">{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
          <div><Label>Title *</Label><Input required value={matForm.title} onChange={(e) => setMatForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" /></div>
          <div><Label>Type</Label><Select value={matForm.materialType} onChange={(e) => setMatForm((f) => ({ ...f, materialType: e.target.value }))} className="mt-1">{Object.entries(MATERIAL_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
          <div><Label>External Link (YouTube / Google Drive)</Label><Input placeholder="https://..." value={matForm.externalUrl} onChange={(e) => setMatForm((f) => ({ ...f, externalUrl: e.target.value }))} className="mt-1" /></div>
          <div><Label>Upload PDF / PPT / Doc (Optional)</Label><Input type="file" accept=".pdf,.ppt,.pptx,.doc,.docx,image/*" onChange={(e) => setMatFile(e.target.files?.[0] ?? null)} className="mt-1" /></div>
          <div><Label>Description</Label><Input value={matForm.description} onChange={(e) => setMatForm((f) => ({ ...f, description: e.target.value }))} className="mt-1" /></div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setMatOpen(false)}>Cancel</Button><Button type="submit" disabled={savingMat}>{savingMat ? "Uploading..." : "Publish"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Assignment */}
      <Modal open={asgOpen} onClose={() => setAsgOpen(false)} title="Create Subject Assignment" size="md">
        <form onSubmit={saveAssignment} className="space-y-3 text-xs">
          <div><Label>Subject *</Label><Select required value={asgForm.subjectId} onChange={(e) => setAsgForm((f) => ({ ...f, subjectId: e.target.value }))} className="mt-1">{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></div>
          <div><Label>Title *</Label><Input required value={asgForm.title} onChange={(e) => setAsgForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Due Date *</Label><Input type="datetime-local" required value={asgForm.dueAt} onChange={(e) => setAsgForm((f) => ({ ...f, dueAt: e.target.value }))} className="mt-1" /></div>
            <div><Label>Max Marks *</Label><Input type="number" required min={1} value={asgForm.maxMarks} onChange={(e) => setAsgForm((f) => ({ ...f, maxMarks: Number(e.target.value) }))} className="mt-1" /></div>
          </div>
          <div><Label>Instructions *</Label><textarea required rows={3} value={asgForm.description} onChange={(e) => setAsgForm((f) => ({ ...f, description: e.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" /></div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setAsgOpen(false)}>Cancel</Button><Button type="submit" disabled={savingAsg}>{savingAsg ? "Creating..." : "Post Assignment"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Grade Submissions */}
      <Modal open={Boolean(gradeTarget)} onClose={() => setGradeTarget(null)} title={`Submissions — ${gradeTarget?.title || ""}`} size="xl">
        <div className="space-y-3 text-xs">
          {gradeTarget && gradeTarget.submissions.length === 0 ? (
            <p className="py-8 text-center text-slate-500">No students have submitted yet.</p>
          ) : (
            (gradeTarget?.submissions ?? []).map((sub) => {
              const draft = marksDraft[sub.id] ?? { marks: sub.marksObtained !== null ? String(sub.marksObtained) : "", fb: sub.feedback || "" };
              return (
                <div key={sub.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-bold">{sub.student.fullName} <span className="font-mono text-slate-500">({sub.student.enrollmentNo})</span></p>
                    <Badge variant={sub.isLate ? "warning" : "success"}>{sub.isLate ? "Late" : "On Time"}</Badge>
                  </div>
                  {sub.answerText && <p className="text-slate-700 bg-slate-50 rounded p-2">{sub.answerText}</p>}
                  {sub.originalName && <p className="text-[11px] text-blue-800">📎 {sub.originalName}</p>}
                  <div className="flex flex-wrap gap-2 items-center">
                    <Input type="number" min={0} max={Number(gradeTarget?.maxMarks ?? 100)} placeholder="Marks" value={draft.marks} onChange={(e) => setMarksDraft((d) => ({ ...d, [sub.id]: { ...draft, marks: e.target.value } }))} className="h-8 w-24" />
                    <Input placeholder="Grade remarks / feedback" value={draft.fb} onChange={(e) => setMarksDraft((d) => ({ ...d, [sub.id]: { ...draft, fb: e.target.value } }))} className="h-8 flex-1" />
                    <Button size="sm" onClick={() => saveGrade(sub)}>Save Grade</Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Modal>

      {/* Modal: Student Submit Assignment */}
      <Modal open={Boolean(submitTarget)} onClose={() => setSubmitTarget(null)} title={`Submit — ${submitTarget?.title || ""}`} size="md">
        <form onSubmit={submitAssignment} className="space-y-3 text-xs">
          <div><Label>Your Answer / Notes</Label><textarea rows={4} value={submitText} onChange={(e) => setSubmitText(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" /></div>
          <div><Label>Attach PDF / Photo (Optional)</Label><Input type="file" accept=".pdf,image/*" onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)} className="mt-1" /></div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setSubmitTarget(null)}>Cancel</Button><Button type="submit" disabled={submitting}>{submitting ? "Submitting..." : "Submit Assignment"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Notice */}
      <Modal open={noticeOpen} onClose={() => setNoticeOpen(false)} title="Post Batch Announcement / Notice" size="md">
        <form onSubmit={saveNotice} className="space-y-3 text-xs">
          <div><Label>Title *</Label><Input required value={nForm.title} onChange={(e) => setNForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Course (Optional)</Label><Select value={nForm.courseId} onChange={(e) => setNForm((f) => ({ ...f, courseId: e.target.value }))} className="mt-1"><option value="">All Courses</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <div><Label>Priority</Label><Select value={nForm.priority} onChange={(e) => setNForm((f) => ({ ...f, priority: e.target.value }))} className="mt-1"><option value="NORMAL">Normal</option><option value="IMPORTANT">Important</option><option value="URGENT">Urgent</option></Select></div>
          </div>
          <div><Label>Message *</Label><textarea required rows={4} value={nForm.message} onChange={(e) => setNForm((f) => ({ ...f, message: e.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" /></div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setNoticeOpen(false)}>Cancel</Button><Button type="submit" disabled={savingNotice}>{savingNotice ? "Posting..." : "Post Notice"}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
