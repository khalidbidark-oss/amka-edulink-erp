"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  GraduationCap,
  Handshake,
  HeartPulse,
  Images,
  Landmark,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type {
  PublicCatalogData,
  PublicCollegeItem,
  PublicGalleryItem,
} from "@/lib/public-catalog";
import { PORTAL_ROLES } from "@/lib/auth-portal";
import { shiftHexColor } from "@/lib/site-settings-shared";

const NAV_LINKS = [
  { label: "Home", href: "#home" },
  { label: "About Us", href: "#about" },
  { label: "Colleges", href: "#colleges" },
  { label: "Courses", href: "#courses" },
  { label: "Faculty", href: "/our-faculty" },
  { label: "Gallery", href: "#gallery" },
  { label: "Register", href: "#register" },
  { label: "Become an Agent", href: "#agent-register" },
  { label: "Contact", href: "#contact" },
];

const ROLE_ICONS = {
  super_admin: ShieldCheck,
  admin: Building2,
  accountant: Wallet,
  admission_handler: UserCheck,
} as const;

const LEVEL_LABELS: Record<string, string> = {
  ALL: "All Levels",
  UG: "Undergraduate (UG)",
  PG: "Postgraduate (PG)",
  DIPLOMA: "Diploma",
  CERTIFICATE: "Certificate",
};

function formatDuration(months: number): string {
  if (months >= 12 && months % 12 === 0) {
    const yrs = months / 12;
    return `${yrs} ${yrs === 1 ? "Year" : "Years"}`;
  }
  return `${months} ${months === 1 ? "Month" : "Months"}`;
}

