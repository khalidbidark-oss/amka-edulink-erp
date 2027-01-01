"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  Handshake,
  Lock,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";

export function PortalLoginClient({
  portalScope,
  customLogoUrl,
  darkLogoUrl,
  brandName = "AMKA EduLink",
  primaryColor = "#1d4ed8",
}: {
  portalScope: "AGENT" | "STUDENT" | "COLLEGE";
  customLogoUrl?: string | null;
  darkLogoUrl?: string | null;
  brandName?: string;
  primaryColor?: string;
}) {
  const isAgent = portalScope === "AGENT";
  const isCollege = portalScope === "COLLEGE";
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [idUnlocked, setIdUnlocked] = React.useState(false);
  const [pwdUnlocked, setPwdUnlocked] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleClear() {
    setIdentifier("");
    setPassword("");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          portalScope,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Sign in failed. Please check your credentials.");
        setLoading(false);
        return;
      }
      if (data.requiresTwoFactor) {
        setError("Two-factor verification is enabled on this account. Please use the standard verification flow.");
        setLoading(false);
        return;
      }
      toast.success(`Welcome back, ${data.user?.fullName || "Partner"}`);
      const destination = isAgent ? "/agent-portal" : data.redirectTo || "/dashboard";
      window.location.assign(destination);
    } catch {
      setError("Network error while signing in.");
      setLoading(false);
    }
  }

  const PortalIcon = isAgent ? Handshake : isCollege ? Building2 : GraduationCap;

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Brand Panel */}
      <div
        className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 text-white"
        style={{
          background: `linear-gradient(135deg, #0f172a 0%, ${primaryColor} 100%)`,
        }}
      >
        <div>
          <Link href="/" className="inline-flex items-center gap-3">
            <img
              src={darkLogoUrl || customLogoUrl || "/logo.svg"}
              alt={brandName}
              className="h-10 w-auto max-w-[200px] object-contain"
            />
          </Link>
        </div>

        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold">
            <PortalIcon className="h-4 w-4" />
            <span>
              {isAgent
                ? "Partner Agent Portal"
                : isCollege
                  ? "Affiliated & Subscribed Colleges"
                  : "Student Self-Service Portal"}
            </span>
          </div>
          <h1 className="text-3xl font-bold leading-tight">
            {isAgent
              ? "Agent Partner Login"
              : isCollege
                ? "College ERP & Subscription Login"
                : "Student Portal Login"}
          </h1>
          <p className="text-sm text-blue-100/90 leading-relaxed max-w-md">
            {isAgent
              ? "Submit student applications to AMKA EduLink HQ, view agreed course-wise fixed rates & MoU, track college allocation, and monitor your student fee history."
              : isCollege
                ? "For affiliated & subscribed partner colleges — manage admissions, students, fees & campus operations."
                : "Access your attendance, fee ledger, downloadable receipts, class timetable, and exam results securely."}
          </p>
        </div>

        <p className="text-xs text-blue-100/70">
          © {new Date().getFullYear()} {brandName}. Privacy-isolated authentication.
        </p>
      </div>

      {/* Right Login Form */}
      <div className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Main Website
            </Link>
            <div className="flex items-center gap-2 text-xs">
              {!isAgent && (
                <Link href="/agent-login" className="text-slate-500 hover:text-blue-700">
                  Agent Login
                </Link>
              )}
              {portalScope !== "STUDENT" && (
                <>
                  {!isAgent && <span className="text-slate-300">|</span>}
                  <Link href="/student-login" className="text-slate-500 hover:text-blue-700">
                    Student Login
                  </Link>
                </>
              )}
              {!isCollege && (
                <>
                  <span className="text-slate-300">|</span>
                  <Link href="/college-login" className="text-slate-500 hover:text-blue-700">
                    College Login
                  </Link>
                </>
              )}
              <span className="text-slate-300">|</span>
              <Link href="/login" className="text-slate-500 hover:text-blue-700">
                Staff ERP
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {isAgent
                  ? "Agent Partner Login"
                  : isCollege
                    ? "College ERP & Subscription Login"
                    : "Student Portal Login"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isAgent
                  ? "AMKA EduLink Partner Portal — Strictly for Registered Agents"
                  : isCollege
                    ? "For affiliated & subscribed partner colleges — manage admissions, students, fees & campus operations"
                    : "AMKA EduLink Student Portal — Attendance, Fees, Receipts, Timetable & Results"}
              </p>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
              {/* Decoy inputs to prevent Chromium credential autofill */}
              <input type="text" name="fake_u" autoComplete="username" tabIndex={-1} aria-hidden="true" className="sr-only" />
              <input type="password" name="fake_p" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className="sr-only" />

              <div>
                <Label htmlFor="portal-identifier">
                  {isAgent
                    ? "Agent Code or Registered Email *"
                    : isCollege
                      ? "College Staff Email *"
                      : "Enrollment No. or Registered Email *"}
                </Label>
                <Input
                  id="portal-identifier"
                  name={`portal_id_${portalScope.toLowerCase()}`}
                  type="text"
                  required
                  autoComplete="off"
                  readOnly={!idUnlocked}
                  onFocus={() => setIdUnlocked(true)}
                  placeholder={
                    isAgent
                      ? "e.g. AGT-0001 or agent@agency.com"
                      : isCollege
                        ? "e.g. principal@college.edu.in"
                        : "e.g. AMKA-2026-0001 or student@email.com"
                  }
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="portal-password">Password *</Label>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" /> Clear Fields
                  </button>
                </div>
                <div className="relative mt-1">
                  <Input
                    id="portal-password"
                    name={`portal_pwd_${portalScope.toLowerCase()}`}
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    readOnly={!pwdUnlocked}
                    onFocus={() => setPwdUnlocked(true)}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                <Lock className="h-4 w-4" />
                {loading
                  ? "Signing in..."
                  : isAgent
                    ? "Sign In to Agent Portal"
                    : isCollege
                      ? "Sign In to College ERP"
                      : "Sign In to Student Portal"}
              </Button>
            </form>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <Link href="/forgot-password" className="font-medium text-blue-700 hover:underline">
                Forgot Password?
              </Link>
              <span className="text-slate-400">
                {isAgent
                  ? "Privacy-Safe Direct Login"
                  : isCollege
                    ? "College Subscription & ERP Access"
                    : "Student Account Access"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
