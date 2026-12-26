"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";

const DEMO_ACCOUNTS = [
  { label: "Super Admin (All Colleges)", email: "superadmin@amkaedulink.in", scope: "Global" },
  { label: "College Admin (AITM)", email: "admin.aitm@amkaedulink.in", scope: "AITM" },
  { label: "College Admin (GVCSC)", email: "admin.gvcsc@amkaedulink.in", scope: "GVCSC" },
  { label: "Admission Staff", email: "admission.aitm@amkaedulink.in", scope: "AITM" },
  { label: "Accountant", email: "accounts.aitm@amkaedulink.in", scope: "AITM" },
  { label: "Agent A — Ravi (AITM)", email: "agent.ravi@amkaedulink.in", scope: "AITM" },
  { label: "Agent B — Meera (AITM)", email: "agent.meera@amkaedulink.in", scope: "AITM" },
  { label: "Teacher / Staff", email: "teacher.priya@amkaedulink.in", scope: "AITM" },
  { label: "Librarian", email: "librarian.aitm@amkaedulink.in", scope: "AITM" },
  { label: "Hostel & Transport", email: "hostel.aitm@amkaedulink.in", scope: "AITM" },
  { label: "Student (AITM)", email: "student.arjun@amkaedulink.in", scope: "AITM" },
  { label: "Student (GVCSC)", email: "student.neha@amkaedulink.in", scope: "GVCSC" },
];

const SHOW_DEMO_LOGINS =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_SHOW_DEMO_LOGINS === "true";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/dashboard";
  }
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        setLoading(false);
        return;
      }
      toast.success(`Welcome back, ${data.user.fullName}`);
      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[44%] flex-col justify-between bg-blue-900 p-12 text-white relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blue-700/40 blur-3xl" />
        <div className="absolute -left-16 bottom-10 h-64 w-64 rounded-full bg-indigo-500/30 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-blue-900 font-bold text-xl shadow-sm">
            A
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Amka EduLink</h1>
            <p className="text-xs text-blue-200">Multi-College Admission & ERP Platform</p>
          </div>
        </div>

        <div className="relative z-10 space-y-6">
          <h2 className="text-3xl font-bold leading-tight">
            One consultancy workspace. Complete isolation for every college.
          </h2>
          <p className="text-sm text-blue-100 leading-relaxed max-w-md">
            Manage affiliated universities, courses, fee structures, admissions, accounts,
            attendance, exams, library, payroll, hostel, transport, and WhatsApp alerts
            with strict server-enforced role permissions.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 max-w-md">
            <div className="rounded-xl bg-white/10 p-4 border border-white/15">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
              <p className="mt-2 text-sm font-semibold">Tenant Isolation</p>
              <p className="text-xs text-blue-200">
                College A can never access College B records.
              </p>
            </div>
            <div className="rounded-xl bg-white/10 p-4 border border-white/15">
              <Building2 className="h-5 w-5 text-sky-300" />
              <p className="mt-2 text-sm font-semibold">9 Role Portals</p>
              <p className="text-xs text-blue-200">
                Tailored dashboards from Super Admin to Student.
              </p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-blue-300">
          © 2026 Amka EduLink. Secure PostgreSQL & Prisma architecture.
        </p>
      </div>

      {/* Right Login Panel */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-white font-bold text-lg">
              A
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Amka EduLink</h1>
              <p className="text-xs text-slate-500">Multi-College ERP Platform</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">Sign in to your account</h2>
              <p className="mt-1 text-xs text-slate-500">
                Enter your registered college or consultancy credentials.
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="name@college.edu.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-blue-700 hover:underline mb-1.5"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                <Lock className="h-4 w-4" />
                {loading ? "Signing in..." : "Sign In"}
              </Button>
            </form>
          </div>

          {/* Demo Accounts Quick-Fill (hidden in production unless explicitly enabled) */}
          {SHOW_DEMO_LOGINS && (
            <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-xs font-semibold text-slate-700">
                  Demo Seed Logins (password: <code className="font-mono text-blue-700">Amka@1234</code>)
                </p>
                <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                  Test Mode
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword("Amka@1234");
                      setError(null);
                    }}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left hover:border-blue-300 hover:bg-blue-50/50 transition-colors cursor-pointer"
                  >
                    <span className="text-[11px] font-medium text-slate-800 truncate">
                      {acc.label}
                    </span>
                    <span className="ml-1 shrink-0 rounded bg-white border border-slate-200 px-1 text-[10px] text-slate-500">
                      {acc.scope}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
