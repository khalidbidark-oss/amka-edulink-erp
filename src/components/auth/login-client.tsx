"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";
import type { UserRole } from "@prisma/client";

interface LoginDropdownOption {
  value: string;
  selectedUserId: string | null;
  role: UserRole;
  label: string;
  groupLabel: string;
  count?: number;
}

function sanitizeNextPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return null;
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
  const requestedNext = sanitizeNextPath(searchParams.get("next"));

  const [optionsMode, setOptionsMode] = React.useState<"WORKERS" | "ROLES">("WORKERS");
  const [options, setOptions] = React.useState<LoginDropdownOption[]>([]);
  const [loadingOptions, setLoadingOptions] = React.useState(true);
  const [selectedValue, setSelectedValue] = React.useState("");

  // Start strictly blank with readOnly-until-focus to prevent browser autofill
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [emailUnlocked, setEmailUnlocked] = React.useState(false);
  const [pwdUnlocked, setPwdUnlocked] = React.useState(false);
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
    let mounted = true;
    setLoadingOptions(true);
    fetch("/api/auth/login-options", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!mounted || !j) return;
        const list = (j.options ?? []) as LoginDropdownOption[];
        setOptionsMode(j.mode === "ROLES" ? "ROLES" : "WORKERS");
        setOptions(list);
        // Pre-select matching query ?role= if passed from public website Login dropdown
        const qRole = (searchParams.get("role") || "").trim().toLowerCase();
        if (qRole === "agent" || qRole === "agent_partner") {
          window.location.replace("/agent-login");
          return;
        }
        if (qRole === "student") {
          window.location.replace("/student-login");
          return;
        }
        if (qRole) {
          const targetRole =
            qRole === "super_admin"
              ? "SUPER_ADMIN"
              : qRole === "admin" || qRole === "college_admin"
                ? "COLLEGE_ADMIN"
                : qRole === "accountant"
                  ? "ACCOUNTANT"
                  : qRole === "admission_handler" || qRole === "admission_staff"
                    ? "ADMISSION_STAFF"
                    : qRole === "teacher_staff" || qRole === "faculty"
                      ? "TEACHER_STAFF"
                      : "";
          if (targetRole) {
            const match = list.find((o) => o.role === targetRole);
            if (match) {
              setSelectedValue(match.value);
              return;
            }
          }
        }
        setSelectedValue("");
      })
      .catch(() => undefined)
      .finally(() => {
        if (mounted) setLoadingOptions(false);
      });
    return () => {
      mounted = false;
    };
  }, [searchParams]);

  const selectedOption = React.useMemo(
    () => options.find((o) => o.value === selectedValue) ?? null,
    [options, selectedValue]
  );

  // Group dropdown options nicely by Role Label
  const groupedOptions = React.useMemo(() => {
    const groups = new Map<string, LoginDropdownOption[]>();
    for (const opt of options) {
      const g = opt.groupLabel || "Accounts";
      const arr = groups.get(g) ?? [];
      arr.push(opt);
      groups.set(g, arr);
    }
    return Array.from(groups.entries());
  }, [options]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (options.length > 0 && !selectedOption) {
      setError("Please select your Account / Portal from the dropdown first.");
      return;
    }

    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        email: email.trim(),
        password,
        portalScope: "EDULINK",
      };
      if (selectedOption) {
        if (selectedOption.selectedUserId) {
          payload.selectedUserId = selectedOption.selectedUserId;
        } else {
          payload.selectedRole = selectedOption.role;
        }
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (
          res.status === 403 &&
          selectedOption &&
          String(data.error || "").toLowerCase().includes("does not match")
        ) {
          setError(
            `These credentials do not match the selected account (${selectedOption.label}). Please enter the registered email & password for this account.`
          );
        } else {
          setError(data.error || "Sign in failed");
        }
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
      const destination = data.redirectTo || requestedNext || "/dashboard";
      const finalTarget =
        data.user.role === "SUPER_ADMIN" && requestedNext ? requestedNext : destination;
      if (typeof window !== "undefined") {
        window.location.assign(finalTarget);
      } else {
        router.push(finalTarget);
      }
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
        if (
          (res.status === 429 || res.status === 401) &&
          String(data.error || "").toLowerCase().includes("sign in again")
        ) {
          setTwoFaChallenge(null);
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
      const destination = data.redirectTo || requestedNext || "/dashboard";
      const finalTarget =
        data.user.role === "SUPER_ADMIN" && requestedNext ? requestedNext : destination;
      if (typeof window !== "undefined") {
        window.location.assign(finalTarget);
      } else {
        router.push(finalTarget);
      }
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
            One consultancy workspace. Assigned module access for every worker.
          </h2>
          <p className="text-sm text-blue-100 leading-relaxed max-w-md">
            Each staff account receives only the exact ERP modules ticked by Super Admin,
            with strict server-enforced RBAC, college isolation, audit logs, and optional
            2-Step Verification.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 max-w-md">
            <div className="rounded-xl bg-white/10 p-4 border border-white/15">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
              <p className="mt-2 text-sm font-semibold">Dynamic Access</p>
              <p className="text-xs text-blue-200">
                Only active assigned accounts appear in the login selector.
              </p>
            </div>
            <div className="rounded-xl bg-white/10 p-4 border border-white/15">
              <Building2 className="h-5 w-5 text-sky-300" />
              <p className="mt-2 text-sm font-semibold">Tenant Isolation</p>
              <p className="text-xs text-blue-200">
                Every user sees only their assigned colleges and tasks.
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
                  <h2 className="text-xl font-bold text-slate-900">AMKA EduLink ERP Login</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Management, Administration, Accounts &amp; Campus Staff Portal
                  </p>
                </div>

                {error && (
                  <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
                  {/* Decoy hidden inputs to block aggressive Chromium credential autofill */}
                  <input
                    type="text"
                    name="fake_login_user_block"
                    autoComplete="username"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="sr-only"
                  />
                  <input
                    type="password"
                    name="fake_login_pass_block"
                    autoComplete="current-password"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="sr-only"
                  />

                  {/* Single Dynamic Dropdown (Replaces 4 static role tiles) */}
                  <div>
                    <Label htmlFor="login_account_select">Select Account / Portal *</Label>
                    {loadingOptions ? (
                      <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading active accounts...
                      </div>
                    ) : (
                      <select
                        id="login_account_select"
                        name="login_account_select"
                        required={options.length > 0}
                        value={selectedValue}
                        onChange={(e) => {
                          setSelectedValue(e.target.value);
                          setEmail("");
                          setPassword("");
                          setError(null);
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="">
                          {optionsMode === "ROLES"
                            ? "— Select your portal role —"
                            : "— Select your name & role —"}
                        </option>
                        {optionsMode === "ROLES"
                          ? options.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))
                          : groupedOptions.map(([group, groupItems]) => (
                              <optgroup key={group} label={group}>
                                {groupItems.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                      </select>
                    )}
                    <p className="mt-1 text-[10px] text-slate-400">
                      Only active accounts enabled by Super Admin appear here.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login_email_field">Registered Email Address *</Label>
                      {(email || password) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEmail("");
                            setPassword("");
                            setError(null);
                          }}
                          className="text-[11px] font-medium text-slate-500 hover:text-blue-700 hover:underline mb-1.5 cursor-pointer"
                        >
                          Clear Fields
                        </button>
                      )}
                    </div>
                    <Input
                      id="login_email_field"
                      name="login_email_field"
                      type="email"
                      placeholder="Enter your email address"
                      autoComplete="off"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      readOnly={!emailUnlocked}
                      onFocus={() => setEmailUnlocked(true)}
                      onMouseDown={() => setEmailUnlocked(true)}
                      onTouchStart={() => setEmailUnlocked(true)}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className={!emailUnlocked ? "bg-white cursor-text" : ""}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login_pwd_field">Password *</Label>
                      <Link
                        href="/forgot-password"
                        className="text-xs font-medium text-blue-700 hover:underline mb-1.5"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <div className="relative">
                      <Input
                        id="login_pwd_field"
                        name="login_pwd_field"
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter your password"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        readOnly={!pwdUnlocked}
                        onFocus={() => setPwdUnlocked(true)}
                        onMouseDown={() => setPwdUnlocked(true)}
                        onTouchStart={() => setPwdUnlocked(true)}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className={`pr-10 ${!pwdUnlocked ? "bg-white cursor-text" : ""}`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPwdUnlocked(true);
                          setShowPassword((prev) => !prev);
                        }}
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
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Other Portals:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href="/college-login" className="font-medium text-blue-700 hover:underline">
                      College Login
                    </Link>
                    <span>·</span>
                    <Link href="/agent-login" className="font-medium text-blue-700 hover:underline">
                      Agent Login
                    </Link>
                    <span>·</span>
                    <Link href="/student-login" className="font-medium text-blue-700 hover:underline">
                      Student Login
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>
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
