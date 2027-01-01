"use client";

import * as React from "react";
import {
  CheckCircle2,
  Download,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import {
  AcademicCascadeSelector,
  fetchMasterOptions,
  type AcademicCascadeValue,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";
import {
  SmartPhotoUploader,
  type EnhancedPhotoResult,
} from "@/components/shared/SmartPhotoUploader";
import { DynamicFormFieldsSection } from "@/components/shared/DynamicFormFieldsSection";

export type UnifiedRegistrationMode =
  | "PUBLIC"
  | "DIRECT_ENROLL"
  | "AGENT_SUBMIT"
  | "ONLINE_ADMISSION";

export interface PublicCourseOption {
  id: string;
  code: string;
  name: string;
  department?: string | null;
  level?: string | null;
  durationLabel?: string | null;
}

export interface UnifiedAgentOption {
  id: string;
  agentCode: string;
  agencyName: string;
}

export function UnifiedStudentRegistrationForm({
  mode,
  submitUrl,
  publicCourses = [],
  initialCourseId,
  agents = [],
  agentBannerLabel,
  defaultPhone,
  whatsappNumber,
  brandName = "AMKA EduLink",
  onSuccess,
  onCancel,
}: {
  mode: UnifiedRegistrationMode;
  submitUrl?: string;
  publicCourses?: PublicCourseOption[];
  initialCourseId?: string;
  agents?: UnifiedAgentOption[];
  agentBannerLabel?: string;
  defaultPhone?: string | null;
  whatsappNumber?: string | null;
  brandName?: string;
  onSuccess?: (result: {
    id?: string;
    referenceId?: string;
    enrollmentNo?: string;
    mode: UnifiedRegistrationMode;
  }) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const isPublic = mode === "PUBLIC";
  const isDirectEnroll = mode === "DIRECT_ENROLL";
  const isAgentSubmit = mode === "AGENT_SUBMIT";

  const [cascade, setCascade] = React.useState<AcademicCascadeValue>({
    collegeId: "",
    sessionId: "",
    courseId: isPublic ? publicCourses[0]?.id ?? "" : "",
    department: "",
    year: "1",
    subjectId: "",
  });

  // Master options for AGENT_SUBMIT (Department + Master Course ONLY, NO College dropdown!)
  const [masterOptions, setMasterOptions] = React.useState<MasterOptionsPayload | null>(null);
  const [agentDept, setAgentDept] = React.useState("ALL");
  const [agentMasterCourseId, setAgentMasterCourseId] = React.useState("");
  const [agentSessionId, setAgentSessionId] = React.useState("");
  const [agentAdmissionYear, setAgentAdmissionYear] = React.useState("1");
  const [agentQuotedStudentFee, setAgentQuotedStudentFee] = React.useState("");
  const [agentFeePackageNotes, setAgentFeePackageNotes] = React.useState("");
  const [agentFixedRatesMap, setAgentFixedRatesMap] = React.useState<
    Record<string, { year1FixedRateInr: number; subsequentYearRateInr: number | null }>
  >({});

  React.useEffect(() => {
    if (!isAgentSubmit) return;
    let mounted = true;
    fetchMasterOptions(false).then((data) => {
      if (!mounted || !data) return;
      setMasterOptions(data);
      const currentSession =
        data.academic_sessions.find((s) => s.is_current) ?? data.academic_sessions[0];
      if (currentSession) setAgentSessionId(currentSession.id);
    });
    fetch("/api/agent-portal/fixed-rates", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((fr) => {
        if (!mounted || !fr || !Array.isArray(fr.rates)) return;
        const map: Record<string, { year1FixedRateInr: number; subsequentYearRateInr: number | null }> = {};
        for (const item of fr.rates) {
          map[item.masterCourseId] = {
            year1FixedRateInr: Number(item.year1FixedRateInr || 0),
            subsequentYearRateInr:
              item.subsequentYearRateInr !== null ? Number(item.subsequentYearRateInr) : null,
          };
        }
        setAgentFixedRatesMap(map);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isAgentSubmit]);

  const agentFilteredCourses = React.useMemo(() => {
    const all = masterOptions?.master_courses ?? [];
    if (!agentDept || agentDept === "ALL") return all;
    return all.filter((c) => c.department === agentDept);
  }, [masterOptions, agentDept]);

  const selectedAgentMasterCourse = React.useMemo(
    () => (masterOptions?.master_courses ?? []).find((c) => c.id === agentMasterCourseId) ?? null,
    [masterOptions, agentMasterCourseId]
  );

  const agentAvailableYears = React.useMemo(() => {
    if (selectedAgentMasterCourse?.available_years?.length) {
      return selectedAgentMasterCourse.available_years;
    }
    return [
      { year: 1, label: "1st Year" },
      { year: 2, label: "2nd Year" },
      { year: 3, label: "3rd Year" },
      { year: 4, label: "4th Year" },
    ];
  }, [selectedAgentMasterCourse]);

  // Exact fields from /#register (Single Source of Truth)
  const [fullName, setFullName] = React.useState("");
  const [fatherName, setFatherName] = React.useState("");
  const [motherName, setMotherName] = React.useState("");
  const [dob, setDob] = React.useState("");
  const [gender, setGender] = React.useState("Male");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [tenthPercent, setTenthPercent] = React.useState("");
  const [englishMarks, setEnglishMarks] = React.useState("");
  const [physicsMarks, setPhysicsMarks] = React.useState("");
  const [chemistryMarks, setChemistryMarks] = React.useState("");
  const [biologyMarks, setBiologyMarks] = React.useState("");
  const [neetRank, setNeetRank] = React.useState("");
  const [aadhaarNumber, setAadhaarNumber] = React.useState("");
  const [aadhaarAddress, setAadhaarAddress] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [companyWebsite, setCompanyWebsite] = React.useState(""); // Honeypot in PUBLIC

  // Direct Enroll / Admin Options
  const [admissionSource, setAdmissionSource] = React.useState<"DIRECT" | "AGENT">("DIRECT");
  const [selectedAgentId, setSelectedAgentId] = React.useState("");
  const [enrollmentNo, setEnrollmentNo] = React.useState("");
  const [autoAssignFees, setAutoAssignFees] = React.useState(true);
  const [tuitionDiscountAmount, setTuitionDiscountAmount] = React.useState("0");
  const [tuitionDiscountReason, setTuitionDiscountReason] = React.useState("");
  const [photoResult, setPhotoResult] = React.useState<EnhancedPhotoResult | null>(null);
  const [customFormData, setCustomFormData] = React.useState<Record<string, unknown>>({});

  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [publicSuccess, setPublicSuccess] = React.useState<{
    referenceId: string;
    message: string;
    collegePhone: string | null;
    courseName: string | null;
    programLevelLabel: string | null;
    receiptPdfUrl: string | null;
    twelfthPercent: number | null;
    eligibilityStatus: string | null;
  } | null>(null);

  React.useEffect(() => {
    if (!isPublic || publicCourses.length === 0) return;
    if (initialCourseId) {
      const q = initialCourseId.trim().toLowerCase();
      const matched = publicCourses.find(
        (c) =>
          c.id === initialCourseId ||
          (c.code && c.code.toLowerCase() === q) ||
          c.name.toLowerCase() === q
      );
      if (matched) {
        setCascade((prev) => ({ ...prev, courseId: matched.id }));
        return;
      }
    }
    if (!cascade.courseId && publicCourses[0]?.id) {
      setCascade((prev) => ({ ...prev, courseId: publicCourses[0].id }));
    }
  }, [isPublic, publicCourses, initialCourseId, cascade.courseId]);

  React.useEffect(() => {
    if (isPublic || isAgentSubmit) return;
    let mounted = true;
    fetchMasterOptions(false).then((data) => {
      if (!mounted || !data) return;
      const central =
        data.colleges.find((c) => c.is_central_intake || c.code === "AMKA-EDULINK") ?? null;
      const currentSession =
        data.academic_sessions.find((s) => s.is_current) ?? data.academic_sessions[0];
      setCascade((prev) => ({
        ...prev,
        collegeId: prev.collegeId || central?.id || "",
        sessionId: prev.sessionId || currentSession?.id || "",
      }));
    });
    return () => {
      mounted = false;
    };
  }, [isPublic, isAgentSubmit]);

  // Live 12th Percentage strictly from ONLY English + Physics + Chemistry + Biology (/ 400 * 100)
  const twelfthCalc = React.useMemo(() => {
    const allEntered =
      englishMarks.trim() !== "" &&
      physicsMarks.trim() !== "" &&
      chemistryMarks.trim() !== "" &&
      biologyMarks.trim() !== "";
    if (!allEntered) {
      return { ready: false, total: 0, percentage: 0, eligible: false };
    }
    const e = Number(englishMarks);
    const p = Number(physicsMarks);
    const c = Number(chemistryMarks);
    const b = Number(biologyMarks);
    if ([e, p, c, b].some((n) => !Number.isFinite(n) || n < 0 || n > 100)) {
      return { ready: false, total: 0, percentage: 0, eligible: false };
    }
    const total = e + p + c + b;
    const percentage = Math.round((total / 400) * 10000) / 100;
    return {
      ready: true,
      total,
      percentage,
      eligible: percentage >= 50,
    };
  }, [englishMarks, physicsMarks, chemistryMarks, biologyMarks]);

  function resetForm() {
    setFullName("");
    setFatherName("");
    setMotherName("");
    setDob("");
    setPhone("");
    setEmail("");
    setTenthPercent("");
    setEnglishMarks("");
    setPhysicsMarks("");
    setChemistryMarks("");
    setBiologyMarks("");
    setNeetRank("");
    setAadhaarNumber("");
    setAadhaarAddress("");
    setNotes("");
    setCompanyWebsite("");
    setEnrollmentNo("");
    setTuitionDiscountAmount("0");
    setTuitionDiscountReason("");
    setPhotoResult(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanAadhaar = aadhaarNumber.replace(/\D/g, "");
    if (cleanAadhaar.length !== 12) {
      setFormError("Aadhaar Number must be exactly 12 digits.");
      return;
    }
    if (isAgentSubmit) {
      if (!agentSessionId) {
        setFormError("Please select an Academic Session.");
        return;
      }
      if (!agentMasterCourseId) {
        setFormError("Please select a Course.");
        return;
      }
    } else {
      if (!cascade.courseId) {
        setFormError("Please select a preferred course.");
        return;
      }
      if (!isPublic && !cascade.collegeId) {
        setFormError("Please select a college.");
        return;
      }
      if ((isDirectEnroll || mode === "ONLINE_ADMISSION") && !cascade.sessionId) {
        setFormError("Please select an academic session.");
        return;
      }
    }
    if (!twelfthCalc.ready) {
      setFormError(
        "Please enter valid marks (0–100) for all 4 subjects: English, Physics, Chemistry, and Biology."
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isPublic) {
        const res = await fetch("/api/public/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName,
            fatherName,
            motherName,
            dob,
            phone,
            email,
            tenthPercent: Number(tenthPercent),
            englishMarks: Number(englishMarks),
            physicsMarks: Number(physicsMarks),
            chemistryMarks: Number(chemistryMarks),
            biologyMarks: Number(biologyMarks),
            neetRank,
            aadhaarNumber: cleanAadhaar,
            aadhaarAddress,
            courseId: cascade.courseId,
            notes,
            companyWebsite,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFormError(json.error || "Could not submit your registration.");
          return;
        }
        setPublicSuccess({
          referenceId: json.referenceId,
          message: json.message,
          collegePhone: json.collegePhone || defaultPhone || null,
          courseName: json.courseName || null,
          programLevelLabel: json.programLevelLabel || null,
          receiptPdfUrl: json.receiptPdfUrl || null,
          twelfthPercent: json.twelfthPercent ?? twelfthCalc.percentage,
          eligibilityStatus:
            json.eligibilityStatus ?? (twelfthCalc.eligible ? "Eligible" : "Not Eligible"),
        });
        toast.success("Student registration submitted successfully!");
        resetForm();
        await onSuccess?.({ referenceId: json.referenceId, mode });
        return;
      }

      if (isDirectEnroll) {
        const res = await fetch("/api/students", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            collegeId: cascade.collegeId,
            courseId: cascade.courseId,
            sessionId: cascade.sessionId,
            currentYear: Number(cascade.year) || 1,
            currentSemester: `${cascade.year || 1}${cascade.year === "1" ? "st" : cascade.year === "2" ? "nd" : cascade.year === "3" ? "rd" : "th"} Year`,
            enrollmentNo: enrollmentNo.trim() || undefined,
            fullName: fullName.trim(),
            guardianName: fatherName.trim(),
            motherName: motherName.trim(),
            dob,
            gender,
            phone: phone.trim(),
            email: email.trim() || `${phone.replace(/\D/g, "")}@student.amkaedulink.in`,
            address: aadhaarAddress.trim(),
            aadhaar: cleanAadhaar,
            tenthPercent: Number(tenthPercent),
            twelfthPercent: twelfthCalc.percentage,
            neetRank: neetRank.trim() || undefined,
            agentId: admissionSource === "AGENT" ? selectedAgentId || null : null,
            autoAssignFees,
            tuitionDiscountAmount: Number(tuitionDiscountAmount) || 0,
            tuitionDiscountReason: tuitionDiscountReason.trim() || undefined,
            remarks: notes.trim() || undefined,
            photoKey: photoResult?.storageKey,
            photoDriver: photoResult?.storageDriver,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFormError(json.error || "Could not enroll student.");
          return;
        }
        toast.success(`Student enrolled (${json.data?.enrollmentNo ?? "Success"})`);
        resetForm();
        await onSuccess?.({
          id: json.data?.id,
          enrollmentNo: json.data?.enrollmentNo,
          mode,
        });
        return;
      }

      if (isAgentSubmit) {
        const targetUrl = submitUrl || "/api/agent-portal/submit";
        const effectiveDept =
          selectedAgentMasterCourse?.department || (agentDept !== "ALL" ? agentDept : "");
        const res = await fetch(targetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: agentSessionId,
            department: effectiveDept,
            masterCourseId: agentMasterCourseId,
            admissionYear: Number(agentAdmissionYear) || 1,
            fullName: fullName.trim(),
            fatherName: fatherName.trim(),
            motherName: motherName.trim(),
            dob,
            phone: phone.trim(),
            email: email.trim() || undefined,
            tenthPercent: Number(tenthPercent),
            englishMarks: Number(englishMarks),
            physicsMarks: Number(physicsMarks),
            chemistryMarks: Number(chemistryMarks),
            biologyMarks: Number(biologyMarks),
            twelfthPercent: twelfthCalc.percentage,
            eligibilityStatus: twelfthCalc.eligible ? "Eligible" : "Not Eligible",
            neetRank: neetRank.trim() || undefined,
            aadhaarNumber: cleanAadhaar,
            aadhaarAddress: aadhaarAddress.trim(),
            source: "AGENT",
            agentQuotedStudentFee: agentQuotedStudentFee ? Number(agentQuotedStudentFee) : undefined,
            agentFeePackageNotes: agentFeePackageNotes.trim() || undefined,
            notes: notes.trim() || undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFormError(json.error || "Could not submit student lead.");
          return;
        }
        toast.success(
          json.data?.referenceNo
            ? `Student submitted! Ref: ${json.data.referenceNo}`
            : "Student submitted to admission queue!"
        );
        resetForm();
        await onSuccess?.({
          id: json.data?.id,
          referenceId: json.data?.referenceNo,
          mode,
        });
        return;
      }

      // ONLINE_ADMISSION
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: cascade.collegeId,
          courseId: cascade.courseId,
          sessionId: cascade.sessionId,
          applicantName: fullName.trim(),
          guardianName: fatherName.trim(),
          motherName: motherName.trim(),
          dob,
          gender,
          phone: phone.trim(),
          email: email.trim() || `${phone.replace(/\D/g, "")}@student.amkaedulink.in`,
          address: aadhaarAddress.trim(),
          aadhaar: cleanAadhaar,
          tenthPercent: Number(tenthPercent),
          twelfthPercent: twelfthCalc.percentage,
          englishMarks: Number(englishMarks),
          physicsMarks: Number(physicsMarks),
          chemistryMarks: Number(chemistryMarks),
          biologyMarks: Number(biologyMarks),
          neetRank: neetRank.trim() || undefined,
          remarks: notes.trim() || undefined,
          consentAccepted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Could not submit application.");
        return;
      }
      toast.success(`Application ${json.data?.applicationNo ?? ""} created!`);
      resetForm();
      await onSuccess?.({
        id: json.data?.id,
        referenceId: json.data?.applicationNo,
        mode,
      });
    } catch {
      setFormError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isPublic && publicSuccess) {
    const waTarget = (whatsappNumber || publicSuccess.collegePhone || "").replace(/\D/g, "");
    const waMsg = `Hello ${brandName}, I submitted my online student registration (Reference ID: ${publicSuccess.referenceId}${publicSuccess.courseName ? `, Course: ${publicSuccess.courseName}` : ""}). Please guide me on the next admission steps.`;
    return (
      <div className="space-y-5 text-center py-6">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Registration Submitted!</h3>
          <p className="mt-1 text-sm text-slate-600">{publicSuccess.message}</p>
        </div>
        <div className="mx-auto max-w-md rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2 text-left text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 font-medium">Reference ID</span>
            <span className="font-mono font-bold text-blue-900">{publicSuccess.referenceId}</span>
          </div>
          {publicSuccess.courseName && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Preferred Course</span>
              <span className="font-semibold text-slate-900">{publicSuccess.courseName}</span>
            </div>
          )}
          {publicSuccess.twelfthPercent !== null && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">12th Percentage</span>
              <span className="font-bold text-slate-900">
                {publicSuccess.twelfthPercent.toFixed(2)}% ({publicSuccess.eligibilityStatus})
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {publicSuccess.receiptPdfUrl && (
            <a
              href={publicSuccess.receiptPdfUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
            >
              <Download className="h-4 w-4" /> Download Confirmation PDF
            </a>
          )}
          {waTarget && (
            <a
              href={`https://wa.me/${waTarget.length === 10 ? `91${waTarget}` : waTarget}?text=${encodeURIComponent(waMsg)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" /> Share on WhatsApp
            </a>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => setPublicSuccess(null)}>
            Submit Another Registration
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {isAgentSubmit && (
        <div className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950">
          <div className="flex items-center gap-2 font-bold">
            <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" />
            <span>
              Submitting Student to AMKA EduLink HQ — Final College will be assigned by AMKA EduLink based on selected Department &amp; Course.
            </span>
          </div>
          {agentBannerLabel && (
            <p className="pl-6 text-[11px] text-blue-800">
              Partner Agent: <strong>{agentBannerLabel}</strong>
            </p>
          )}
        </div>
      )}

      {formError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {formError}
        </div>
      )}

      {/* Honeypot anti-spam field */}
      {isPublic && (
        <div className="hidden" aria-hidden="true">
          <label htmlFor="reg-company-website">Company Website</label>
          <input
            id="reg-company-website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={companyWebsite}
            onChange={(e) => setCompanyWebsite(e.target.value)}
          />
        </div>
      )}

      {/* Course / Academic Cascade */}
      {isPublic ? (
        <div>
          <Label htmlFor="reg-course">Preferred Course *</Label>
          <Select
            id="reg-course"
            required
            value={cascade.courseId}
            onChange={(e) => setCascade((prev) => ({ ...prev, courseId: e.target.value }))}
          >
            {publicCourses.length === 0 ? (
              <option value="">No courses open for registration</option>
            ) : (
              publicCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code}){c.durationLabel ? ` — ${c.durationLabel}` : ""}
                </option>
              ))
            )}
          </Select>
        </div>
      ) : isAgentSubmit ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div>
            <Label htmlFor="agent-session">Academic Session *</Label>
            <Select
              id="agent-session"
              required
              value={agentSessionId}
              onChange={(e) => setAgentSessionId(e.target.value)}
            >
              <option value="">Select Session...</option>
              {(masterOptions?.academic_sessions ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} {s.is_current ? "(Current)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="agent-dept">Department *</Label>
            <Select
              id="agent-dept"
              value={agentDept}
              onChange={(e) => {
                setAgentDept(e.target.value);
                setAgentMasterCourseId("");
                setAgentAdmissionYear("1");
              }}
            >
              <option value="ALL">All Departments</option>
              {(masterOptions?.master_departments ?? []).map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="agent-course">Course *</Label>
            <Select
              id="agent-course"
              required
              value={agentMasterCourseId}
              onChange={(e) => {
                const cid = e.target.value;
                setAgentMasterCourseId(cid);
                const picked = (masterOptions?.master_courses ?? []).find((c) => c.id === cid);
                if (picked?.department) setAgentDept(picked.department);
                setAgentAdmissionYear("1");
              }}
            >
              <option value="">Select Course...</option>
              {agentFilteredCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_course_name} ({c.course_code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="agent-year">Admission Year *</Label>
            <Select
              id="agent-year"
              required
              value={agentAdmissionYear}
              onChange={(e) => setAgentAdmissionYear(e.target.value)}
            >
              {agentAvailableYears.map((y) => (
                <option key={y.year} value={String(y.year)}>
                  {y.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
                  Admission Fee Deal (Agent Portal)
                </p>
                <p className="text-[11px] text-emerald-700">
                  Specify the total / 1st-year admission package fee committed to the student. Internal AMKA rates are never shown on student receipts.
                </p>
              </div>
              {agentMasterCourseId && agentFixedRatesMap[agentMasterCourseId] && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-white border border-emerald-200 px-2.5 py-1 font-medium text-slate-700">
                    AMKA Fixed Rate:{" "}
                    <strong className="text-emerald-700">
                      ₹{agentFixedRatesMap[agentMasterCourseId].year1FixedRateInr.toLocaleString("en-IN")}
                    </strong>
                  </span>
                  {Number(agentQuotedStudentFee || 0) > 0 && (
                    <span className="rounded-md bg-white border border-blue-200 px-2.5 py-1 font-medium text-slate-700">
                      Est. Margin:{" "}
                      <strong
                        className={
                          Number(agentQuotedStudentFee) -
                            agentFixedRatesMap[agentMasterCourseId].year1FixedRateInr >=
                          0
                            ? "text-blue-700"
                            : "text-red-600"
                        }
                      >
                        ₹
                        {(
                          Number(agentQuotedStudentFee) -
                          agentFixedRatesMap[agentMasterCourseId].year1FixedRateInr
                        ).toLocaleString("en-IN")}
                      </strong>
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="agent-quoted-fee">Agent Student Admission Fee / Package (₹) *</Label>
                <Input
                  id="agent-quoted-fee"
                  type="number"
                  min={0}
                  step="1"
                  required
                  placeholder="e.g. 95000"
                  value={agentQuotedStudentFee}
                  onChange={(e) => setAgentQuotedStudentFee(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="agent-fee-notes">Fee Package Notes (Optional)</Label>
                <Input
                  id="agent-fee-notes"
                  placeholder="e.g. 1st Year Package including Uniform & ID Card"
                  value={agentFeePackageNotes}
                  onChange={(e) => setAgentFeePackageNotes(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <AcademicCascadeSelector
          value={cascade}
          onChange={setCascade}
          showCollege
          showSession={isDirectEnroll || mode === "ONLINE_ADMISSION"}
          showCourse
          showYear={isDirectEnroll}
          requiredCollege
          requiredSession={isDirectEnroll || mode === "ONLINE_ADMISSION"}
          requiredCourse
        />
      )}

      {/* Personal Details */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="reg-fullname">Full Name *</Label>
          <Input
            id="reg-fullname"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name as per Aadhaar"
          />
        </div>

        <div>
          <Label htmlFor="reg-dob">Date of Birth *</Label>
          <Input
            id="reg-dob"
            type="date"
            required
            value={dob}
            onChange={(e) => setDob(e.target.value)}
          />
        </div>

        <div>
          <Label htmlFor="reg-father">Father Name *</Label>
          <Input
            id="reg-father"
            required
            value={fatherName}
            onChange={(e) => setFatherName(e.target.value)}
            placeholder="Father's full name"
          />
        </div>

        <div>
          <Label htmlFor="reg-mother">Mother Name *</Label>
          <Input
            id="reg-mother"
            required
            value={motherName}
            onChange={(e) => setMotherName(e.target.value)}
            placeholder="Mother's full name"
          />
        </div>

        <div>
          <Label htmlFor="reg-phone">Mobile / WhatsApp Number *</Label>
          <Input
            id="reg-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile number"
          />
        </div>

        <div>
          <Label htmlFor="reg-email">Email Address (optional)</Label>
          <Input
            id="reg-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@example.com"
          />
        </div>
      </div>

      {/* 10th % & NEET Rank */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="reg-10th">10th Percentage (%) *</Label>
          <Input
            id="reg-10th"
            type="number"
            step="0.01"
            min={0}
            max={100}
            required
            value={tenthPercent}
            onChange={(e) => setTenthPercent(e.target.value)}
            placeholder="e.g. 82.5"
          />
        </div>

        <div>
          <Label htmlFor="reg-neet">NEET Exam Ranking (optional)</Label>
          <Input
            id="reg-neet"
            value={neetRank}
            onChange={(e) => setNeetRank(e.target.value)}
            placeholder="All India Rank (leave blank if N/A)"
          />
        </div>
      </div>

      {/* 12th Marks Section (Strictly 4 subjects ONLY) */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900">
              12th Marks — Auto-Calculated (Out of 100 Each)
            </h3>
            <p className="text-[11px] text-slate-600">
              Percentage is calculated strictly from English + Physics + Chemistry + Biology only.
            </p>
          </div>
          {twelfthCalc.ready && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${
                twelfthCalc.eligible
                  ? "border-emerald-300 bg-emerald-100 text-emerald-800"
                  : "border-red-300 bg-red-100 text-red-700"
              }`}
            >
              {twelfthCalc.eligible ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {twelfthCalc.eligible ? "Eligible (50% & Above)" : "Not Eligible (Below 50%)"}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <Label htmlFor="reg-eng">English *</Label>
            <Input
              id="reg-eng"
              type="number"
              min={0}
              max={100}
              step="0.01"
              required
              placeholder="0–100"
              value={englishMarks}
              onChange={(e) => setEnglishMarks(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="reg-phy">Physics *</Label>
            <Input
              id="reg-phy"
              type="number"
              min={0}
              max={100}
              step="0.01"
              required
              placeholder="0–100"
              value={physicsMarks}
              onChange={(e) => setPhysicsMarks(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="reg-chem">Chemistry *</Label>
            <Input
              id="reg-chem"
              type="number"
              min={0}
              max={100}
              step="0.01"
              required
              placeholder="0–100"
              value={chemistryMarks}
              onChange={(e) => setChemistryMarks(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="reg-bio">Biology *</Label>
            <Input
              id="reg-bio"
              type="number"
              min={0}
              max={100}
              step="0.01"
              required
              placeholder="0–100"
              value={biologyMarks}
              onChange={(e) => setBiologyMarks(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
          <span className="text-xs font-semibold text-slate-600">
            Calculated 12th Percentage (4 Subjects Total:{" "}
            {twelfthCalc.ready ? `${twelfthCalc.total} / 400` : "— / 400"})
          </span>
          <span className="font-mono text-lg font-bold text-blue-900">
            {twelfthCalc.ready ? `${twelfthCalc.percentage.toFixed(2)}%` : "—%"}
          </span>
        </div>
      </div>

      {/* Aadhaar Details */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="reg-aadhaar">Aadhaar Number (12 Digits) *</Label>
          <Input
            id="reg-aadhaar"
            inputMode="numeric"
            maxLength={14}
            required
            value={aadhaarNumber}
            onChange={(e) =>
              setAadhaarNumber(e.target.value.replace(/[^\d\s]/g, "").slice(0, 14))
            }
            placeholder="12-digit Aadhaar number"
            className="font-mono"
          />
          <p className="mt-1 text-[10px] text-slate-500">
            Encrypted securely — visible only to authorized admission staff.
          </p>
        </div>

        <div>
          <Label htmlFor="reg-notes">Message / Notes (optional)</Label>
          <Input
            id="reg-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Hostel, scholarship, or callback timing..."
          />
        </div>
      </div>

      <div>
        <Label htmlFor="reg-address">Aadhaar Address (Full Address) *</Label>
        <Textarea
          id="reg-address"
          rows={2}
          required
          value={aadhaarAddress}
          onChange={(e) => setAadhaarAddress(e.target.value)}
          placeholder="Complete residential address as printed on Aadhaar card"
        />
      </div>

      {/* Direct Enroll Admin Options Strip */}
      {isDirectEnroll && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Admin Enrollment Options
            </h4>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label>Gender</Label>
              <Select value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </Select>
            </div>
            <div>
              <Label>Enrollment No. (auto if blank)</Label>
              <Input
                value={enrollmentNo}
                onChange={(e) => setEnrollmentNo(e.target.value.toUpperCase())}
                placeholder="Auto-generated"
              />
            </div>
            <div>
              <Label>Admission Source</Label>
              <Select
                value={admissionSource}
                onChange={(e) => setAdmissionSource(e.target.value as "DIRECT" | "AGENT")}
              >
                <option value="DIRECT">Direct Office</option>
                <option value="AGENT">Referred by Agent</option>
              </Select>
            </div>
          </div>

          {admissionSource === "AGENT" && agents.length > 0 && (
            <div>
              <Label>Select Referring Agent</Label>
              <Select
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
              >
                <option value="">Choose Agent...</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agencyName} ({a.agentCode})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Tuition Discount (₹)</Label>
              <Input
                type="number"
                min={0}
                value={tuitionDiscountAmount}
                onChange={(e) => setTuitionDiscountAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>Discount Reason</Label>
              <Input
                value={tuitionDiscountReason}
                onChange={(e) => setTuitionDiscountReason(e.target.value)}
                placeholder="Merit / Scholarship / Special"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAssignFees}
              onChange={(e) => setAutoAssignFees(e.target.checked)}
              className="rounded border-slate-300"
            />
            Auto-assign active course fee structure on enrollment
          </label>
        </div>
      )}

      <DynamicFormFieldsSection
        targetForm="STUDENT_ADMISSION"
        collegeId={cascade.collegeId || null}
        masterCourseId={selectedAgentMasterCourse?.id || null}
        values={customFormData}
        onChange={setCustomFormData}
      />

      {/* Smart Photo Uploader across all internal ERP modes (DIRECT_ENROLL, AGENT_SUBMIT, ONLINE_ADMISSION) */}
      {!isPublic && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <Label className="mb-1.5 block">Student Passport Photo (Optional — Auto-Clear Supported)</Label>
          <SmartPhotoUploader
            module="students"
            value={photoResult}
            onEnhanced={setPhotoResult}
            onClear={() => setPhotoResult(null)}
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          disabled={submitting || (isPublic && publicCourses.length === 0)}
          className={isPublic ? "w-full rounded-xl bg-blue-900 py-3 font-bold text-white hover:bg-blue-800" : ""}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              {isDirectEnroll
                ? "Direct Enroll Student"
                : isAgentSubmit
                  ? "Submit Student Lead"
                  : mode === "ONLINE_ADMISSION"
                    ? "Submit Application"
                    : "Submit Student Registration"}
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
