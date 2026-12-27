"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";
import {
  parsePortalRole,
  PORTAL_ROLE_MAP,
  PORTAL_ROLES,
  type PortalRoleKey,
} from "@/lib/auth-portal";

const DEMO_ACCOUNTS = [
  { label: "Super Admin (All Colleges)", email: "superadmin@amkaedulink.in", scope: "Global", portal: "super_admin" as PortalRoleKey },
  { label: "College Admin (AITM)", email: "admin.aitm@amkaedulink.in", scope: "AITM", portal: "admin" as PortalRoleKey },
  { label: "College Admin (GVCSC)", email: "admin.gvcsc@amkaedulink.in", scope: "GVCSC", portal: "admin" as PortalRoleKey },
  { label: "Admission Handler", email: "admission.aitm@amkaedulink.in", scope: "AITM", portal: "admission_handler" as PortalRoleKey },
  { label: "Accountant", email: "accounts.aitm@amkaedulink.in", scope: "AITM", portal: "accountant" as PortalRoleKey },
];

const ROLE_ICONS = {
  super_admin: ShieldCheck,
  admin: Building2,
  accountant: Wallet,
  admission_handler: UserCheck,
} as const;

const SHOW_DEMO_LOGINS =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_SHOW_DEMO_LOGINS === "true";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/dashboard";
  }
  return raw;
}

