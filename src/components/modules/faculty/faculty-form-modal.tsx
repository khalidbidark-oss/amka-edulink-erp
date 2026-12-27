"use client";

import * as React from "react";
import { AlertCircle, Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EMPLOYMENT_TYPES,
  FACULTY_CATEGORY_LABELS,
  FACULTY_DEPARTMENTS,
  FACULTY_DESIGNATIONS,
  FACULTY_SALUTATIONS,
  FACULTY_STATUS_LABELS,
} from "@/lib/faculty-constants";
import type { FacultyCategory, FacultyStatus } from "@prisma/client";

export function FacultyFormModal({
  open,
  mode,
  facultyId,
  isSuperAdmin,
  colleges,
  courses,
  masterCourses,
  onClose,
  onSuccess,
}: {
  open: boolean;
  mode: "create" | "edit";
  facultyId?: string | null;
  isSuperAdmin: boolean;
  colleges: Array<{ id: string; name: string; code: string }>;
  courses: Array<{ id: string; name: string; code: string; collegeId: string; masterCourseId: string | null }>;
  masterCourses: Array<{ id: string; name: string; code: string }>;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const [customDesig, setCustomDesig] = React.useState("");
  const [customDept, setCustomDept] = React.useState("");
  const [selectedCourseIds, setSelectedCourseIds] = React.useState<Set<string>>(new Set());
  const [subjectsTaught, setSubjectsTaught] = React.useState("");

  const [form, setForm] = React.useState({
    employeeCode: "",
    salutation: "Dr.",
    fullName: "",
    gender: "Male",
    dob: "",
    bloodGroup: "",
    facultyCategory: "TEACHING" as FacultyCategory,
    designation: "Assistant Professor",
    department: "Nursing",
    collegeId: "COMMON",
    qualification: "",
    specialization: "",
    experienceYears: "",
    joiningDate: new Date().toISOString().slice(0, 10),
    employmentType: "Full-Time",
    councilRegNo: "",
    phone: "",
    email: "",
    address: "",
    aadhaar: "",
    panNumber: "",
    monthlySalary: "",
    bankName: "",
    bankAccountNo: "",
    bankIfsc: "",
    bio: "",
    showOnWebsite: false,
    displayOrder: "100",
    status: "ACTIVE" as FacultyStatus,
  });

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setPhotoFile(null);
    setCustomDesig("");
    setCustomDept("");

    if (mode === "create") {
      setPhotoPreview(null);
      setSelectedCourseIds(new Set());
      setSubjectsTaught("");
      setForm({
        employeeCode: "",
        salutation: "Dr.",
        fullName: "",
        gender: "Male",
        dob: "",
        bloodGroup: "",
        facultyCategory: "TEACHING",
        designation: "Assistant Professor",
        department: "Nursing",
        collegeId: isSuperAdmin ? colleges[0]?.id ?? "COMMON" : colleges[0]?.id ?? "",
        qualification: "",
        specialization: "",
        experienceYears: "",
        joiningDate: new Date().toISOString().slice(0, 10),
        employmentType: "Full-Time",
        councilRegNo: "",
        phone: "",
        email: "",
        address: "",
        aadhaar: "",
        panNumber: "",
        monthlySalary: "",
        bankName: "",
        bankAccountNo: "",
        bankIfsc: "",
        bio: "",
        showOnWebsite: false,
        displayOrder: "100",
        status: "ACTIVE",
      });
      return;
    }

    if (!facultyId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/faculty/${facultyId}${isSuperAdmin ? "?revealAadhaar=1" : ""}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load faculty profile.");
        return j.data;
      })
      .then((d) => {
        if (cancelled) return;
        const stdDesig = FACULTY_DESIGNATIONS.includes(d.designation);
        const stdDept = FACULTY_DEPARTMENTS.includes(d.department);
        setCustomDesig(stdDesig ? "" : d.designation || "");
        setCustomDept(stdDept ? "" : d.department || "");
        setPhotoPreview(d.photoUrl ?? null);
        const ids = new Set<string>();
        let subj = "";
        for (const fc of d.facultyCourses ?? []) {
          if (fc.courseId) ids.add(fc.courseId);
          else if (fc.masterCourseId) ids.add(fc.masterCourseId);
          if (fc.subjectsTaught && !subj) subj = fc.subjectsTaught;
        }
        setSelectedCourseIds(ids);
        setSubjectsTaught(subj);
        setForm({
          employeeCode: d.employeeCode ?? "",
          salutation: d.salutation ?? "",
          fullName: d.fullName ?? "",
          gender: d.gender ?? "Male",
          dob: d.dob ? String(d.dob).slice(0, 10) : "",
          bloodGroup: d.bloodGroup ?? "",
          facultyCategory: d.facultyCategory ?? "TEACHING",
          designation: stdDesig ? d.designation : "Other",
          department: stdDept ? d.department : "Other (Custom)",
          collegeId: d.collegeId ?? "COMMON",
          qualification: d.qualification ?? "",
          specialization: d.specialization ?? "",
          experienceYears: d.experienceYears !== null && d.experienceYears !== undefined ? String(d.experienceYears) : "",
          joiningDate: d.joiningDate ? String(d.joiningDate).slice(0, 10) : "",
          employmentType: d.employmentType ?? "Full-Time",
          councilRegNo: d.councilRegNo ?? "",
          phone: d.phone ?? "",
          email: d.email ?? "",
          address: d.address ?? "",
          aadhaar: d.aadhaarNumber ?? "",
          panNumber: d.panNumber ?? "",
          monthlySalary: d.monthlySalary !== null && d.monthlySalary !== undefined ? String(d.monthlySalary) : "",
          bankName: d.bankName ?? "",
          bankAccountNo: d.bankAccountNo ?? "",
          bankIfsc: d.bankIfsc ?? "",
          bio: d.bio ?? "",
          showOnWebsite: Boolean(d.showOnWebsite),
          displayOrder: String(d.displayOrder ?? 100),
          status: d.status ?? "ACTIVE",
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
  }, [open, mode, facultyId, isSuperAdmin, colleges]);

  const selectableCourses = React.useMemo(() => {
    if (form.collegeId && form.collegeId !== "COMMON") {
      return courses
        .filter((c) => c.collegeId === form.collegeId)
        .map((c) => ({ id: c.id, name: c.name, code: c.code, isMaster: false, masterCourseId: c.masterCourseId }));
    }
    return masterCourses.map((m) => ({
      id: m.id,
      name: m.name,
      code: m.code,
      isMaster: true,
      masterCourseId: m.id,
    }));
  }, [form.collegeId, courses, masterCourses]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const effDesig = form.designation === "Other" ? customDesig.trim() : form.designation;
    const effDept = form.department === "Other (Custom)" ? customDept.trim() : form.department;
    if (!effDesig) {
      setError("Please specify a designation.");
      return;
    }
    if (!effDept) {
      setError("Please specify a department.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const courseAssignments = selectableCourses
        .filter((c) => selectedCourseIds.has(c.id))
        .map((c) => ({
          courseId: c.isMaster ? null : c.id,
          masterCourseId: c.masterCourseId ?? (c.isMaster ? c.id : null),
          subjectsTaught: subjectsTaught.trim() || null,
        }));

      const payload = {
        ...form,
        designation: effDesig,
        department: effDept,
        collegeId: form.collegeId === "COMMON" ? null : form.collegeId,
        experienceYears: form.experienceYears !== "" ? Number(form.experienceYears) : null,
        monthlySalary: form.monthlySalary !== "" ? Number(form.monthlySalary) : null,
        displayOrder: Number(form.displayOrder) || 100,
        aadhaar: form.aadhaar.replace(/\D/g, "") || undefined,
        courseAssignments,
      };

      const url = mode === "edit" && facultyId ? `/api/faculty/${facultyId}` : "/api/faculty";
      const method = mode === "edit" ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not save faculty profile.");
        toast.error(json.error || "Could not save faculty profile.");
        return;
      }

      const savedId = json.data?.id ?? facultyId;
      if (photoFile && savedId) {
        const fd = new FormData();
        fd.append("file", photoFile);
        const pRes = await fetch(`/api/faculty/${savedId}/photo`, { method: "POST", body: fd });
        if (!pRes.ok) {
          toast.warning("Profile saved, but photo upload failed.");
        }
      }

      toast.success(json.message || (mode === "edit" ? "Faculty updated!" : "Faculty added!"));
      onClose();
      await onSuccess();
    } catch {
      setError("Network error while saving faculty.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={mode === "edit" ? "Edit Faculty / Staff Profile" : "Add Faculty / Staff Member"}
      description="Auto-syncs with Attendance, Timetable, ID Cards, Payroll & optionally the Public Website."
      size="xl"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading profile...
        </div>
      ) : (
        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-5 text-xs">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Basic & Role Info */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-blue-900">
              1. Basic &amp; Role Information
            </h3>
            <div className="flex flex-wrap items-center gap-4">
              <div className="h-16 w-16 rounded-full border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                {photoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoPreview} alt="Preview" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-6 w-6 text-slate-400" />
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Camera className="h-3.5 w-3.5" /> Choose Passport Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setPhotoFile(f);
                    setPhotoPreview(URL.createObjectURL(f));
                  }}
                />
              </label>
              <span className="text-[11px] text-slate-400">JPG / PNG / WEBP (max 5 MB)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <Label>Salutation</Label>
                <Select value={form.salutation} onChange={(e) => setForm({ ...form, salutation: e.target.value })}>
                  <option value="">None</option>
                  {FACULTY_SALUTATIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label>Full Name *</Label>
                <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
              </div>
              <div>
                <Label>Emp Code {mode === "create" ? "(auto if blank)" : ""}</Label>
                <Input
                  value={form.employeeCode}
                  onChange={(e) => setForm({ ...form, employeeCode: e.target.value.toUpperCase() })}
                  disabled={!isSuperAdmin}
                  placeholder="FAC-2026-0001"
                  className="font-mono"
                />
              </div>
              <div>
                <Label>Category *</Label>
                <Select value={form.facultyCategory} onChange={(e) => setForm({ ...form, facultyCategory: e.target.value as FacultyCategory })}>
                  {(Object.keys(FACULTY_CATEGORY_LABELS) as FacultyCategory[]).map((k) => (
                    <option key={k} value={k}>{FACULTY_CATEGORY_LABELS[k]}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Designation *</Label>
                <Select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  {FACULTY_DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
                {form.designation === "Other" && (
                  <Input className="mt-1.5" placeholder="Custom designation" value={customDesig} onChange={(e) => setCustomDesig(e.target.value)} required />
                )}
              </div>
              <div>
                <Label>Department *</Label>
                <Select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                  {FACULTY_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
                {form.department === "Other (Custom)" && (
                  <Input className="mt-1.5" placeholder="Custom department" value={customDept} onChange={(e) => setCustomDept(e.target.value)} required />
                )}
              </div>
              <div>
                <Label>College Scope *</Label>
                <Select
                  value={form.collegeId}
                  onChange={(e) => {
                    setForm({ ...form, collegeId: e.target.value });
                    setSelectedCourseIds(new Set());
                  }}
                >
                  {isSuperAdmin && <option value="COMMON">All Affiliated Colleges / Common</option>}
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                </Select>
              </div>
              <div>
                <Label>Employment Type</Label>
                <Select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
                  {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>
              <div>
                <Label>Joining Date</Label>
                <Input type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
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
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as FacultyStatus })}>
                  {(Object.keys(FACULTY_STATUS_LABELS) as FacultyStatus[]).map((k) => (
                    <option key={k} value={k}>{FACULTY_STATUS_LABELS[k]}</option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          {/* Section 2: Academic, Courses & Registration */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-blue-900">
              2. Academic, Courses &amp; Council Registration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div><Label>Qualification *</Label><Input placeholder="e.g. Ph.D., MPT, M.Sc. Nursing" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} required /></div>
              <div><Label>Specialization</Label><Input placeholder="e.g. Musculoskeletal" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} /></div>
              <div><Label>Experience (Years)</Label><Input type="number" step="0.5" min={0} max={60} value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} /></div>
              <div><Label>Council / Univ. Reg. No.</Label><Input placeholder="KSNC / IAP / NCAHP / KMC" value={form.councilRegNo} onChange={(e) => setForm({ ...form, councilRegNo: e.target.value })} /></div>
            </div>
            <div>
              <Label>Assign Courses Taught (Tick-Mark Multi-Select)</Label>
              <div className="mt-1 flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 max-h-36 overflow-y-auto">
                {selectableCourses.length === 0 ? (
                  <p className="text-[11px] text-slate-500">No active courses mapped to this scope yet.</p>
                ) : (
                  selectableCourses.map((c) => {
                    const checked = selectedCourseIds.has(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                          checked ? "bg-blue-900 text-white border-blue-900" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={() =>
                            setSelectedCourseIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(c.id)) next.delete(c.id);
                              else next.add(c.id);
                              return next;
                            })
                          }
                        />
                        {checked ? "✓ " : ""}{c.name}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
            <div>
              <Label>Subjects Taught (optional)</Label>
              <Input value={subjectsTaught} onChange={(e) => setSubjectsTaught(e.target.value)} placeholder="e.g. Anatomy, Biomechanics, Community Nursing" />
            </div>
          </div>

          {/* Section 3: Private Contact, Identity & Payroll */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              3. Contact, Identity &amp; Payroll (Strictly Private — Never Shown on Website)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><Label>Phone / WhatsApp *</Label><Input name="fac_phone_x" autoComplete="off" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
              <div><Label>Email</Label><Input name="fac_email_x" autoComplete="off" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Optional" /></div>
              <div><Label>Monthly Salary (INR)</Label><Input type="number" min={0} value={form.monthlySalary} onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })} placeholder="Internal only" /></div>
              <div><Label>Aadhaar Number (12 digits, encrypted)</Label><Input name="fac_aadhaar_x" autoComplete="off" className="font-mono" value={form.aadhaar} onChange={(e) => setForm({ ...form, aadhaar: e.target.value.replace(/\D/g, "").slice(0, 12) })} placeholder={mode === "edit" ? "Leave blank to keep existing" : "Optional"} /></div>
              <div><Label>PAN Number</Label><Input className="font-mono uppercase" value={form.panNumber} onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })} /></div>
              <div><Label>Blood Group</Label><Input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} placeholder="e.g. O+" /></div>
              <div><Label>Bank Name</Label><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></div>
              <div><Label>Bank Account No.</Label><Input name="fac_bank_x" autoComplete="off" value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} /></div>
              <div><Label>Bank IFSC</Label><Input className="font-mono uppercase" value={form.bankIfsc} onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })} /></div>
            </div>
            <div><Label>Residential Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          </div>

          {/* Section 4: Public Website Settings */}
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-900">
              4. Public Website Directory Settings
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-emerald-950">
                <input
                  type="checkbox"
                  checked={form.showOnWebsite}
                  onChange={(e) => setForm({ ...form, showOnWebsite: e.target.checked })}
                  className="h-4 w-4 rounded"
                />
                <span>Show on Public Website (`/our-faculty` &amp; Homepage highlight)</span>
              </label>
              <div className="flex items-center gap-2">
                <Label className="mb-0">Display Order:</Label>
                <Input
                  type="number"
                  min={1}
                  max={9999}
                  value={form.displayOrder}
                  onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
                  className="w-20 h-8 bg-white"
                  title="Lower numbers appear first (e.g. 1 for Principal, 2 for Vice Principal)"
                />
              </div>
            </div>
            <div>
              <Label>Short Public Bio / Academic Highlights</Label>
              <Textarea rows={2} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Published publicly only when Show on Website is ON (never put phone/salary/ID here)." />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...</> : mode === "edit" ? "Save Changes" : "Add Faculty Member"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
