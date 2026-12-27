"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  Building2,
  GraduationCap,
  Search,
  Users,
} from "lucide-react";
import type { PublicFacultyItem } from "@/lib/public-catalog";

function displayName(sal: string | null, name: string): string {
  const clean = name.trim();
  if (!sal?.trim()) return clean;
  if (clean.toLowerCase().startsWith(sal.trim().toLowerCase())) return clean;
  return `${sal.trim()} ${clean}`;
}

function Avatar({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const [err, setErr] = React.useState(false);
  if (photoUrl && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        onError={() => setErr(true)}
        className="h-24 w-24 rounded-2xl object-cover border-2 border-white shadow-md shrink-0 bg-slate-100"
      />
    );
  }
  const init =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "AM";
  return (
    <div className="h-24 w-24 rounded-2xl bg-gradient-to-br from-blue-900 to-indigo-700 text-white font-bold text-2xl flex items-center justify-center shadow-md shrink-0">
      {init}
    </div>
  );
}

export function PublicFacultyClient({
  faculty,
  colleges,
  customLogoUrl,
  brandName = "AMKA EduLink",
  primaryColor = "#1e3a8a",
  footerCopyrightText,
}: {
  faculty: PublicFacultyItem[];
  colleges: Array<{ id: string; name: string; code: string }>;
  customLogoUrl: string | null;
  brandName?: string;
  primaryColor?: string;
  footerCopyrightText?: string;
}) {
  const [search, setSearch] = React.useState("");
  const [collegeId, setCollegeId] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [category, setCategory] = React.useState<"ALL" | "TEACHING" | "EXTERNAL_VISITING">("ALL");

  const departments = React.useMemo(
    () => Array.from(new Set(faculty.map((f) => f.department).filter(Boolean))).sort(),
    [faculty]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return faculty.filter((f) => {
      if (category !== "ALL" && f.category !== category) return false;
      if (collegeId && f.collegeId && f.collegeId !== collegeId) return false;
      if (department && f.department !== department) return false;
      if (!q) return true;
      return (
        f.fullName.toLowerCase().includes(q) ||
        f.designation.toLowerCase().includes(q) ||
        f.department.toLowerCase().includes(q) ||
        (f.specialization ?? "").toLowerCase().includes(q) ||
        (f.qualification ?? "").toLowerCase().includes(q)
      );
    });
  }, [faculty, search, collegeId, department, category]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={customLogoUrl || "/logo.svg"}
              alt={brandName}
              className="h-9 w-auto object-contain"
            />
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-blue-900"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Home
            </Link>
            <Link
              href="/#register"
              className="hidden sm:inline-flex items-center rounded-xl px-4 py-2 text-xs font-bold text-white hover:opacity-90"
              style={{ backgroundColor: primaryColor }}
            >
              Apply / Register
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section
        className="text-white py-14"
        style={{ background: `linear-gradient(135deg, ${primaryColor}, #0f172a)` }}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-semibold text-blue-100">
            <Users className="h-3.5 w-3.5" /> Experienced Academicians &amp; Clinicians
          </span>
          <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight">
            Our Experienced Faculty
          </h1>
          <p className="mt-2.5 max-w-2xl mx-auto text-sm sm:text-base text-blue-100/90">
            Meet the dedicated principals, professors, lecturers, and visiting clinical specialists mentoring students across AMKA EduLink affiliated colleges.
          </p>
        </div>
      </section>

      {/* Filters */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search faculty name, specialization, qualification..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>
          <select
            value={collegeId}
            onChange={(e) => setCollegeId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"
          >
            <option value="">All Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <div className="flex gap-1.5">
            {(
              [
                { k: "ALL", l: "All" },
                { k: "TEACHING", l: "Teaching" },
                { k: "EXTERNAL_VISITING", l: "Visiting" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.k}
                type="button"
                onClick={() => setCategory(btn.k)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                  category === btn.k
                    ? "bg-blue-900 text-white border-blue-900"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {btn.l}
              </button>
            ))}
          </div>
        </div>

        {/* Cards Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Users className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-base font-semibold text-slate-700">
              No published faculty profiles match your filter yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Profiles enabled for website display inside the ERP appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs hover:border-blue-300 hover:shadow-md transition-all flex flex-col gap-4"
              >
                <div className="flex items-start gap-4">
                  <Avatar name={f.fullName} photoUrl={f.photoUrl} />
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-bold text-blue-800">
                      {f.designation}
                    </span>
                    <h2 className="mt-1.5 text-base font-bold text-slate-900 leading-snug">
                      {displayName(f.salutation, f.fullName)}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-slate-600 flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{f.collegeName}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{f.department}</p>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-700">
                  {f.qualification && (
                    <p className="flex items-center gap-1.5">
                      <GraduationCap className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                      <span>
                        <strong>{f.qualification}</strong>
                        {f.specialization ? ` — ${f.specialization}` : ""}
                      </span>
                    </p>
                  )}
                  {f.experienceYears !== null && (
                    <p className="flex items-center gap-1.5">
                      <Award className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <span>{f.experienceYears}+ Years Experience</span>
                    </p>
                  )}
                </div>

                {f.bio && (
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {f.bio}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        {footerCopyrightText || `© ${new Date().getFullYear()} ${brandName}`} · Only verified academic profiles approved by Administration are displayed publicly.
      </footer>
    </div>
  );
}
