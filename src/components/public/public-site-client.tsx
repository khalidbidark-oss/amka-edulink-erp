"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  GraduationCap,
  HeartPulse,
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
} from "lucide-react";
import { toast } from "sonner";
import type {
  PublicCatalogData,
  PublicCollegeItem,
} from "@/lib/public-catalog";
import { PORTAL_ROLES } from "@/lib/auth-portal";

const NAV_LINKS = [
  { label: "Home", href: "#home" },
  { label: "About Us", href: "#about" },
  { label: "Colleges", href: "#colleges" },
  { label: "Courses", href: "#courses" },
  { label: "Student Registration", href: "#register" },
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
  const { colleges, courses, stats } = initialCatalog;

  // Navbar dropdown & mobile drawer
  const [loginOpen, setLoginOpen] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const loginRef = React.useRef<HTMLDivElement>(null);

  // College detail modal
  const [selectedCollege, setSelectedCollege] = React.useState<PublicCollegeItem | null>(
    null
  );

  // Courses filter
  const [courseSearch, setCourseSearch] = React.useState("");
  const [courseCollegeFilter, setCourseCollegeFilter] = React.useState("ALL");
  const [courseLevelFilter, setCourseLevelFilter] = React.useState("ALL");

  // Registration form
  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [cityState, setCityState] = React.useState("");
  const [collegeId, setCollegeId] = React.useState(colleges[0]?.id ?? "");
  const [courseId, setCourseId] = React.useState("");
  const [qualification, setQualification] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [companyWebsite, setCompanyWebsite] = React.useState(""); // honeypot
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [successInfo, setSuccessInfo] = React.useState<{
    referenceId: string;
    message: string;
    collegeName: string;
    collegePhone: string | null;
    courseName: string | null;
  } | null>(null);

  const primaryContactCollege = colleges[0] ?? null;

  // Close login dropdown on outside click or Escape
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
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Filtered courses list
  const filteredCourses = React.useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      if (courseCollegeFilter !== "ALL" && c.collegeId !== courseCollegeFilter) {
        return false;
      }
      if (courseLevelFilter !== "ALL" && c.level !== courseLevelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.collegeName.toLowerCase().includes(q) ||
        c.universityName.toLowerCase().includes(q) ||
        c.eligibility.toLowerCase().includes(q)
      );
    });
  }, [courses, courseSearch, courseCollegeFilter, courseLevelFilter]);

  // Courses available inside the registration form dropdown
  const registrationCourses = React.useMemo(() => {
    if (!collegeId) return courses;
    return courses.filter((c) => c.collegeId === collegeId);
  }, [courses, collegeId]);

  function applyFor(targetCollegeId: string, targetCourseId?: string) {
    setCollegeId(targetCollegeId);
    setCourseId(targetCourseId ?? "");
    setSelectedCollege(null);
    setSuccessInfo(null);
    setFormError(null);
    const el = document.getElementById("register");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleRegistrationSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!collegeId) {
      setFormError("Please select a preferred college before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          email,
          cityState,
          collegeId,
          courseId,
          qualification,
          notes,
          companyWebsite,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Could not submit your enquiry. Please try again.");
        setSubmitting(false);
        return;
      }

      setSuccessInfo({
        referenceId: json.referenceId,
        message: json.message,
        collegeName: json.collegeName || "AMKA EduLink",
        collegePhone: json.collegePhone || primaryContactCollege?.contactPhone || null,
        courseName: json.courseName || null,
      });
      toast.success("Registration submitted successfully!");
      setFullName("");
      setPhone("");
      setEmail("");
      setCityState("");
      setCourseId("");
      setQualification("");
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
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <a href="#home" className="flex items-center gap-2.5 shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-900 text-white font-bold text-lg shadow-xs">
              A
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-slate-900 leading-tight">
                AMKA EduLink
              </p>
              <p className="text-[10px] font-medium text-blue-700 leading-tight">
                Colleges &amp; Admissions
              </p>
            </div>
          </a>

          {/* Desktop Quick Links */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-800 transition-colors"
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
                className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-800 transition-colors cursor-pointer"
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
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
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
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-900 text-white">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 sm:py-22 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-blue-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Admissions Open — University-Affiliated Colleges &amp; Programs
            </div>

            <h1 className="text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.12]">
              Build Your Future with Trusted Colleges &amp; Guided Admissions
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-blue-100 sm:text-base">
              AMKA EduLink connects students and parents with recognized colleges across
              healthcare, nursing, paramedical, management, and degree programs — offering
              transparent counseling, document verification, and end-to-end admission support.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#register"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-blue-950 shadow-lg shadow-blue-950/25 hover:bg-blue-50 transition-colors"
              >
                Apply / Register Now
                <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="#colleges"
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
              >
                Explore Colleges &amp; Courses
              </a>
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

          {/* Right Highlight Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur-md">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">
                Live Academic Network
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3.5">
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
                  <p className="mt-2 text-2xl font-bold">100%</p>
                  <p className="text-xs text-blue-200">Guided Support</p>
                </div>
              </div>
              <div className="mt-5 rounded-xl bg-blue-950/60 p-4 border border-white/10 text-xs text-blue-100 leading-relaxed">
                Every enquiry submitted on this page goes directly to our official Admission
                Handler desk inside AMKA EduLink ERP for fast follow-up and confirmation.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About Us & College Overview */}
      <section id="about" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            About AMKA EduLink
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Transparent, Student-First College Guidance &amp; Campus Support
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            We help students and families make confident academic decisions by bringing
            affiliated colleges, verified course eligibility, clear fee structures, and
            dedicated admission counseling under one trusted platform.
          </p>
        </div>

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

      {/* Live Colleges Section */}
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
              <p className="mt-2 text-sm text-slate-600">
                Loaded live from our official database. Click any college to view full
                details and available courses.
              </p>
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

      {/* Live Courses Section */}
      <section id="courses" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Programs Offered
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Explore Courses
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Search or filter by college and program level, then apply directly online.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Search course or department..."
                className="w-full sm:w-60 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <select
              value={courseCollegeFilter}
              onChange={(e) => setCourseCollegeFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="ALL">All Colleges</option>
              {colleges.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>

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

        {courses.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-slate-400" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              Courses will appear here automatically
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              Once colleges and courses are added in the Admin ERP portal, students can
              browse, filter, and apply directly from this page.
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
                setCourseCollegeFilter("ALL");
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
                      {formatDuration(course.durationMonths)}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-900">
                    {course.name}
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    {course.department} · {course.collegeCode}
                  </p>

                  <p className="mt-3 text-xs text-slate-600 line-clamp-2">
                    <span className="font-semibold text-slate-700">College:</span>{" "}
                    {course.collegeName}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">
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
                  onClick={() => applyFor(course.collegeId, course.id)}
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

      {/* Public Student Registration / Admission Enquiry Form */}
      <section
        id="register"
        className="border-t border-slate-200 bg-gradient-to-b from-blue-50/70 to-white py-16"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          {/* Left Guidance Column */}
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Online Admission Enquiry
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Student Registration Form
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Fill out this quick registration form. Your enquiry is saved directly into
              our official Admission CRM so our Admission Handler team can call or
              WhatsApp you with eligibility, fee structure, and seat confirmation steps.
            </p>

            <div className="space-y-3 pt-2">
              {[
                {
                  step: "1",
                  title: "Submit Your Details",
                  desc: "Choose your preferred college and course in under 2 minutes.",
                },
                {
                  step: "2",
                  title: "Receive Reference ID",
                  desc: "Get an instant tracking ID and direct WhatsApp contact option.",
                },
                {
                  step: "3",
                  title: "Counseling & Admission",
                  desc: "Our team verifies eligibility and guides document & fee steps.",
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
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              {successInfo ? (
                <div className="space-y-5 text-center py-4">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">
                      Registration Received!
                    </h3>
                    <p className="mt-2 text-sm text-slate-600">{successInfo.message}</p>
                  </div>

                  <div className="mx-auto max-w-sm rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                      Your Reference ID
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold text-emerald-900">
                      {successInfo.referenceId}
                    </p>
                    {successInfo.courseName && (
                      <p className="mt-1 text-xs text-emerald-800">
                        Course: {successInfo.courseName}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <a
                      href={buildWhatsAppUrl(
                        successInfo.collegePhone,
                        `Hello AMKA EduLink, I just submitted my admission enquiry. Reference ID: ${successInfo.referenceId} for ${successInfo.collegeName}.`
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
                      Submit Another Enquiry
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRegistrationSubmit} className="space-y-4">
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

                  {colleges.length === 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                      Colleges are currently being configured inside the ERP portal. Please
                      check back shortly or reach out via the Contact section below.
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Student Full Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Rahul Sharma"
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
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

                    <div>
                      <label htmlFor="reg-city" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        City / State
                      </label>
                      <input
                        id="reg-city"
                        type="text"
                        value={cityState}
                        onChange={(e) => setCityState(e.target.value)}
                        placeholder="e.g. Lucknow, Uttar Pradesh"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-college" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Preferred College <span className="text-red-500">*</span>
                      </label>
                      <select
                        id="reg-college"
                        required
                        value={collegeId}
                        onChange={(e) => {
                          setCollegeId(e.target.value);
                          setCourseId("");
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="">Select a college</option>
                        {colleges.map((col) => (
                          <option key={col.id} value={col.id}>
                            {col.name} ({col.city})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="reg-course" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Preferred Course
                      </label>
                      <select
                        id="reg-course"
                        value={courseId}
                        onChange={(e) => setCourseId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="">Not sure yet / Counseling needed</option>
                        {registrationCourses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.level})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-qual" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      10th / 12th Qualification &amp; Percentage
                    </label>
                    <input
                      id="reg-qual"
                      type="text"
                      value={qualification}
                      onChange={(e) => setQualification(e.target.value)}
                      placeholder="e.g. 12th PCB — 78%, 10th — 82%"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Message / Questions
                    </label>
                    <textarea
                      id="reg-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ask about fees, hostel, scholarships, or batch dates..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || colleges.length === 0}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-900 px-6 py-3 text-sm font-bold text-white shadow-xs hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? "Submitting Registration..." : "Submit Student Registration"}
                  </button>

                  <p className="text-center text-[11px] text-slate-500">
                    Your details are stored securely and used solely by our Admission team to
                    follow up on your enquiry.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Contact & Footer */}
      <footer id="contact" className="mt-auto bg-slate-950 text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-bold">
                  A
                </div>
                <div>
                  <p className="text-sm font-bold text-white">AMKA EduLink</p>
                  <p className="text-[11px] text-slate-400">Multi-College ERP &amp; Admissions</p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Trusted guidance for university-affiliated college admissions, student
                records, transparent fees, and campus support.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Quick Links
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {NAV_LINKS.map((link) => (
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
              {primaryContactCollege ? (
                <div className="space-y-2 text-xs">
                  <p className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-blue-400" />
                    <span>{primaryContactCollege.contactPhone}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-blue-400" />
                    <span>{primaryContactCollege.contactEmail}</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                    <span>
                      {primaryContactCollege.city}, {primaryContactCollege.state}
                    </span>
                  </p>
                  <a
                    href={buildWhatsAppUrl(
                      primaryContactCollege.contactPhone,
                      "Hello AMKA EduLink, I would like admission guidance."
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp Admission Desk
                  </a>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Official college contact and WhatsApp details appear here automatically
                  once a college is added inside the Admin ERP portal.
                </p>
              )}
            </div>
          </div>

          <div className="mt-10 border-t border-slate-800 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} AMKA EduLink. All rights reserved.</p>
            <p>Secure Multi-College Admission &amp; ERP Platform</p>
          </div>
        </div>
      </footer>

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
                          onClick={() => applyFor(selectedCollege.id, course.id)}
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
                  onClick={() => applyFor(selectedCollege.id)}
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
    </div>
  );
}
