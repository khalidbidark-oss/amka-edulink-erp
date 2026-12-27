"use client";

import * as React from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Laptop,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";

interface TrustedDeviceItem {
  id: string;
  deviceLabel: string;
  ipAddress: string | null;
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrentDevice: boolean;
}

interface TwoFaStatusResponse {
  eligible: boolean;
  enabled: boolean;
  method: "AUTHENTICATOR_APP" | "EMAIL_OTP";
  enabledAt: string | null;
  smtpConfigured: boolean;
  backupCodesRemaining: number;
  backupCodesTotal: number;
  trustedDevices: TrustedDeviceItem[];
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return (
      new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }).format(new Date(iso)) + " IST"
    );
  } catch {
    return iso;
  }
}

function downloadBackupCodesTxt(codes: string[], email?: string) {
  const header = [
    "AMKA EduLink — 2-Step Verification Backup Recovery Codes",
    email ? `Account: ${email}` : "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "IMPORTANT: Each code can be used ONLY ONCE if you lose access to your Authenticator App.",
    "Store these codes in a safe, offline place.",
    "",
    ...codes.map((c, i) => `${i + 1}. ${c}`),
    "",
  ]
    .filter((l) => l !== undefined)
    .join("\n");

  const blob = new Blob([header], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "AMKA-EduLink-2FA-Backup-Codes.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function TwoFactorSecurityCard({ userEmail }: { userEmail?: string }) {
  const [status, setStatus] = React.useState<TwoFaStatusResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  // Setup wizard state: 0 = idle, 1 = QR/send, 2 = verify, 3 = save backup codes
  const [wizardStep, setWizardStep] = React.useState<0 | 1 | 2 | 3>(0);
  const [setupMethod, setSetupMethod] = React.useState<"AUTHENTICATOR_APP" | "EMAIL_OTP">(
    "AUTHENTICATOR_APP"
  );
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [manualKey, setManualKey] = React.useState("");
  const [setupChallengeId, setSetupChallengeId] = React.useState<string | null>(null);
  const [verifyCode, setVerifyCode] = React.useState("");
  const [busySetup, setBusySetup] = React.useState(false);
  const [freshBackupCodes, setFreshBackupCodes] = React.useState<string[]>([]);
  const [savedChecked, setSavedChecked] = React.useState(false);

  // Modals when 2FA is active
  const [regenOpen, setRegenOpen] = React.useState(false);
  const [regenPassword, setRegenPassword] = React.useState("");
  const [regenBusy, setRegenBusy] = React.useState(false);

  const [disableOpen, setDisableOpen] = React.useState(false);
  const [disablePassword, setDisablePassword] = React.useState("");
  const [disableCode, setDisableCode] = React.useState("");
  const [disableBusy, setDisableBusy] = React.useState(false);

  const [revokingId, setRevokingId] = React.useState<string | null>(null);
  const [revokingAll, setRevokingAll] = React.useState(false);

  const loadStatus = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa/status", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as TwoFaStatusResponse;
      setStatus(json);
    } catch {
      toast.error("Could not load 2-Step Verification status.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function startAuthenticatorSetup() {
    setBusySetup(true);
    setSetupMethod("AUTHENTICATOR_APP");
    setVerifyCode("");
    setSavedChecked(false);
    try {
      const res = await fetch("/api/auth/2fa/setup", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not start Authenticator setup.");
        return;
      }
      setQrDataUrl(json.qrDataUrl);
      setManualKey(json.manualKey);
      setWizardStep(1);
    } catch {
      toast.error("Network error starting 2FA setup.");
    } finally {
      setBusySetup(false);
    }
  }

  async function startEmailOtpSetup() {
    setBusySetup(true);
    setSetupMethod("EMAIL_OTP");
    setVerifyCode("");
    setSavedChecked(false);
    try {
      const res = await fetch("/api/auth/2fa/email-setup-send", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not send Email OTP.");
        return;
      }
      setSetupChallengeId(json.challengeId);
      setWizardStep(2);
      toast.success(json.message || "Verification code sent to your email!");
    } catch {
      toast.error("Network error sending email code.");
    } finally {
      setBusySetup(false);
    }
  }

  async function handleVerifyAndEnable(e: React.FormEvent) {
    e.preventDefault();
    const digits = verifyCode.replace(/\D/g, "");
    if (digits.length !== 6) {
      toast.error("Please enter the 6-digit verification code.");
      return;
    }
    setBusySetup(true);
    try {
      const res = await fetch("/api/auth/2fa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: setupMethod,
          code: digits,
          challengeId: setupChallengeId || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Verification failed.");
        return;
      }
      setFreshBackupCodes(json.backupCodes ?? []);
      setWizardStep(3);
      toast.success("2-Step Verification enabled! Please save your backup codes.");
      await loadStatus();
    } catch {
      toast.error("Network error verifying code.");
    } finally {
      setBusySetup(false);
    }
  }

  async function handleRegenerateCodes(e: React.FormEvent) {
    e.preventDefault();
    setRegenBusy(true);
    try {
      const res = await fetch("/api/auth/2fa/backup-codes/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: regenPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not regenerate codes.");
        return;
      }
      setFreshBackupCodes(json.backupCodes ?? []);
      setSavedChecked(false);
      setRegenOpen(false);
      setRegenPassword("");
      setWizardStep(3);
      toast.success("8 fresh backup recovery codes generated!");
      await loadStatus();
    } catch {
      toast.error("Network error regenerating backup codes.");
    } finally {
      setRegenBusy(false);
    }
  }

  async function handleDisable2Fa(e: React.FormEvent) {
    e.preventDefault();
    setDisableBusy(true);
    try {
      const res = await fetch("/api/auth/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: disablePassword,
          code: disableCode.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not disable 2-Step Verification.");
        return;
      }
      setDisableOpen(false);
      setDisablePassword("");
      setDisableCode("");
      setWizardStep(0);
      setFreshBackupCodes([]);
      toast.success(json.message || "2-Step Verification disabled.");
      await loadStatus();
    } catch {
      toast.error("Network error disabling 2FA.");
    } finally {
      setDisableBusy(false);
    }
  }

  async function handleRevokeDevice(id: string) {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/auth/2fa/trusted-devices?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not revoke device.");
        return;
      }
      toast.success(json.message || "Device revoked.");
      await loadStatus();
    } catch {
      toast.error("Network error revoking device.");
    } finally {
      setRevokingId(null);
    }
  }

  async function handleRevokeAll() {
    if (!confirm("Revoke ALL trusted devices? Every browser will require a 6-digit code on next sign-in.")) {
      return;
    }
    setRevokingAll(true);
    try {
      const res = await fetch("/api/auth/2fa/trusted-devices", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not revoke trusted devices.");
        return;
      }
      toast.success(json.message || "All trusted devices revoked.");
      await loadStatus();
    } catch {
      toast.error("Network error revoking devices.");
    } finally {
      setRevokingAll(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied!`);
    } catch {
      toast.error("Could not copy — please select and copy manually.");
    }
  }

  if (loading) {
    return (
      <Card className="p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading security settings...
      </Card>
    );
  }

  if (!status?.eligible) {
    return (
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">2-Step Verification</h2>
            <p className="text-xs text-slate-500 mt-1">
              Optional 2-Step Verification setup is currently enabled for Super Admin and College Admin accounts.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                status.enabled
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {status.enabled ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <ShieldOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Security &amp; 2-Step Verification (2FA)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Optional extra protection using Google/Microsoft Authenticator, 8 single-use backup codes, or optional Email OTP.
              </p>
            </div>
          </div>
          <Badge variant={status.enabled ? "success" : "muted"}>
            {status.enabled
              ? "2-Step Verification: ACTIVE ✓"
              : "2-Step Verification: OFF"}
          </Badge>
        </div>

        {/* STEP 3: Save Backup Recovery Codes (shown right after enable OR regenerate) */}
        {wizardStep === 3 && freshBackupCodes.length > 0 && (
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <KeyRound className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Step 3 of 3 — Save Your 8 Backup Recovery Codes
                </h3>
                <p className="text-xs text-amber-900/90 mt-0.5">
                  Each code works <strong>only once</strong> if you lose your phone. These plaintext codes will <strong>NOT</strong> be shown again after you close this screen.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {freshBackupCodes.map((code) => (
                <div
                  key={code}
                  className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-center font-mono text-xs font-bold tracking-wider text-slate-900"
                >
                  {code}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => copyText(freshBackupCodes.join("\n"), "All 8 backup codes")}
              >
                <Copy className="h-3.5 w-3.5" /> Copy All Codes
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => downloadBackupCodesTxt(freshBackupCodes, userEmail)}
              >
                <Download className="h-3.5 w-3.5" /> Download Codes (.txt)
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-amber-200">
              <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savedChecked}
                  onChange={(e) => setSavedChecked(e.target.checked)}
                  className="h-4 w-4 rounded text-emerald-700"
                />
                I have saved my backup codes in a safe place
              </label>
              <Button
                type="button"
                size="sm"
                disabled={!savedChecked}
                onClick={() => {
                  setWizardStep(0);
                  setFreshBackupCodes([]);
                  setSavedChecked(false);
                }}
              >
                Done
              </Button>
            </div>
          </div>
        )}

        {/* WHEN 2FA IS OFF */}
        {!status.enabled && wizardStep === 0 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600 leading-relaxed">
              2-Step Verification is <strong>OFF by default</strong> so your existing sign-in continues without friction. Turning it ON adds a quick 6-digit code check whenever you sign in from a new browser or device.
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                onClick={startAuthenticatorSetup}
                disabled={busySetup}
              >
                {busySetup && setupMethod === "AUTHENTICATOR_APP" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating QR...
                  </>
                ) : (
                  <>
                    <Smartphone className="h-4 w-4" /> Set Up Authenticator App (Recommended)
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={startEmailOtpSetup}
                disabled={busySetup || !status.smtpConfigured}
                title={
                  status.smtpConfigured
                    ? "Receive a 6-digit code by email on sign-in"
                    : "Requires SMTP_HOST, SMTP_USER, and SMTP_PASS environment variables"
                }
              >
                <Mail className="h-4 w-4" />
                {status.smtpConfigured
                  ? "Use Email OTP"
                  : "Use Email OTP (Requires SMTP Config)"}
              </Button>
            </div>
          </div>
        )}

        {/* STEP 1: SCAN QR CODE */}
        {!status.enabled && wizardStep === 1 && qrDataUrl && (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Step 1 of 3 — Scan QR Code
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Open <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, or any TOTP app and scan this QR code.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrDataUrl} alt="Authenticator App QR Code" className="h-44 w-44" />
              </div>

              <div className="space-y-3 flex-1 min-w-0">
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    Can&apos;t scan the QR code? Enter this key manually:
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <code className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold tracking-wider text-slate-900 select-all">
                      {manualKey}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => copyText(manualKey.replace(/\s+/g, ""), "Manual setup key")}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Account label: <strong>AMKA EduLink {userEmail ? `(${userEmail})` : ""}</strong> · Type: Time-based (30s)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-blue-100">
              <Button type="button" onClick={() => setWizardStep(2)}>
                Next: Verify 6-Digit Code →
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setWizardStep(0);
                  setQrDataUrl(null);
                  setManualKey("");
                }}
              >
                Cancel Setup
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: VERIFY 6-DIGIT CODE */}
        {!status.enabled && wizardStep === 2 && (
          <form
            onSubmit={handleVerifyAndEnable}
            className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-4"
          >
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Step 2 of 3 — Verify Live 6-Digit Code
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {setupMethod === "EMAIL_OTP"
                  ? "Enter the 6-digit verification code sent to your email address."
                  : "Enter the current 6-digit code shown inside your Authenticator app. 2FA will ONLY turn ON after verification succeeds."}
              </p>
            </div>

            <div className="max-w-xs">
              <Label htmlFor="tfa-setup-code">6-Digit Verification Code *</Label>
              <Input
                id="tfa-setup-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                autoFocus
                placeholder="123456"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
                className="font-mono text-center text-lg tracking-[0.4em]"
                required
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="submit" disabled={busySetup || verifyCode.length !== 6}>
                {busySetup ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Verifying...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" /> Verify &amp; Enable 2FA
                  </>
                )}
              </Button>
              {setupMethod === "AUTHENTICATOR_APP" && (
                <Button type="button" variant="outline" onClick={() => setWizardStep(1)}>
                  ← Back to QR
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={() => setWizardStep(0)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {/* WHEN 2FA IS ACTIVE */}
        {status.enabled && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Active Method
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {status.method === "EMAIL_OTP" ? "Email OTP" : "Authenticator App (TOTP)"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Enabled On
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {fmtDateTime(status.enabledAt)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Backup Codes
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {status.backupCodesRemaining} / {status.backupCodesTotal || 8} remaining
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRegenPassword("");
                  setRegenOpen(true);
                }}
              >
                <RefreshCw className="h-4 w-4" /> Regenerate Backup Codes
              </Button>
              <Button
                type="button"
                variant="outline"
                className="border-red-200 text-red-700 hover:bg-red-50"
                onClick={() => {
                  setDisablePassword("");
                  setDisableCode("");
                  setDisableOpen(true);
                }}
              >
                <ShieldOff className="h-4 w-4" /> Disable 2FA
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Trusted Devices Table */}
      {status.enabled && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Laptop className="h-4 w-4 text-blue-700" /> Trusted Devices (30-Day Remember)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Browsers remembered when you check &ldquo;Trust this device for 30 days&rdquo; during login.
              </p>
            </div>
            {status.trustedDevices.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-red-700 border-red-200 hover:bg-red-50"
                onClick={handleRevokeAll}
                disabled={revokingAll}
              >
                {revokingAll ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Revoking...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" /> Revoke All Trusted Devices
                  </>
                )}
              </Button>
            )}
          </div>

          {status.trustedDevices.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No trusted devices saved yet. Every browser will ask for a 6-digit verification code on login.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                    <th className="py-2 pr-3">Device / Browser</th>
                    <th className="py-2 px-3">IP Address</th>
                    <th className="py-2 px-3">Last Used</th>
                    <th className="py-2 px-3">Expires On</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {status.trustedDevices.map((dev) => (
                    <tr key={dev.id}>
                      <td className="py-3 pr-3 font-semibold text-slate-900">
                        {dev.deviceLabel}
                        {dev.isCurrentDevice && (
                          <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            This device
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600">
                        {dev.ipAddress || "—"}
                      </td>
                      <td className="py-3 px-3 text-slate-600">{fmtDateTime(dev.lastUsedAt)}</td>
                      <td className="py-3 px-3 text-slate-600">{fmtDateTime(dev.expiresAt)}</td>
                      <td className="py-3 pl-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() => handleRevokeDevice(dev.id)}
                          disabled={revokingId === dev.id}
                        >
                          {revokingId === dev.id ? "Revoking..." : "Revoke"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Regenerate Backup Codes Modal */}
      <Modal
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        title="Regenerate Backup Recovery Codes"
        description="Enter your current password to invalidate old codes and generate 8 new single-use codes."
        size="md"
      >
        <form onSubmit={handleRegenerateCodes} className="space-y-4">
          <div>
            <Label htmlFor="regen-pwd">Current Password *</Label>
            <Input
              id="regen-pwd"
              type="password"
              value={regenPassword}
              onChange={(e) => setRegenPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRegenOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={regenBusy}>
              {regenBusy ? "Generating..." : "Generate 8 New Codes"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Disable 2FA Modal */}
      <Modal
        open={disableOpen}
        onClose={() => setDisableOpen(false)}
        title="Disable 2-Step Verification"
        description="Confirm with your current password AND a live 6-digit Authenticator code or unused backup code."
        size="md"
      >
        <form onSubmit={handleDisable2Fa} className="space-y-4">
          <div>
            <Label htmlFor="dis-pwd">Current Password *</Label>
            <Input
              id="dis-pwd"
              type="password"
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div>
            <Label htmlFor="dis-code">6-Digit Code or Backup Recovery Code *</Label>
            <Input
              id="dis-code"
              type="text"
              placeholder="123456 or AMKA-XXXX-YYYY"
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              required
              className="font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDisableOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={disableBusy}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {disableBusy ? "Disabling..." : "Disable 2FA"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
