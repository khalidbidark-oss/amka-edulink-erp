"use client";

import * as React from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import type { StudentStatus } from "@prisma/client";

const STUDENT_STATUS_OPTIONS: Array<{ value: StudentStatus; label: string }> = [
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
  { value: "ON_HOLD", label: "On Hold" },
  { value: "WITHDRAWN", label: "Withdrawn / TC Issued" },
  { value: "GRADUATED", label: "Completed / Graduated" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "DROPPED", label: "Dropped" },
];

export function StudentFormModal({
  open,
  mode,
  studentId,
  isSuperAdmin,
  colleges,
  courses,
  sessions,
  agents,
  onClose,
  onSuccess,
}: {
  open: boolean;
  mode: "create" | "edit";
  studentId?: string | null;
  isSuperAdmin: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{ id: string; name: string; code: string; collegeId: string }>;
  sessions: Array<{ id: string; label: string; collegeId: string | null }>;
  agents: Array<{ id: string; agentCode: string; agencyName: string }>;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    fullName: "",
    guardianName: "",
    motherName: "",
    dob: "",
    gender: "Male",
    bloodGroup: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    state: "",
    enrollmentNo: "",
    collegeId: "",
    courseId: "",
    sessionId: "",
    currentSemester: "1st Year",
    currentYear: 1,
    isKarnatakaStudent: "NON_KARNATAKA" as "NON_KARNATAKA" | "KARNATAKA",
    autoAssignFees: true,
    tuitionDiscountAmount: "0",
    tuitionDiscountReason: "",
    tenthPercent: "",
    twelfthPercent: "",
    neetRank: "",
    agentId: "",
    aadhaar: "",
    status: "ACTIVE" as StudentStatus,
    remarks: "",
  });

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === "create") {
      const defCol = colleges[0]?.id ?? "";
      const defCourse = courses.find((c) => c.collegeId === defCol)?.id ?? "";
      const defSession = sessions.find((s) => !s.collegeId || s.collegeId === defCol)?.id ?? "";
      setForm({
        fullName: "",
        guardianName: "",
        motherName: "",
        dob: "",
        gender: "Male",
        bloodGroup: "",
        phone: "",
        email: "",
        address: "",
        city: "",
        state: "",
        enrollmentNo: "",
        collegeId: defCol,
        courseId: defCourse,
        sessionId: defSession,
        currentSemester: "1st Year",
        currentYear: 1,
        isKarnatakaStudent: "NON_KARNATAKA",
        autoAssignFees: true,
        tuitionDiscountAmount: "0",
        tuitionDiscountReason: "",
        tenthPercent: "",
        twelfthPercent: "",
        neetRank: "",
        agentId: "",
        aadhaar: "",
        status: "ACTIVE",
        remarks: "",
      });
      return;
    }

    if (!studentId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/students/${studentId}${isSuperAdmin ? "?revealAadhaar=1" : ""}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load student.");
        return j.data;
      })
      .then((d) => {
        if (cancelled) return;
        setForm({
          fullName: d.fullName ?? "",
          guardianName: d.guardianName ?? "",
          motherName: d.motherName ?? "",
          dob: d.dob ? String(d.dob).slice(0, 10) : "",
          gender: d.gender ?? "Male",
          bloodGroup: d.bloodGroup ?? "",
          phone: d.phone ?? "",
          email: d.email ?? "",
          address: d.address ?? "",
          city: d.city ?? "",
          state: d.state ?? "",
          enrollmentNo: d.enrollmentNo ?? "",
          collegeId: d.collegeId ?? "",
          courseId: d.courseId ?? "",
          sessionId: d.sessionId ?? "",
          currentSemester: d.currentSemester ?? "",
          currentYear: Number(d.currentYear || 1),
          isKarnatakaStudent: d.isKarnatakaStudent === true ? "KARNATAKA" : "NON_KARNATAKA",
          autoAssignFees: false,
          tuitionDiscountAmount: "0",
          tuitionDiscountReason: "",
          tenthPercent: d.tenthPercent !== null && d.tenthPercent !== undefined ? String(Number(d.tenthPercent)) : "",
          twelfthPercent: d.twelfthPercent !== null && d.twelfthPercent !== undefined ? String(Number(d.twelfthPercent)) : "",
          neetRank: d.neetRank ?? "",
          agentId: d.agentId ?? "",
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
  }, [open, mode, studentId, isSuperAdmin, colleges, courses, sessions]);

  const colCourses = courses.filter((c) => !form.collegeId || c.collegeId === form.collegeId);
  const colSessions = sessions.filter((s) => !s.collegeId || !form.collegeId || s.collegeId === form.collegeId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        guardianName: form.guardianName.trim(),
        motherName: form.motherName.trim(),
        dob: form.dob || undefined,
        gender: form.gender,
        bloodGroup: form.bloodGroup.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        enrollmentNo: isSuperAdmin || mode === "create" ? form.enrollmentNo.trim() || undefined : undefined,
        collegeId: isSuperAdmin || mode === "create" ? form.collegeId : undefined,
        courseId: form.courseId,
        sessionId: form.sessionId,
        currentSemester: form.currentSemester.trim(),
        currentYear: Number(form.currentYear || 1),
        isKarnatakaStudent: form.isKarnatakaStudent === "KARNATAKA",
        ...(mode === "create"
          ? {
              autoAssignFees: form.autoAssignFees,
              tuitionDiscountAmount: Number(form.tuitionDiscountAmount) || 0,
              tuitionDiscountReason: form.tuitionDiscountReason.trim(),
            }
          : {}),
        tenthPercent: form.tenthPercent !== "" ? Number(form.tenthPercent) : null,
        twelfthPercent: form.twelfthPercent !== "" ? Number(form.twelfthPercent) : null,
        neetRank: form.neetRank.trim(),
        agentId: form.agentId || null,
        aadhaar: form.aadhaar.replace(/\D/g, "") || undefined,
        status: form.status,
        remarks: form.remarks.trim(),
      };

      const url = mode === "edit" && studentId ? `/api/students/${studentId}` : "/api/students";
      const method = mode === "edit" ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not save student.");
        toast.error(json.error || "Could not save student.");
        return;
      }
      toast.success(json.message || (mode === "edit" ? "Student updated!" : "Student enrolled!"));
      onClose();
      await onSuccess();
    } catch {
      setError("Network error while saving student.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={mode === "edit" ? "Edit Enrolled Student" : "Direct Enroll Student"}
      description="Changes automatically sync across Fees, Hostel & Transport, ID Cards, and Admissions."
      size="xl"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading student details...
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><Label>Full Name *</Label><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></div>
            <div><Label>Father&apos;s Name</Label><Input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} /></div>
            <div><Label>Mother&apos;s Name</Label><Input value={form.motherName} onChange={(e) => setForm({ ...form, motherName: e.target.value })} /></div>
            <div><Label>Date of Birth</Label><Input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} /></div>
            <div>
              <Label>Gender</Label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </Select>
            </div>
            <div><Label>Blood Group</Label><Input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} placeholder="e.g. B+" /></div>
            <div><Label>Phone / WhatsApp *</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
            <div className="sm:col-span-2"><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Optional (auto-generated if blank)" /></div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div>
              <Label>Enrollment No. {mode === "create" ? "(auto if blank)" : isSuperAdmin ? "*" : ""}</Label>
              <Input
                value={form.enrollmentNo}
                onChange={(e) => setForm({ ...form, enrollmentNo: e.target.value })}
                disabled={mode === "edit" && !isSuperAdmin}
                placeholder="Auto-generated"
                className="font-mono"
              />
            </div>
            {(isSuperAdmin || mode === "create") && (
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
                <option value="">Select course...</option>
                {colCourses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Academic Session *</Label>
              <Select value={form.sessionId} onChange={(e) => setForm({ ...form, sessionId: e.target.value })} required>
                <option value="">Select session...</option>
                {colSessions.map((s) => <option key={s.id} value={s.id}>{s.label}{!s.collegeId ? " (Global)" : ""}</option>)}
              </Select>
            </div>
            <div>
              <Label>Academic Year *</Label>
              <Select
                value={String(form.currentYear)}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  const lbl = y === 1 ? "1st Year" : y === 2 ? "2nd Year" : y === 3 ? "3rd Year" : `${y}th Year`;
                  setForm({ ...form, currentYear: y, currentSemester: lbl });
                }}
              >
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={String(y)}>
                    {y === 1 ? "1st Year" : y === 2 ? "2nd Year" : y === 3 ? "3rd Year" : `${y}th Year`}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Domicile (Eligibility Fee)</Label>
              <Select
                value={form.isKarnatakaStudent}
                onChange={(e) =>
                  setForm({
                    ...form,
                    isKarnatakaStudent: e.target.value as "NON_KARNATAKA" | "KARNATAKA",
                  })
                }
              >
                <option value="NON_KARNATAKA">Non-Karnataka / Other Board</option>
                <option value="KARNATAKA">Karnataka Local (Exempt Eligible Flag)</option>
              </Select>
            </div>
            <div>
              <Label>Assigned Agent</Label>
              <Select value={form.agentId} onChange={(e) => setForm({ ...form, agentId: e.target.value })}>
                <option value="">Direct Admission</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.agentCode} — {a.agencyName}</option>)}
              </Select>
            </div>
            <div>
              <Label>Student Status</Label>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}>
                {STUDENT_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
            <div><Label>NEET Rank</Label><Input value={form.neetRank} onChange={(e) => setForm({ ...form, neetRank: e.target.value })} placeholder="Optional" /></div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div><Label>10th %</Label><Input type="number" step="0.01" min={0} max={100} value={form.tenthPercent} onChange={(e) => setForm({ ...form, tenthPercent: e.target.value })} /></div>
            <div><Label>12th %</Label><Input type="number" step="0.01" min={0} max={100} value={form.twelfthPercent} onChange={(e) => setForm({ ...form, twelfthPercent: e.target.value })} /></div>
            <div className="sm:col-span-2">
              <Label>Aadhaar Number (12 digits, encrypted in DB)</Label>
              <Input value={form.aadhaar} onChange={(e) => setForm({ ...form, aadhaar: e.target.value.replace(/[^\d]/g, "").slice(0, 12) })} placeholder={mode === "edit" ? "Leave blank to keep existing" : "12-digit Aadhaar"} className="font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2"><Label>Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><Label>City</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
          </div>

          {mode === "create" && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5 text-xs">
              <label className="flex items-start gap-2 cursor-pointer text-emerald-950">
                <input
                  type="checkbox"
                  checked={form.autoAssignFees}
                  onChange={(e) => setForm({ ...form, autoAssignFees: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded"
                />
                <span>
                  <strong>Auto-assign Course Year-Wise Itemized Fees</strong> (College/Tuition, Registration, Eligibility, Library, Sports, ID Card &amp; Dress)
                </span>
              </label>
              {form.autoAssignFees && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-6">
                  <div>
                    <Label>Tuition Fee Concession / Discount (INR)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={form.tuitionDiscountAmount}
                      onChange={(e) => setForm({ ...form, tuitionDiscountAmount: e.target.value })}
                      className="bg-white h-8"
                      placeholder="0 (applies to Tuition only)"
                    />
                  </div>
                  <div>
                    <Label>Concession Reason (optional)</Label>
                    <Input
                      value={form.tuitionDiscountReason}
                      onChange={(e) => setForm({ ...form, tuitionDiscountReason: e.target.value })}
                      className="bg-white h-8"
                      placeholder="e.g., Merit Scholarship"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <Label>Remarks</Label>
            <Textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...</> : mode === "edit" ? "Save Changes" : "Enroll Student"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
