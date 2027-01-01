"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Handshake,
  MessageCircle,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import type { PublicCatalogData } from "@/lib/public-catalog";
import { UnifiedStudentRegistrationForm } from "@/components/shared/UnifiedStudentRegistrationForm";

function buildWhatsAppUrl(phone: string | null | undefined, text: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  const normalized =
    digits.length === 10
      ? `91${digits}`
      : digits.length === 12 && digits.startsWith("91")
        ? digits
        : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function PublicApplyPortal({
  initialCatalog,
  initialTab = "student",
  initialCourseParam = "",
}: {
  initialCatalog: PublicCatalogData;
  initialTab?: "student" | "agent";
  initialCourseParam?: string;
}) {
  const s = initialCatalog.siteSettings;
  const uniqueCourses = initialCatalog.uniqueCourses ?? [];
  const primaryContactCollege = initialCatalog.colleges?.[0] ?? null;
  const effectivePhone = s.primaryPhone || primaryContactCollege?.contactPhone || null;
  const effectiveWhatsapp = s.whatsappNumber || effectivePhone;
  const effectiveWaMessage =
    s.whatsappDefaultMessage ||
    "Hello AMKA EduLink, I need assistance with admission registration.";

  const [regTab, setRegTab] = React.useState<"student" | "agent">(
    initialTab === "agent" && s.enableAgentRegistration ? "agent" : "student"
  );

  // Resolve ?course=<idOrCode>
  const matchedCourseId = React.useMemo(() => {
    if (!initialCourseParam) return undefined;
    const q = initialCourseParam.trim().toLowerCase();
    const matched = uniqueCourses.find(
      (c) =>
        c.id === initialCourseParam ||
        c.level.toLowerCase() === q ||
        c.name.toLowerCase() === q
    );
    return matched?.id ?? initialCourseParam;
  }, [initialCourseParam, uniqueCourses]);

  // Agent Registration / Partner Enquiry Form
  const [agFullName, setAgFullName] = React.useState("");
  const [agAgencyName, setAgAgencyName] = React.useState("");
  const [agPhone, setAgPhone] = React.useState("");
  const [agEmail, setAgEmail] = React.useState("");
  const [agCityState, setAgCityState] = React.useState("");
  const [agSelectedCourseIds, setAgSelectedCourseIds] = React.useState<string[]>([]);
  const [agExperienceIntake, setAgExperienceIntake] = React.useState("");
  const [agNotes, setAgNotes] = React.useState("");
  const [agHoneypot, setAgHoneypot] = React.useState("");
  const [agSubmitting, setAgSubmitting] = React.useState(false);
  const [agError, setAgError] = React.useState<string | null>(null);
  const [agSuccess, setAgSuccess] = React.useState<{
    referenceId: string;
    message: string;
    agencyName: string;
    courseNames: string[];
    contactPhone: string | null;
  } | null>(null);

  function toggleAgentCourse(id: string) {
    setAgSelectedCourseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  const allAgentCoursesSelected =
    uniqueCourses.length > 0 && agSelectedCourseIds.length === uniqueCourses.length;

  function toggleSelectAllAgentCourses() {
    if (allAgentCoursesSelected) {
      setAgSelectedCourseIds([]);
    } else {
      setAgSelectedCourseIds(uniqueCourses.map((c) => c.id));
    }
  }

  async function handleAgentSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAgError(null);

    const digits = agPhone.replace(/\D/g, "");
    const normalizedPhone =
      digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith("0")
          ? digits.slice(1)
          : digits;
    if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
      setAgError("Please enter a valid 10-digit Indian mobile / WhatsApp number.");
      return;
    }
    if (agSelectedCourseIds.length === 0) {
      setAgError("Please select at least one course you can bring admissions for.");
      return;
    }

    setAgSubmitting(true);
    try {
      const res = await fetch("/api/public/agent-enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: agFullName,
          agencyName: agAgencyName,
          phone: normalizedPhone,
          email: agEmail,
          cityState: agCityState,
          courseIds: agSelectedCourseIds,
          experienceIntake: agExperienceIntake,
          notes: agNotes,
          companyWebsite: agHoneypot,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAgError(json.error || "Could not submit agent registration. Please check all fields.");
        return;
      }
      setAgSuccess({
        referenceId: json.referenceId,
        message: json.message,
        agencyName: json.agencyName,
        courseNames: json.courseNames ?? [],
        contactPhone: json.contactPhone || primaryContactCollege?.contactPhone || null,
      });
      toast.success("Partner enquiry submitted successfully!");
      setAgFullName("");
      setAgAgencyName("");
      setAgPhone("");
      setAgEmail("");
      setAgCityState("");
      setAgSelectedCourseIds([]);
      setAgExperienceIntake("");
      setAgNotes("");
    } catch {
      setAgError("Network error while submitting partner registration.");
    } finally {
      setAgSubmitting(false);
    }
  }

  const showRegSection = s.enableStudentRegistration || s.enableAgentRegistration;

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50/70 via-white to-slate-50">
      {/* Clean Public Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-blue-800 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Main Website
            </Link>
            <div className="hidden sm:block truncate">
              <p className="text-sm font-bold text-slate-900 truncate">
                {s.brandName || "AMKA EduLink"}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                Central Admission &amp; Partner Registration Portal
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            <Link
              href="/college-login"
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors"
            >
              College Login
            </Link>
            <Link
              href="/agent-login"
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors"
            >
              Agent Login
            </Link>
            <Link
              href="/student-login"
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors"
            >
              Student Login
            </Link>
            <Link
              href="/login"
              className="rounded-full bg-blue-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
            >
              ERP Login
            </Link>
          </div>
        </div>
      </header>

      {showRegSection ? (
        <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          {/* Tab Switcher */}
          {s.enableStudentRegistration && s.enableAgentRegistration && (
            <div className="mb-8 flex justify-center">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setRegTab("student")}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    regTab === "student"
                      ? "bg-blue-900 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <GraduationCap className="h-4 w-4" />
                  Student Registration
                </button>
                <button
                  type="button"
                  onClick={() => setRegTab("agent")}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    regTab === "agent"
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Handshake className="h-4 w-4" />
                  Become an Agent
                </button>
              </div>
            </div>
          )}

          {regTab === "student" && s.enableStudentRegistration ? (
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Online Admission Registration
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Student Registration Form
                </h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  Complete your personal, academic, and Aadhaar details below. Your 12th
                  percentage and eligibility are calculated instantly from your 4 core subjects
                  (English, Physics, Chemistry, and Biology).
                </p>

                <div className="space-y-3 pt-1">
                  {[
                    {
                      step: "1",
                      title: "Instant 12th Eligibility Check",
                      desc: "Auto-calculated strictly as (English + Physics + Chemistry + Biology) / 400 × 100.",
                    },
                    {
                      step: "2",
                      title: "Protected Aadhaar Storage",
                      desc: "Aadhaar is encrypted safely and visible only to authorized ERP admission staff.",
                    },
                    {
                      step: "3",
                      title: "Fast Admission Handler Callback",
                      desc: "Receive a Reference ID & direct WhatsApp link immediately on submission.",
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="flex items-start gap-3 rounded-xl border border-blue-100 bg-white p-4"
                    >
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-900 text-xs font-bold text-white">
                        {item.step}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {s.enableAgentRegistration && (
                  <button
                    type="button"
                    onClick={() => setRegTab("agent")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    <Handshake className="h-4 w-4" />
                    Are you an Admission Agent? Register as Partner
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="lg:col-span-8">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
                  <UnifiedStudentRegistrationForm
                    mode="PUBLIC"
                    publicCourses={uniqueCourses.map((c) => ({
                      id: c.id,
                      code: c.level,
                      name: c.name,
                      level: c.level,
                      durationLabel: c.durationLabel,
                    }))}
                    initialCourseId={matchedCourseId}
                    defaultPhone={effectivePhone}
                    whatsappNumber={effectiveWhatsapp}
                    brandName={s.brandName}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Partner Network Registration
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Become an Authorized Agent
                </h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  Partner with AMKA EduLink as an admission agent or consultancy. Select the
                  courses you can bring admissions for and our team will review and activate
                  your dedicated Agent ERP login.
                </p>

                <div className="space-y-3 pt-1">
                  {[
                    {
                      step: "1",
                      title: "Multi-Course Partnership",
                      desc: "Choose one, multiple, or all active programs offered under AMKA EduLink.",
                    },
                    {
                      step: "2",
                      title: "Dedicated Agent ERP Portal",
                      desc: "Submit leads, track student admissions, and view your private fixed-rate account.",
                    },
                    {
                      step: "3",
                      title: "Fast Onboarding & Approval",
                      desc: "Receive your AGQ Reference ID instantly and connect directly via WhatsApp.",
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-white p-4"
                    >
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">
                        {item.step}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-8">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
                  {agSuccess ? (
                    <div className="space-y-5 text-center py-6">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="h-8 w-8" />
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-slate-900">
                          Partner Enquiry Submitted!
                        </h3>
                        <p className="mt-2 text-sm text-slate-600">{agSuccess.message}</p>
                      </div>

                      <div className="mx-auto max-w-md rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                          Your Partner Reference ID
                        </p>
                        <p className="font-mono text-2xl font-bold text-emerald-900">
                          {agSuccess.referenceId}
                        </p>
                        <p className="text-xs font-medium text-emerald-900">
                          {agSuccess.agencyName}
                        </p>
                        {agSuccess.courseNames.length > 0 && (
                          <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                            {agSuccess.courseNames.map((name) => (
                              <span
                                key={name}
                                className="rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <a
                          href={buildWhatsAppUrl(
                            agSuccess.contactPhone,
                            `Hello AMKA EduLink, I submitted an Agent Registration Enquiry (${agSuccess.agencyName}). Reference ID: ${agSuccess.referenceId}.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Connect on WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={() => setAgSuccess(null)}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          Submit Another Enquiry
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleAgentSubmit} className="space-y-5">
                      <div className="hidden" aria-hidden="true">
                        <label htmlFor="agCompanyWebsite">Leave empty</label>
                        <input
                          id="agCompanyWebsite"
                          name="companyWebsite"
                          type="text"
                          tabIndex={-1}
                          autoComplete="off"
                          value={agHoneypot}
                          onChange={(e) => setAgHoneypot(e.target.value)}
                        />
                      </div>

                      {agError && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                          {agError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="ag-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Agent Full Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="ag-name"
                            type="text"
                            required
                            value={agFullName}
                            onChange={(e) => setAgFullName(e.target.value)}
                            placeholder="Your full name"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>

                        <div>
                          <label htmlFor="ag-agency" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Agency / Consultancy Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="ag-agency"
                            type="text"
                            required
                            value={agAgencyName}
                            onChange={(e) => setAgAgencyName(e.target.value)}
                            placeholder="e.g. Bright Future Consultancy"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>

                        <div>
                          <label htmlFor="ag-phone" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Mobile / WhatsApp Number <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="ag-phone"
                            type="tel"
                            required
                            value={agPhone}
                            onChange={(e) => setAgPhone(e.target.value)}
                            placeholder="10-digit Indian mobile number"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>

                        <div>
                          <label htmlFor="ag-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Email Address <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="ag-email"
                            type="email"
                            required
                            value={agEmail}
                            onChange={(e) => setAgEmail(e.target.value)}
                            placeholder="partner@example.com"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="ag-city" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            City / District &amp; State <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="ag-city"
                            type="text"
                            required
                            value={agCityState}
                            onChange={(e) => setAgCityState(e.target.value)}
                            placeholder="e.g. Bidar, Karnataka"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>
                      </div>

                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              Courses You Can Bring Admissions For <span className="text-red-500">*</span>
                            </p>
                            <p className="text-[11px] text-slate-600">
                              Select one, multiple, or all courses ({agSelectedCourseIds.length} of {uniqueCourses.length} selected)
                            </p>
                          </div>
                          {uniqueCourses.length > 0 && (
                            <button
                              type="button"
                              onClick={toggleSelectAllAgentCourses}
                              className="rounded-lg border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                              {allAgentCoursesSelected ? "Clear All" : "Select All Courses"}
                            </button>
                          )}
                        </div>

                        {uniqueCourses.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No active courses are currently available. Please check back soon.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {uniqueCourses.map((c) => {
                              const checked = agSelectedCourseIds.includes(c.id);
                              return (
                                <label
                                  key={c.id}
                                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                                    checked
                                      ? "border-emerald-600 bg-emerald-100/80 text-emerald-950"
                                      : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleAgentCourse(c.id)}
                                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                                  />
                                  <span className="flex-1 truncate">{c.name}</span>
                                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                    {c.level}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="ag-exp" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Experience / Expected Student Intake{" "}
                            <span className="text-slate-400 font-normal">(optional)</span>
                          </label>
                          <input
                            id="ag-exp"
                            type="text"
                            value={agExperienceIntake}
                            onChange={(e) => setAgExperienceIntake(e.target.value)}
                            placeholder="e.g. 5 years, 20–30 students/year"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>
                        <div>
                          <label htmlFor="ag-notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Message / Notes{" "}
                            <span className="text-slate-400 font-normal">(optional)</span>
                          </label>
                          <input
                            id="ag-notes"
                            type="text"
                            value={agNotes}
                            onChange={(e) => setAgNotes(e.target.value)}
                            placeholder="Regions covered or questions..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={agSubmitting || uniqueCourses.length === 0}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-bold text-white shadow-xs hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Send className="h-4 w-4" />
                        {agSubmitting ? "Submitting Partner Enquiry..." : "Submit Agent Registration"}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      ) : (
        <main className="mx-auto max-w-3xl px-4 py-16 text-center space-y-3">
          <h1 className="text-xl font-bold text-slate-900">Online Registration Temporarily Paused</h1>
          <p className="text-sm text-slate-600">
            Online applications are currently closed. Please reach out to our admission desk for direct assistance.
          </p>
          {effectiveWhatsapp && (
            <a
              href={buildWhatsAppUrl(effectiveWhatsapp, effectiveWaMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Chat on WhatsApp
            </a>
          )}
        </main>
      )}
    </div>
  );
}