function LoginForm({
  customLogoUrl,
  darkLogoUrl,
  brandName = "AMKA EduLink",
  primaryColor,
}: {
  customLogoUrl?: string | null;
  darkLogoUrl?: string | null;
  brandName?: string;
  primaryColor?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const initialPortalRole = parsePortalRole(searchParams.get("role"));

  const [selectedRole, setSelectedRole] = React.useState<PortalRoleKey | null>(
    initialPortalRole
  );
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // 2-Step Verification (2FA) login challenge state
  const [twoFaChallenge, setTwoFaChallenge] = React.useState<{
    method: "AUTHENTICATOR_APP" | "EMAIL_OTP";
    maskedEmail: string;
  } | null>(null);
  const [otpCode, setOtpCode] = React.useState("");
  const [useBackupCode, setUseBackupCode] = React.useState(false);
  const [trustDevice, setTrustDevice] = React.useState(false);
  const [resendingOtp, setResendingOtp] = React.useState(false);

  React.useEffect(() => {
    setSelectedRole(parsePortalRole(searchParams.get("role")));
  }, [searchParams]);

  const activePortal = selectedRole ? PORTAL_ROLE_MAP[selectedRole] : null;
  const ActiveIcon = selectedRole ? ROLE_ICONS[selectedRole] : Lock;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(selectedRole ? { portalRole: selectedRole } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        setLoading(false);
        return;
      }
      if (data.requiresTwoFactor) {
        setTwoFaChallenge({
          method: data.method === "EMAIL_OTP" ? "EMAIL_OTP" : "AUTHENTICATOR_APP",
          maskedEmail: data.maskedEmail || "",
        });
        setOtpCode("");
        setUseBackupCode(false);
        setTrustDevice(false);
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

  async function handleVerifyTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: otpCode.trim(),
          useBackupCode,
          trustDevice,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Verification failed");
        setLoading(false);
        if (res.status === 429 || res.status === 401) {
          if (String(data.error || "").toLowerCase().includes("sign in again")) {
            setTwoFaChallenge(null);
          }
        }
        return;
      }
      if (data.usedBackupCode) {
        toast.warning(
          `Signed in with backup recovery code (${data.remainingBackupCodes ?? 0} remaining).`
        );
      } else {
        toast.success(`Welcome back, ${data.user.fullName}`);
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Network error during verification. Please try again.");
      setLoading(false);
    }
  }

  async function handleResendEmailOtp() {
    setResendingOtp(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/resend-2fa-otp", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not resend OTP.");
        return;
      }
      toast.success(data.message || "Fresh 6-digit code sent to your email.");
    } catch {
      setError("Network error while resending code.");
    } finally {
      setResendingOtp(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div
        className="hidden lg:flex lg:w-[44%] flex-col justify-between bg-blue-900 p-12 text-white relative overflow-hidden"
        style={primaryColor ? { backgroundColor: primaryColor } : undefined}
      >
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -left-16 bottom-10 h-64 w-64 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center">
            <img
              src={darkLogoUrl || customLogoUrl || "/logo-white.svg"}
              alt={brandName}
              className="h-12 w-auto max-w-[230px] object-contain"
            />
          </Link>
        </div>

        <div className="relative z-10 space-y-6">
          <h2 className="text-3xl font-bold leading-tight">
            One consultancy workspace. Complete isolation for every college.
          </h2>
          <p className="text-sm text-blue-100 leading-relaxed max-w-md">
            Manage affiliated universities, courses, fee structures, website registrations,
            admissions, accounts, attendance, exams, library, payroll, hostel, transport,
            and WhatsApp alerts with strict server-enforced role permissions.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 max-w-md">
            <div className="rounded-xl bg-white/10 p-4 border border-white/15">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
              <p className="mt-2 text-sm font-semibold">Role Verification</p>
              <p className="text-xs text-blue-200">
                Every portal login enforces server-side RBAC authorization.
              </p>
            </div>
            <div className="rounded-xl bg-white/10 p-4 border border-white/15">
              <Building2 className="h-5 w-5 text-sky-300" />
              <p className="mt-2 text-sm font-semibold">Tenant Isolation</p>
              <p className="text-xs text-blue-200">
                College A can never access College B records.
              </p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-blue-200/80">
          © {new Date().getFullYear()} {brandName}. Secure PostgreSQL &amp; Prisma architecture.
        </p>
      </div>

      {/* Right Login Panel */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-5 flex items-center justify-between">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-800 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Main Website
            </Link>
            <Link href="/" className="lg:hidden">
              <img
                src={customLogoUrl || "/logo.svg"}
                alt={brandName}
                className="h-8 w-auto max-w-[150px] object-contain"
              />
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
            {twoFaChallenge ? (
              <div className="space-y-4">
                <div className="mb-2">
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    2-Step Verification Required
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {useBackupCode ? "Enter Backup Recovery Code" : "Enter 6-Digit Verification Code"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {useBackupCode
                      ? "Enter any unused single-use recovery code (e.g. AMKA-XXXX-YYYY)."
                      : twoFaChallenge.method === "EMAIL_OTP"
                        ? `Enter the 6-digit code emailed to ${twoFaChallenge.maskedEmail || "your registered email"}.`
                        : "Open Google Authenticator or Microsoft Authenticator and enter the current 6-digit code."}
                  </p>
                </div>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <form onSubmit={handleVerifyTwoFactor} className="space-y-4">
                  <div>
                    <Label htmlFor="tfa-code">
                      {useBackupCode ? "Backup Recovery Code" : "6-Digit Code"}
                    </Label>
                    <Input
                      id="tfa-code"
                      type="text"
                      inputMode={useBackupCode ? "text" : "numeric"}
                      autoComplete="one-time-code"
                      autoFocus
                      placeholder={useBackupCode ? "AMKA-XXXX-YYYY" : "123456"}
                      value={otpCode}
                      onChange={(e) => {
                        const val = useBackupCode
                          ? e.target.value.toUpperCase().slice(0, 20)
                          : e.target.value.replace(/\D/g, "").slice(0, 6);
                        setOtpCode(val);
                      }}
                      required
                      className={`font-mono text-center ${useBackupCode ? "text-base tracking-widest" : "text-xl tracking-[0.45em]"}`}
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trustDevice}
                      onChange={(e) => setTrustDevice(e.target.checked)}
                      className="h-4 w-4 rounded text-blue-700"
                    />
                    Trust this device for 30 days
                  </label>

                  <Button type="submit" className="w-full" disabled={loading}>
                    <ShieldCheck className="h-4 w-4" />
                    {loading ? "Verifying..." : "Verify & Sign In"}
                  </Button>
                </form>

                <div className="flex flex-col items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setUseBackupCode((prev) => !prev);
                      setOtpCode("");
                      setError(null);
                    }}
                    className="font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    {useBackupCode
                      ? "← Use 6-Digit Authenticator Code instead"
                      : "Use a Backup Recovery Code instead"}
                  </button>

                  {twoFaChallenge.method === "EMAIL_OTP" && !useBackupCode && (
                    <button
                      type="button"
                      disabled={resendingOtp}
                      onClick={handleResendEmailOtp}
                      className="font-medium text-slate-600 hover:text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      {resendingOtp ? "Sending new code..." : "Resend Email OTP"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setTwoFaChallenge(null);
                      setOtpCode("");
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <ArrowLeft className="h-3 w-3" /> Back to Password Sign In
                  </button>
                </div>
              </div>
            ) : (
            <>
            <div className="mb-5">
              {activePortal && (
                <div
                  className={`mb-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${activePortal.badgeClass}`}
                >
                  <ActiveIcon className="h-3.5 w-3.5" />
                  {activePortal.label} Portal
                </div>
              )}
              <h2 className="text-xl font-bold text-slate-900">
                {activePortal ? `${activePortal.label} Sign In` : "Sign in to your account"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {activePortal
                  ? activePortal.description
                  : "Select your portal role below and enter your registered credentials."}
              </p>
            </div>

            {/* Clean 4-Role Switcher */}
            <div className="mb-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Portal Role
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {PORTAL_ROLES.map((portal) => {
                  const isActive = selectedRole === portal.key;
                  const Icon = ROLE_ICONS[portal.key];
                  return (
                    <button
                      key={portal.key}
                      type="button"
                      onClick={() => {
                        setSelectedRole(portal.key);
                        setError(null);
                      }}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                        isActive
                          ? "border-blue-700 bg-blue-50 text-blue-900"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-white"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{portal.label}</span>
                    </button>
                  );
                })}
              </div>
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
                {loading
                  ? "Signing in..."
                  : activePortal
                    ? `Sign In as ${activePortal.label}`
                    : "Sign In"}
              </Button>
            </form>
            </>
            )}
          </div>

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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setSelectedRole(acc.portal);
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

export function LoginClient({
  customLogoUrl,
  darkLogoUrl,
  brandName,
  primaryColor,
}: {
  customLogoUrl?: string | null;
  darkLogoUrl?: string | null;
  brandName?: string;
  primaryColor?: string;
}) {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm
        customLogoUrl={customLogoUrl}
        darkLogoUrl={darkLogoUrl}
        brandName={brandName}
        primaryColor={primaryColor}
      />
    </React.Suspense>
  );
}
