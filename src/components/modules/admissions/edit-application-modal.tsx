"use client";

import * as React from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import type { ApplicationStatus } from "@prisma/client";

export interface EditableAppSummary {
  id: string;
  applicationNo: string;
  status: ApplicationStatus;
  student: { id: string; enrollmentNo: string } | null;
}

export function EditApplicationModal({
  target,
  isSuperAdmin,
  colleges,
  courses,
  sessions,
  agents,
  onClose,
  onSuccess,
}: {
  target: EditableAppSummary | null;
  isSuperAdmin: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{ id: string; name: string; code: string; collegeId: string }>;
  sessions: Array<{ id: string; label: string; collegeId: string | null }>;
  agents: Array<{ id: string; agentCode: string; agencyName: string; fullName?: string }>;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    applicantName: "",
    guardianName: "",
    motherName: "",
    dob: "",
    gender: "Male",
    phone: "",
    email: "",
    collegeId: "",
    courseId: "",
    sessionId: "",
    agentId: "",
    address: "",
    city: "",
    state: "",
    tenthPercent: "",
    englishMarks: "",
    physicsMarks: "",
    chemistryMarks: "",
    biologyMarks: "",
    twelfthPercent: "",
    neetRank: "",
    aadhaar: "",
    status: "SUBMITTED" as ApplicationStatus,
    remarks: "",
  });

  React.useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/admissions/${target.id}${isSuperAdmin ? "?revealAadhaar=1" : ""}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load application.");
        return j.data;
      })
      .then((d) => {
        if (cancelled) return;
        setForm({
          applicantName: d.applicantName ?? "",
          guardianName: d.guardianName ?? "",
          motherName: d.motherName ?? "",
          dob: d.dob ? String(d.dob).slice(0, 10) : "",
          gender: d.gender ?? "Male",
          phone: d.phone ?? "",
          email: d.email ?? "",
          collegeId: d.collegeId ?? "",
          courseId: d.courseId ?? "",
          sessionId: d.sessionId ?? "",
          agentId: d.agentId ?? "",
          address: d.address ?? "",
          city: d.city ?? "",
          state: d.state ?? "",
          tenthPercent: d.tenthPercent !== null && d.tenthPercent !== undefined ? String(Number(d.tenthPercent)) : "",
          englishMarks: d.englishMarks !== null && d.englishMarks !== undefined ? String(Number(d.englishMarks)) : "",
          physicsMarks: d.physicsMarks !== null && d.physicsMarks !== undefined ? String(Number(d.physicsMarks)) : "",
          chemistryMarks: d.chemistryMarks !== null && d.chemistryMarks !== undefined ? String(Number(d.chemistryMarks)) : "",
          biologyMarks: d.biologyMarks !== null && d.biologyMarks !== undefined ? String(Number(d.biologyMarks)) : "",
          twelfthPercent: d.twelfthPercent !== null && d.twelfthPercent !== undefined ? String(Number(d.twelfthPercent)) : "",
          neetRank: d.neetRank ?? "",
          aadhaar: d.aadhaarNumber ?? "",
          status: d.status,
          remarks: d.remarks ?? "",
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Load error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target, isSuperAdmin]);

  const calc12th = React.useMemo(() => {
    const vals = [form.englishMarks, form.physicsMarks, form.chemistryMarks, form.biologyMarks];
    if (vals.some((v) => v === "")) return null;
    const nums = vals.map(Number);
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) return null;
    return Math.round((nums.reduce((a, b) => a + b, 0) / 400) * 10000) / 100;
  }, [form.englishMarks, form.physicsMarks, form.chemistryMarks, form.biologyMarks]);

  const colCourses = courses.filter((c) => !form.collegeId || c.collegeId === form.collegeId);
  const colSessions = sessions.filter((s) => !s.collegeId || !form.collegeId || s.collegeId === form.collegeId);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/admissions/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicantName: form.applicantName.trim(),
          guardianName: form.guardianName.trim(),
          motherName: form.motherName.trim(),
          dob: form.dob || null,
          gender: form.gender,
          phone: form.phone.trim(),
          email: form.email.trim(),
          collegeId: isSuperAdmin ? form.collegeId : undefined,
          courseId: form.courseId,
          sessionId: form.sessionId,
          agentId: form.agentId || null,
          address: form.address.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          tenthPercent: form.tenthPercent !== "" ? Number(form.tenthPercent) : null,
          englishMarks: form.englishMarks !== "" ? Number(form.englishMarks) : null,
          physicsMarks: form.physicsMarks !== "" ? Number(form.physicsMarks) : null,
          chemistryMarks: form.chemistryMarks !== "" ? Number(form.chemistryMarks) : null,
          biologyMarks: form.biologyMarks !== "" ? Number(form.biologyMarks) : null,
          twelfthPercent: calc12th !== null ? calc12th : form.twelfthPercent !== "" ? Number(form.twelfthPercent) : null,
          neetRank: form.neetRank.trim(),
          aadhaar: form.aadhaar.replace(/\D/g, "") || undefined,
          status: form.status,
          remarks: form.remarks.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not update application.");
        toast.error(json.error || "Could not update application.");
        return;
      }
      toast.success(json.message || "Application updated.");
      onClose();
      await onSuccess();
    } catch {
      setError("Network error while saving.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(target)}
      onClose={() => !saving && onClose()}
      title={target ? `Edit Application — ${target.applicationNo}` : "Edit Application"}
      description={
        target?.student
          ? `CONFIRMED — Saving automatically syncs linked Enrolled Student (${target.student.enrollmentNo}).`
          : "Update personal, college, course, marks, Aadhaar, status & remarks."
      }
      size="xl"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading application...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Applicant Name *</Label>
              <Input value={form.applicantName} onChange={(e) => setForm({ ...form, applicantName: e.target.value })} required />
            </div>
            <div>
              <Label>Father&apos;s Name</Label>
              <Input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
            </div>
            <div>
              <Label>Mother&apos;s Name</Label>
              <Input value={form.motherName} onChange={(e) => setForm({ ...form, motherName: e.target.value })} />
            </div>
            <div>
              <Label>Date of Birth</Label>
              <Input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
            </div>
            <div>
              <Label>Gender</Label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ApplicationStatus })}>
                {["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "WAITLISTED", "REJECTED", "CONFIRMED"].map((s) => (
                  <option key={s} value={s}>{s.replace("_", " ")}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Phone / WhatsApp *</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </div>
            <div className="sm:col-span-2">
              <Label>Email *</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
            {isSuperAdmin && (
              <div>
                <Label>College *</Label>
                <Select
                  value={form.collegeId}
                  onChange={(e) => {
                    const nextCol = e.target.value;
                    const matchCourse = courses.find((c) => c.collegeId === nextCol);
                    const matchSess = sessions.find((s) => !s.collegeId || s.collegeId === nextCol);
                    setForm({ ...form, collegeId: nextCol, courseId: matchCourse?.id ?? "", sessionId: matchSess?.id ?? form.sessionId });
                  }}
                  required
                >
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                </Select>
              </div>
            )}
            <div>
              <Label>Course *</Label>
              <Select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} required>
                {colCourses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Academic Session *</Label>
              <Select value={form.sessionId} onChange={(e) => setForm({ ...form, sessionId: e.target.value })} required>
                {colSessions.map((s) => <option key={s.id} value={s.id}>{s.label}{!s.collegeId ? " (Global)" : ""}</option>)}
              </Select>
            </div>
            <div>
              <Label>Assigned Agent</Label>
              <Select value={form.agentId} onChange={(e) => setForm({ ...form, agentId: e.target.value })}>
                <option value="">Direct Admission</option>
                {agents.map((ag) => <option key={ag.id} value={ag.id}>{ag.agentCode} — {ag.agencyName}</option>)}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
            <div><Label>10th %</Label><Input type="number" step="0.01" min={0} max={100} value={form.tenthPercent} onChange={(e) => setForm({ ...form, tenthPercent: e.target.value })} /></div>
            <div><Label>English</Label><Input type="number" step="0.01" min={0} max={100} value={form.englishMarks} onChange={(e) => setForm({ ...form, englishMarks: e.target.value })} /></div>
            <div><Label>Physics</Label><Input type="number" step="0.01" min={0} max={100} value={form.physicsMarks} onChange={(e) => setForm({ ...form, physicsMarks: e.target.value })} /></div>
            <div><Label>Chemistry</Label><Input type="number" step="0.01" min={0} max={100} value={form.chemistryMarks} onChange={(e) => setForm({ ...form, chemistryMarks: e.target.value })} /></div>
            <div><Label>Biology</Label><Input type="number" step="0.01" min={0} max={100} value={form.biologyMarks} onChange={(e) => setForm({ ...form, biologyMarks: e.target.value })} /></div>
            <div>
              <Label>12th %</Label>
              <Input
                type="number"
                step="0.01"
                value={calc12th !== null ? String(calc12th) : form.twelfthPercent}
                onChange={(e) => setForm({ ...form, twelfthPercent: e.target.value })}
                readOnly={calc12th !== null}
                className={calc12th !== null ? "bg-blue-50 font-bold text-blue-900" : ""}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><Label>NEET Rank</Label><Input value={form.neetRank} onChange={(e) => setForm({ ...form, neetRank: e.target.value })} placeholder="Optional" /></div>
            <div className="sm:col-span-2">
              <Label>Aadhaar Number {isSuperAdmin ? "(12 digits — leave blank to keep existing)" : "(update only)"}</Label>
              <Input value={form.aadhaar} onChange={(e) => setForm({ ...form, aadhaar: e.target.value.replace(/[^\d]/g, "").slice(0, 12) })} placeholder="12-digit Aadhaar" className="font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2"><Label>Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><Label>City / State</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="City" /></div>
          </div>

          <div>
            <Label>Remarks</Label>
            <Textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...</> : "Save Changes"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