function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  if (!normalized) return `https://wa.me/?text=${encoded}`;
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export function PublicSiteClient({
  initialCatalog,
  isAuthenticated,
}: {
  initialCatalog: PublicCatalogData;
  isAuthenticated: boolean;
}) {
  const { colleges, uniqueCourses, gallery, customLogoUrl, stats, siteSettings: s } = initialCatalog;
  const headerLogoSrc = s.logoLightUrl || customLogoUrl || "/logo.svg";
  const footerLogoSrc = s.logoDarkUrl || s.logoLightUrl || customLogoUrl || "/logo-white.svg";
  const primaryColor = s.primaryColor || "#1e3a8a";
  const accentColor = s.accentColor || "#059669";
  const primaryDark = shiftHexColor(primaryColor, -0.35);

  const visibleNavLinks = React.useMemo(
    () =>
      NAV_LINKS.filter((link) => {
        if (link.href === "#colleges") return s.showCollegesSection;
        if (link.href === "#courses") return s.showCoursesSection;
        if (link.href === "/our-faculty") return s.showFacultySection;
        if (link.href === "#gallery") return s.showGallerySection;
        if (link.href === "#register") return s.enableStudentRegistration;
        if (link.href === "#agent-register") return s.enableAgentRegistration;
        return true;
      }),
    [
      s.showCollegesSection,
      s.showCoursesSection,
      s.showFacultySection,
      s.showGallerySection,
      s.enableStudentRegistration,
      s.enableAgentRegistration,
    ]
  );

  // Navbar dropdown & mobile drawer
  const [loginOpen, setLoginOpen] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const loginRef = React.useRef<HTMLDivElement>(null);

  // Registration area tab ("student" | "agent")
  const [regTab, setRegTab] = React.useState<"student" | "agent">(
    s.enableStudentRegistration ? "student" : "agent"
  );

  // Modals
  const [selectedCollege, setSelectedCollege] = React.useState<PublicCollegeItem | null>(
    null
  );
  const [lightboxPhoto, setLightboxPhoto] = React.useState<PublicGalleryItem | null>(null);

  // Courses filter (strictly Courses ONLY — NO college filter!)
  const [courseSearch, setCourseSearch] = React.useState("");
  const [courseLevelFilter, setCourseLevelFilter] = React.useState("ALL");

  // Gallery filter
  const [galleryTab, setGalleryTab] = React.useState<"ALL" | "COLLEGE_PHOTO" | "PROGRAM_PHOTO">("ALL");
  const [galleryCollegeFilter, setGalleryCollegeFilter] = React.useState("ALL");

  // Student Registration Form
  const [fullName, setFullName] = React.useState("");
  const [fatherName, setFatherName] = React.useState("");
  const [motherName, setMotherName] = React.useState("");
  const [dob, setDob] = React.useState("");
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
  const [courseId, setCourseId] = React.useState(uniqueCourses[0]?.id ?? "");
  const [notes, setNotes] = React.useState("");
  const [referralCode, setReferralCode] = React.useState("");
  const [verifiedReferral, setVerifiedReferral] = React.useState<{
    agentCode: string;
    agencyName: string;
  } | null>(null);
  const [companyWebsite, setCompanyWebsite] = React.useState(""); // honeypot

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref")?.trim();
    if (ref && ref.length >= 3) {
      setReferralCode(ref.toUpperCase());
    }
  }, []);

  React.useEffect(() => {
    const clean = referralCode.trim();
    if (clean.length < 3) {
      setVerifiedReferral(null);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/public/referral?code=${encodeURIComponent(clean)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.valid && j.agentCode) {
            setVerifiedReferral({ agentCode: j.agentCode, agencyName: j.agencyName });
          } else {
            setVerifiedReferral(null);
          }
        })
        .catch(() => setVerifiedReferral(null));
    }, 300);
    return () => clearTimeout(timer);
  }, [referralCode]);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [successInfo, setSuccessInfo] = React.useState<{
    referenceId: string;
    message: string;
    collegePhone: string | null;
    courseName: string | null;
    programLevelLabel: string | null;
    receiptPdfUrl: string | null;
    twelfthPercent: number | null;
    eligibilityStatus: string | null;
  } | null>(null);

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

  const primaryContactCollege = colleges[0] ?? null;
  const effectivePhone = s.primaryPhone || primaryContactCollege?.contactPhone || "";
  const effectiveEmail = s.officialEmail || primaryContactCollege?.contactEmail || "";
  const effectiveWhatsapp = s.whatsappNumber || effectivePhone;
  const effectiveLocation =
    [s.officeAddress, s.cityState].filter(Boolean).join(", ") ||
    (primaryContactCollege ? `${primaryContactCollege.city}, ${primaryContactCollege.state}` : "");
  const effectiveWaMessage =
    s.whatsappDefaultMessage || `Hello ${s.brandName}, I would like admission guidance.`;
  const showRegSection = s.enableStudentRegistration || s.enableAgentRegistration;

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
    if (
      [e, p, c, b].some((n) => !Number.isFinite(n) || n < 0 || n > 100)
    ) {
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

  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (loginRef.current && !loginRef.current.contains(e.target as Node)) {
        setLoginOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLoginOpen(false);
        setSelectedCollege(null);
        setLightboxPhoto(null);
        setMobileMenuOpen(false);
      }
    }
    function syncHashTab() {
      if (window.location.hash === "#agent-register" && s.enableAgentRegistration) {
        setRegTab("agent");
      } else if (window.location.hash === "#register" && s.enableStudentRegistration) {
        setRegTab("student");
      }
    }
    syncHashTab();
    window.addEventListener("hashchange", syncHashTab);
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("hashchange", syncHashTab);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  const filteredCourses = React.useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return uniqueCourses.filter((c) => {
      if (courseLevelFilter !== "ALL" && c.level !== courseLevelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.eligibility.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [uniqueCourses, courseSearch, courseLevelFilter]);

  const filteredGallery = React.useMemo(() => {
    return gallery.filter((g) => {
      if (galleryTab !== "ALL" && g.category !== galleryTab) return false;
      if (galleryCollegeFilter !== "ALL" && g.collegeId !== galleryCollegeFilter) return false;
      return true;
    });
  }, [gallery, galleryTab, galleryCollegeFilter]);

  function applyForCourse(targetCourseId?: string) {
    if (targetCourseId) {
      const matched = uniqueCourses.find((u) => u.id === targetCourseId);
      setCourseId(matched ? matched.id : targetCourseId);
    }
    setRegTab("student");
    setSelectedCollege(null);
    setSuccessInfo(null);
    setFormError(null);
    const el = document.getElementById("register");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollToAgentForm() {
    setRegTab("agent");
    setMobileMenuOpen(false);
    const el = document.getElementById("agent-register") || document.getElementById("register");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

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
      setAgHoneypot("");
    } catch {
      setAgError("Network error. Please check your connection and try again.");
    } finally {
      setAgSubmitting(false);
    }
  }

  async function handleRegistrationSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanAadhaar = aadhaarNumber.replace(/\D/g, "");
    if (cleanAadhaar.length !== 12) {
      setFormError("Aadhaar Number must be exactly 12 digits.");
      return;
    }
    if (!courseId) {
      setFormError("Please select a preferred course.");
      return;
    }
    if (!twelfthCalc.ready) {
      setFormError("Please enter valid marks (0–100) for all 4 subjects: English, Physics, Chemistry, and Biology.");
      return;
    }

    setSubmitting(true);
    try {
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
          courseId,
          referralCode: referralCode.trim(),
          notes,
          companyWebsite,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Could not submit your registration. Please check all fields.");
        setSubmitting(false);
        return;
      }

      setSuccessInfo({
        referenceId: json.referenceId,
        message: json.message,
        collegePhone: json.collegePhone || primaryContactCollege?.contactPhone || null,
        courseName: json.courseName || null,
        programLevelLabel: json.programLevelLabel || null,
        receiptPdfUrl: json.receiptPdfUrl || null,
        twelfthPercent: json.twelfthPercent ?? twelfthCalc.percentage,
        eligibilityStatus: json.eligibilityStatus ?? (twelfthCalc.eligible ? "Eligible" : "Not Eligible"),
      });
      toast.success("Student registration submitted successfully!");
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
    } catch {
      setFormError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div id="home" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Announcement Banner Ticker */}
      {s.announcementEnabled && s.announcementText && (
        <div
          className="px-4 py-2 text-xs font-medium text-white flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center"
          style={{ backgroundColor: accentColor }}
        >
          <span>{s.announcementText}</span>
          {s.announcementCtaLabel && (
            <a
              href={s.announcementCtaUrl || "#register"}
              className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 font-bold hover:bg-white/30 transition-colors whitespace-nowrap"
            >
              {s.announcementCtaLabel} <ArrowRight className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Official Brand Logo */}
          <a href="#home" className="flex items-center shrink-0">
            <img
              src={headerLogoSrc}
              alt={s.brandName}
              className="h-10 w-auto max-w-[200px] object-contain"
            />
          </a>

          {/* Desktop Quick Links */}
          <nav className="hidden lg:flex items-center gap-0.5" aria-label="Main navigation">
            {visibleNavLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => {
                  if (link.href === "#agent-register") setRegTab("agent");
                  if (link.href === "#register") setRegTab("student");
                }}
                className={`rounded-lg px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  link.href === "#agent-register"
                    ? "text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-blue-800"
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Right Actions: Single Clean Login Dropdown + Mobile Toggle */}
          <div className="flex items-center gap-2">
            {isAuthenticated && (
              <Link
                href="/dashboard"
                className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Dashboard
              </Link>
            )}

            <div className="relative" ref={loginRef}>
              <button
                type="button"
                onClick={() => setLoginOpen((prev) => !prev)}
                aria-expanded={loginOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-xs hover:opacity-90 transition-opacity cursor-pointer"
                style={{ backgroundColor: primaryColor }}
              >
                <span>Login</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${loginOpen ? "rotate-180" : ""}`}
                />
              </button>

              {loginOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10"
                >
                  <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Select Portal Role
                  </p>
                  {PORTAL_ROLES.map((portal) => {
                    const Icon = ROLE_ICONS[portal.key];
                    return (
                      <Link
                        key={portal.key}
                        role="menuitem"
                        href={`/login?role=${portal.key}`}
                        onClick={() => setLoginOpen(false)}
                        className="flex items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-blue-50/70 transition-colors"
                      >
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-blue-800">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {portal.label}
                          </p>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {portal.description}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden">
            <nav className="flex flex-col space-y-1">
              {visibleNavLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => {
                    if (link.href === "#agent-register") setRegTab("agent");
                    if (link.href === "#register") setRegTab("student");
                    setMobileMenuOpen(false);
                  }}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Staff Portal Login
              </p>
              <div className="grid grid-cols-2 gap-2">
                {PORTAL_ROLES.map((portal) => (
                  <Link
                    key={portal.key}
                    href={`/login?role=${portal.key}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center text-xs font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50"
                  >
                    {portal.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section
        className="relative overflow-hidden text-white"
        style={{
          background: `linear-gradient(135deg, ${primaryDark} 0%, ${primaryColor} 65%, ${shiftHexColor(primaryColor, 0.12)} 100%)`,
        }}
      >
        {s.heroBannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={s.heroBannerUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-luminosity"
          />
        )}
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-white/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 sm:py-22 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7 space-y-6">
            {s.heroBadge && (
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-blue-100">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                {s.heroBadge}
              </div>
            )}

            <h1 className="text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.12]">
              {s.heroTitle}
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-blue-100 sm:text-base">
              {s.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {s.heroPrimaryCtaLabel && (
                <a
                  href={s.heroPrimaryCtaUrl || "#register"}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold shadow-lg shadow-slate-950/20 hover:bg-blue-50 transition-colors"
                  style={{ color: primaryDark }}
                >
                  {s.heroPrimaryCtaLabel}
                  <ArrowRight className="h-4 w-4" />
                </a>
              )}
              {s.heroSecondaryCtaLabel && (
                <a
                  href={s.heroSecondaryCtaUrl || "#colleges"}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
                >
                  {s.heroSecondaryCtaLabel}
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-blue-200">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Recognized University Affiliations
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Direct Admission Desk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Transparent Fee Structure
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur-md">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">
                Live Academic Network
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3.5">
                {s.statsMode === "CUSTOM" && s.customStats.length > 0 ? (
                  s.customStats.slice(0, 4).map((st, idx) => {
                    const StatIcons = [Building2, GraduationCap, Users, HeartPulse];
                    const Icon = StatIcons[idx % StatIcons.length];
                    return (
                      <div key={`${st.label}-${idx}`} className="rounded-xl bg-white/10 p-4 border border-white/10">
                        <Icon className="h-5 w-5 text-sky-300" />
                        <p className="mt-2 text-2xl font-bold">{st.value}</p>
                        <p className="text-xs text-blue-200">{st.label}</p>
                      </div>
                    );
                  })
                ) : (
                  <>
                    <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                      <Building2 className="h-5 w-5 text-sky-300" />
                      <p className="mt-2 text-2xl font-bold">{stats.collegesCount}</p>
                      <p className="text-xs text-blue-200">Partner Colleges</p>
                    </div>
                    <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                      <GraduationCap className="h-5 w-5 text-emerald-300" />
                      <p className="mt-2 text-2xl font-bold">{stats.coursesCount}</p>
                      <p className="text-xs text-blue-200">Active Courses</p>
                    </div>
                    <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                      <Landmark className="h-5 w-5 text-amber-300" />
                      <p className="mt-2 text-2xl font-bold">{stats.universitiesCount}</p>
                      <p className="text-xs text-blue-200">Affiliated Universities</p>
                    </div>
                    <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                      <HeartPulse className="h-5 w-5 text-rose-300" />
                      <p className="mt-2 text-2xl font-bold">
                        {stats.studentsCount > 0 ? stats.studentsCount : "100%"}
                      </p>
                      <p className="text-xs text-blue-200">
                        {stats.studentsCount > 0 ? "Enrolled Students" : "Guided Support"}
                      </p>
                    </div>
                  </>
                )}
              </div>
              <div className="mt-5 rounded-xl bg-blue-950/60 p-4 border border-white/10 text-xs text-blue-100 leading-relaxed">
                Every registration submitted on this page goes directly to our official
                AMKA EduLink Admission Handler desk with instant 12th eligibility check.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About Us */}
      <section id="about" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: primaryColor }}>
            About {s.brandName}
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {s.aboutHeading}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            {s.aboutDescription}
          </p>
        </div>

        {(s.visionText || s.missionText) && (
          <div className="mt-7 grid grid-cols-1 md:grid-cols-2 gap-4">
            {s.visionText && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: primaryColor }}>
                  Our Vision
                </p>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{s.visionText}</p>
              </div>
            )}
            {s.missionText && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: accentColor }}>
                  Our Mission
                </p>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{s.missionText}</p>
              </div>
            )}
          </div>
        )}

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Landmark,
              title: "University Affiliations",
              desc: "Explore recognized colleges affiliated with accredited state and national universities.",
              color: "bg-indigo-50 text-indigo-700",
            },
            {
              icon: Users,
              title: "Personal Counseling",
              desc: "Dedicated Admission Handlers guide students from enquiry to document verification.",
              color: "bg-blue-50 text-blue-700",
            },
            {
              icon: ShieldCheck,
              title: "Secure Records & Receipts",
              desc: "Digital receipts, verified ID cards, exam schedules, and protected student documents.",
              color: "bg-emerald-50 text-emerald-700",
            },
            {
              icon: Award,
              title: "Campus & Career Focus",
              desc: "Practical training, hostel & transport facilities, and modern academic infrastructure.",
              color: "bg-amber-50 text-amber-700",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs hover:shadow-md transition-shadow"
              >
                <div className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${item.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Affiliated Colleges Section (NO LIMITS, NO HARDCODING) */}
      {s.showCollegesSection && (
      <section id="colleges" className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Our Partner Institutions
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Affiliated Colleges
              </h2>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
              {colleges.length} Active {colleges.length === 1 ? "College" : "Colleges"}
            </span>
          </div>

          {colleges.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <Building2 className="mx-auto h-10 w-10 text-slate-400" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                Partner colleges are being updated
              </h3>
              <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                Colleges added inside the AMKA EduLink Admin dashboard will automatically
                appear here right away.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {colleges.map((col) => (
                <div
                  key={col.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/50 p-6 hover:border-blue-300 hover:bg-white hover:shadow-md transition-all cursor-pointer"
                  onClick={() => setSelectedCollege(col)}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-900 text-sm font-bold text-white">
                        {col.code.slice(0, 3)}
                      </div>
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        {col.courses.length} {col.courses.length === 1 ? "Course" : "Courses"}
                      </span>
                    </div>

                    <h3 className="mt-4 text-lg font-bold text-slate-900 group-hover:text-blue-800 transition-colors">
                      {col.name}
                    </h3>

                    <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-blue-700">
                      <Landmark className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{col.university.name}</span>
                    </p>

                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>
                        {col.city}, {col.state}
                      </span>
                    </p>

                    {col.courses.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {col.courses.slice(0, 3).map((course) => (
                          <span
                            key={course.id}
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {course.name}
                          </span>
                        ))}
                        {col.courses.length > 3 && (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                            +{col.courses.length - 3} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-200/80 pt-4">
                    <span className="text-xs font-semibold text-blue-800 group-hover:underline">
                      View Details &amp; Courses
                    </span>
                    <ArrowRight className="h-4 w-4 text-blue-800 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      )}

      {/* Live Explore Courses Section — ONLY UNIQUE COURSES (NO COLLEGE NAMES) */}
      {s.showCoursesSection && (
      <section id="courses" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              AMKA EduLink Programs
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Explore Courses
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Showing all {uniqueCourses.length} unique active {uniqueCourses.length === 1 ? "course" : "courses"} under AMKA EduLink.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Search course or eligibility..."
                className="w-full sm:w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <select
              value={courseLevelFilter}
              onChange={(e) => setCourseLevelFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {Object.entries(LEVEL_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {uniqueCourses.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-slate-400" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              Courses will appear here automatically
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              Once courses are added in the Admin ERP portal, students and agents can
              browse and select them directly from this page.
            </p>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No courses matched your current search or filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setCourseSearch("");
                setCourseLevelFilter("ALL");
              }}
              className="mt-3 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs hover:border-blue-300 hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                      {course.level}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                      <Clock className="h-3.5 w-3.5" />
                      {course.durationLabel || formatDuration(course.durationMonths)}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-900">
                    {course.name}
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-blue-700">
                    AMKA EduLink · {course.department}
                  </p>

                  <p className="mt-3 text-xs text-slate-600 line-clamp-2">
                    <span className="font-semibold text-slate-700">Eligibility:</span>{" "}
                    {course.eligibility}
                  </p>
                  {course.description && (
                    <p className="mt-2 text-xs text-slate-500 line-clamp-2">
                      {course.description}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => applyForCourse(course.id)}
                  className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  Apply Now
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Campus & Program Gallery Section */}
      {/* Our Experienced Faculty Highlight Section */}
      {s.showFacultySection && initialCatalog.faculty && initialCatalog.faculty.length > 0 && (
        <section id="faculty" className="border-t border-slate-200 bg-slate-50 py-14">
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
                  Academic Mentors
                </p>
                <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                  Our Experienced Faculty
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Dedicated principals, professors &amp; clinical specialists guiding our students.
                </p>
              </div>
              <Link
                href="/our-faculty"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800 self-start sm:self-auto"
              >
                View All Faculty →
              </Link>
            </div>
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {initialCatalog.faculty.slice(0, 4).map((f) => (
                <div
                  key={f.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col items-center text-center"
                >
                  {f.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={f.photoUrl}
                      alt={f.fullName}
                      className="h-20 w-20 rounded-full object-cover border-2 border-blue-100"
                    />
                  ) : (
                    <div className="h-20 w-20 rounded-full bg-gradient-to-br from-blue-900 to-indigo-700 text-white font-bold text-lg flex items-center justify-center">
                      {f.fullName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="mt-3 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-bold text-blue-800">
                    {f.designation}
                  </span>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                    {f.salutation ? `${f.salutation} ` : ""}{f.fullName}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{f.department}</p>
                  {f.qualification && (
                    <p className="text-[11px] font-semibold text-slate-700 mt-1">{f.qualification}</p>
                  )}
                  {f.experienceYears !== null && (
                    <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                      {f.experienceYears}+ Years Experience
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {s.showGallerySection && (
      <section id="gallery" className="border-t border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Life at Our Campuses
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Campus &amp; Program Gallery
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Photos uploaded by our college teams and admission staff appear here
                automatically.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "COLLEGE_PHOTO", label: "College Photos" },
                  { id: "PROGRAM_PHOTO", label: "Program Photos" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGalleryTab(tab.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    galleryTab === tab.id
                      ? "bg-blue-900 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              {colleges.length > 0 && (
                <select
                  value={galleryCollegeFilter}
                  onChange={(e) => setGalleryCollegeFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ALL">All Colleges</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {filteredGallery.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <Images className="mx-auto h-10 w-10 text-slate-400" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                No gallery photos published yet
              </h3>
              <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                College employees and admins can upload College Photos and Program Photos
                anytime inside the ERP Gallery module.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGallery.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setLightboxPhoto(photo)}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 text-left shadow-xs hover:border-blue-300 hover:shadow-md transition-all cursor-pointer"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-200">
                    <img
                      src={photo.imageUrl}
                      alt={photo.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span
                      className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-xs ${
                        photo.category === "COLLEGE_PHOTO"
                          ? "bg-blue-900/90 text-white"
                          : "bg-emerald-700/90 text-white"
                      }`}
                    >
                      {photo.category === "COLLEGE_PHOTO" ? "College Photo" : "Program Photo"}
                    </span>
                  </div>
                  <div className="p-4">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {photo.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      {photo.collegeName ?? "AMKA EduLink"}
                      {photo.eventDate ? ` · ${photo.eventDate}` : ""}
                    </p>
                    {photo.caption && (
                      <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">
                        {photo.caption}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
      )}

      {/* Public Registration Section (Student Registration + Become an Agent Tabs) */}
      {showRegSection ? (
      <section
        id="register"
        className="border-t border-slate-200 bg-gradient-to-b from-blue-50/70 to-white py-16"
      >
        <div id="agent-register" className="scroll-mt-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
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
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Student Registration Form
            </h2>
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
              ].map((s) => (
                <div
                  key={s.step}
                  className="flex items-start gap-3 rounded-xl border border-blue-100 bg-white p-4"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-900 text-xs font-bold text-white">
                    {s.step}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{s.title}</p>
                    <p className="text-xs text-slate-500">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={scrollToAgentForm}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <Handshake className="h-4 w-4" />
              Are you an Admission Agent? Register as Partner →
            </button>
          </div>

          <div className="lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              {successInfo ? (
                <div className="space-y-5 text-center py-6">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">
                      Registration Received!
                    </h3>
                    <p className="mt-2 text-sm text-slate-600">{successInfo.message}</p>
                  </div>

                  <div className="mx-auto max-w-md rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                      Your Reference ID
                    </p>
                    <p className="font-mono text-2xl font-bold text-emerald-900">
                      {successInfo.referenceId}
                    </p>
                    {successInfo.courseName && (
                      <p className="text-xs text-emerald-800">
                        Institution: <strong>AMKA EduLink</strong> · Course: {successInfo.courseName}
                        {successInfo.programLevelLabel ? ` (${successInfo.programLevelLabel})` : ""}
                      </p>
                    )}
                    {successInfo.twelfthPercent !== null && (
                      <div className="pt-1 flex items-center justify-center gap-2 text-xs">
                        <span className="font-semibold text-slate-700">
                          12th % (E+P+C+B): {successInfo.twelfthPercent.toFixed(2)}%
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                            successInfo.eligibilityStatus === "Eligible"
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                              : "bg-red-100 text-red-700 border border-red-300"
                          }`}
                        >
                          {successInfo.eligibilityStatus === "Eligible"
                            ? "Eligible (50% & Above)"
                            : "Not Eligible (Below 50%)"}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mx-auto max-w-md rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-left text-xs text-amber-900">
                    <p className="font-bold">Mandatory Original Document Verification:</p>
                    <p className="mt-0.5 leading-relaxed">
                      Download your Provisional Registration Receipt below for the exact{" "}
                      <strong>{successInfo.programLevelLabel || "course-wise"}</strong>{" "}
                      original documents checklist. Physical verification at the college is
                      mandatory to confirm admission.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    {successInfo.receiptPdfUrl && (
                      <a
                        href={successInfo.receiptPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-800 transition-colors"
                      >
                        <BookOpen className="h-4 w-4" />
                        Download Registration Confirmation Receipt (PDF)
                      </a>
                    )}
                    <a
                      href={buildWhatsAppUrl(
                        effectiveWhatsapp || successInfo.collegePhone,
                        `Hello ${s.brandName}, I submitted my student registration. Reference ID: ${successInfo.referenceId}.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Chat on WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => setSuccessInfo(null)}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      Submit Another Registration
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRegistrationSubmit} className="space-y-5">
                  {/* Honeypot anti-spam field */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="companyWebsite">Leave empty</label>
                    <input
                      id="companyWebsite"
                      name="companyWebsite"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={companyWebsite}
                      onChange={(e) => setCompanyWebsite(e.target.value)}
                    />
                  </div>

                  {formError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                      {formError}
                    </div>
                  )}

                  {/* Institution & Course */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Preferred Institution
                      </label>
                      <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-sm font-bold text-blue-950">
                        <span>AMKA EduLink</span>
                        <span className="rounded bg-blue-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Official
                        </span>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-course" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Preferred Course <span className="text-red-500">*</span>
                      </label>
                      <select
                        id="reg-course"
                        required
                        value={courseId}
                        onChange={(e) => setCourseId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="">Select preferred course...</option>
                        {uniqueCourses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.level})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Personal Details */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Student Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name as per Aadhaar"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-dob" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Date of Birth <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-dob"
                        type="date"
                        required
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-father" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Father Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-father"
                        type="text"
                        required
                        value={fatherName}
                        onChange={(e) => setFatherName(e.target.value)}
                        placeholder="Father's full name"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-mother" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Mother Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-mother"
                        type="text"
                        required
                        value={motherName}
                        onChange={(e) => setMotherName(e.target.value)}
                        placeholder="Mother's full name"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-phone" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Mobile / WhatsApp Number <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Email Address <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@example.com"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>
                  </div>

                  {/* 10th % & NEET Rank */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-10th" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        10th Percentage (%) <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-10th"
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        required
                        value={tenthPercent}
                        onChange={(e) => setTenthPercent(e.target.value)}
                        placeholder="e.g. 82.5"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-neet" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        NEET Exam Ranking <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="reg-neet"
                        type="text"
                        value={neetRank}
                        onChange={(e) => setNeetRank(e.target.value)}
                        placeholder="All India Rank (leave blank if N/A)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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
                          {twelfthCalc.eligible
                            ? "Eligible (50% & Above)"
                            : "Not Eligible (Below 50%)"}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <label htmlFor="reg-eng" className="mb-1 block text-xs font-semibold text-slate-700">
                          English *
                        </label>
                        <input
                          id="reg-eng"
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          required
                          placeholder="0–100"
                          value={englishMarks}
                          onChange={(e) => setEnglishMarks(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-phy" className="mb-1 block text-xs font-semibold text-slate-700">
                          Physics *
                        </label>
                        <input
                          id="reg-phy"
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          required
                          placeholder="0–100"
                          value={physicsMarks}
                          onChange={(e) => setPhysicsMarks(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-chem" className="mb-1 block text-xs font-semibold text-slate-700">
                          Chemistry *
                        </label>
                        <input
                          id="reg-chem"
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          required
                          placeholder="0–100"
                          value={chemistryMarks}
                          onChange={(e) => setChemistryMarks(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-bio" className="mb-1 block text-xs font-semibold text-slate-700">
                          Biology *
                        </label>
                        <input
                          id="reg-bio"
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          required
                          placeholder="0–100"
                          value={biologyMarks}
                          onChange={(e) => setBiologyMarks(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                      <label htmlFor="reg-aadhaar" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Aadhaar Number (12 Digits) <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-aadhaar"
                        type="text"
                        inputMode="numeric"
                        maxLength={14}
                        required
                        value={aadhaarNumber}
                        onChange={(e) =>
                          setAadhaarNumber(e.target.value.replace(/[^\d\s]/g, "").slice(0, 14))
                        }
                        placeholder="12-digit Aadhaar number"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                      <p className="mt-1 text-[10px] text-slate-500">
                        Encrypted securely — visible only to authorized admission staff.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="reg-notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Message / Notes <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="reg-notes"
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Hostel, scholarship, or callback timing..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="reg-ref" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Referral / Agent Code <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          id="reg-ref"
                          type="text"
                          value={referralCode}
                          onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                          placeholder="e.g. AGT-0001"
                          className="sm:w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                        {verifiedReferral && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                            ✓ Referred by: {verifiedReferral.agencyName} ({verifiedReferral.agentCode})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-address" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Aadhaar Address (Full Address) <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      id="reg-address"
                      rows={2}
                      required
                      value={aadhaarAddress}
                      onChange={(e) => setAadhaarAddress(e.target.value)}
                      placeholder="Complete residential address as printed on Aadhaar card"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || uniqueCourses.length === 0}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-900 px-6 py-3 text-sm font-bold text-white shadow-xs hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? "Submitting Registration..." : "Submit Student Registration"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
          ) : (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-5">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Partner Network Registration
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Become an Authorized Agent
            </h2>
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
                  desc: "Submit leads, track student admissions, and view your private commission ledger.",
                },
                {
                  step: "3",
                  title: "Fast Onboarding & Approval",
                  desc: "Receive your AGQ Reference ID instantly and connect directly via WhatsApp.",
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-white p-4"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">
                    {s.step}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{s.title}</p>
                    <p className="text-xs text-slate-500">{s.desc}</p>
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
                  {/* Honeypot anti-spam field */}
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

                  {/* Multi-Course Selection Checkboxes / Chips (NO College Names) */}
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
        </div>
      </section>
      ) : (
        <section id="register" className="border-t border-slate-200 bg-white py-14">
          <div className="mx-auto max-w-3xl px-4 text-center space-y-3">
            <h2 className="text-xl font-bold text-slate-900">Online Registration Temporarily Paused</h2>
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
          </div>
        </section>
      )}

      {/* Contact & Footer */}
      <footer id="contact" className="mt-auto bg-slate-950 text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <img
                src={footerLogoSrc}
                alt={s.brandName}
                className="h-10 w-auto max-w-[200px] object-contain"
              />
              <p className="text-xs leading-relaxed text-slate-400">
                {s.brandTagline || "Trusted guidance for university-affiliated college admissions, student records, transparent fees, and campus support."}
              </p>
              {(s.instagramUrl || s.facebookUrl || s.youtubeUrl || s.linkedinUrl) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {s.instagramUrl && (
                    <a href={s.instagramUrl} target="_blank" rel="noopener noreferrer" className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700">
                      Instagram
                    </a>
                  )}
                  {s.facebookUrl && (
                    <a href={s.facebookUrl} target="_blank" rel="noopener noreferrer" className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700">
                      Facebook
                    </a>
                  )}
                  {s.youtubeUrl && (
                    <a href={s.youtubeUrl} target="_blank" rel="noopener noreferrer" className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700">
                      YouTube
                    </a>
                  )}
                  {s.linkedinUrl && (
                    <a href={s.linkedinUrl} target="_blank" rel="noopener noreferrer" className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700">
                      LinkedIn
                    </a>
                  )}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Quick Links
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {visibleNavLinks.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} className="hover:text-white transition-colors">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                ERP Portal Login
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {PORTAL_ROLES.map((portal) => (
                  <li key={portal.key}>
                    <Link
                      href={`/login?role=${portal.key}`}
                      className="hover:text-white transition-colors"
                    >
                      {portal.label} Login
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Admission Contact
              </h3>
              {effectivePhone || effectiveEmail || effectiveLocation ? (
                <div className="space-y-2 text-xs">
                  {effectivePhone && (
                    <p className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 text-blue-400" />
                      <span>
                        {effectivePhone}
                        {s.secondaryPhone ? ` / ${s.secondaryPhone}` : ""}
                      </span>
                    </p>
                  )}
                  {effectiveEmail && (
                    <p className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-blue-400" />
                      <span>{effectiveEmail}</span>
                    </p>
                  )}
                  {effectiveLocation && (
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                      <span>{effectiveLocation}</span>
                    </p>
                  )}
                  {s.officeTimings && (
                    <p className="flex items-center gap-2 text-slate-400">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                      <span>{s.officeTimings}</span>
                    </p>
                  )}
                  {s.googleMapsUrl && (
                    <a
                      href={s.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-blue-400 hover:underline text-[11px]"
                    >
                      View on Google Maps ↗
                    </a>
                  )}
                  {effectiveWhatsapp && (
                    <a
                      href={buildWhatsAppUrl(effectiveWhatsapp, effectiveWaMessage)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp Admission Desk
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Official college contact and WhatsApp details appear here automatically
                  once configured in Website Settings or added inside Colleges.
                </p>
              )}
            </div>
          </div>

          <div className="mt-10 border-t border-slate-800 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>{s.footerCopyrightText || `© ${new Date().getFullYear()} ${s.brandName}. All rights reserved.`}</p>
            <p>Secure Multi-College Admission &amp; ERP Platform</p>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Help Widget */}
      {s.showWhatsappWidget && effectiveWhatsapp && (
        <a
          href={buildWhatsAppUrl(effectiveWhatsapp, effectiveWaMessage)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat on WhatsApp"
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xl shadow-emerald-950/25 hover:bg-emerald-700 hover:scale-105 transition-all"
        >
          <MessageCircle className="h-5 w-5" />
          <span className="hidden sm:inline">WhatsApp Help</span>
        </a>
      )}

      {/* College Detail Modal */}
      {selectedCollege && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedCollege(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5">
              <div>
                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                  {selectedCollege.code}
                </span>
                <h3 className="mt-2 text-xl font-bold text-slate-900">
                  {selectedCollege.name}
                </h3>
                <p className="mt-0.5 text-xs font-medium text-blue-700">
                  Affiliated with {selectedCollege.university.name} (
                  {selectedCollege.university.code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCollege(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6 p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200">
                  <p className="font-semibold text-slate-500">Location</p>
                  <p className="mt-1 font-medium text-slate-900">
                    {[selectedCollege.address, selectedCollege.city, selectedCollege.state, selectedCollege.pincode]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200 space-y-1">
                  <p className="font-semibold text-slate-500">Official Contact</p>
                  <p className="font-medium text-slate-900">{selectedCollege.contactPhone}</p>
                  <p className="text-slate-600">{selectedCollege.contactEmail}</p>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Available Courses ({selectedCollege.courses.length})
                </h4>
                {selectedCollege.courses.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No active courses listed yet for this college.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {selectedCollege.courses.map((course) => (
                      <div
                        key={course.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900">
                              {course.name}
                            </p>
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                              {course.level}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {course.department} · {formatDuration(course.durationMonths)} ·{" "}
                            Eligibility: {course.eligibility}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => applyForCourse(course.id)}
                          className="shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                        >
                          Apply
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <a
                  href={buildWhatsAppUrl(
                    selectedCollege.contactPhone,
                    `Hello, I am interested in admission at ${selectedCollege.name}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => applyForCourse(selectedCollege.courses[0]?.id)}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                >
                  Apply for this College
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Gallery Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-2xl bg-slate-900 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative flex items-center justify-center bg-black max-h-[70vh]">
              <img
                src={lightboxPhoto.imageUrl}
                alt={lightboxPhoto.title}
                className="max-h-[70vh] w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="absolute right-3 top-3 rounded-full bg-slate-900/80 p-2 text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Close lightbox"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    lightboxPhoto.category === "COLLEGE_PHOTO"
                      ? "bg-blue-600 text-white"
                      : "bg-emerald-600 text-white"
                  }`}
                >
                  {lightboxPhoto.category === "COLLEGE_PHOTO"
                    ? "College Photo"
                    : "Program Photo"}
                </span>
                {lightboxPhoto.collegeName && (
                  <span className="text-xs font-medium text-blue-300">
                    {lightboxPhoto.collegeName}
                  </span>
                )}
                {lightboxPhoto.eventDate && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <Calendar className="h-3 w-3" />
                    {lightboxPhoto.eventDate}
                  </span>
                )}
              </div>
              <h3 className="text-lg font-bold">{lightboxPhoto.title}</h3>
              {lightboxPhoto.caption && (
                <p className="text-sm text-slate-300">{lightboxPhoto.caption}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
