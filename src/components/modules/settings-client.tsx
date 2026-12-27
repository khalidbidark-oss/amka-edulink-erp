"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  Megaphone,
  MessageCircle,
  Palette,
  Phone,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import {
  type AssetSlot,
  CURATED_THEME_PALETTES,
  DEFAULT_SITE_SETTINGS,
  type SiteSettingsData,
} from "@/lib/site-settings-shared";
import { TwoFactorSecurityCard } from "@/components/modules/two-factor-security-card";

interface CloudinaryStatus {
  enabled: boolean;
  configured: boolean;
  cloudName: string;
  apiKey: string;
  hasSecret: boolean;
  folder: string;
  defaultMode: "STANDARD_AI" | "DEEP_AI_RESTORE";
  source: "db" | "env" | "none";
}

type SettingsTabId =
  | "brand"
  | "hero"
  | "contact"
  | "visibility"
  | "seo"
  | "cloudinary"
  | "security";

const TABS: Array<{ id: SettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "brand", label: "Brand Identity & Theme", icon: Palette },
  { id: "hero", label: "Hero & About Content", icon: LayoutTemplate },
  { id: "contact", label: "Contact, WhatsApp & Social", icon: Phone },
  { id: "visibility", label: "Portal Visibility & Receipt", icon: Eye },
  { id: "seo", label: "SEO & Share Preview", icon: Search },
  { id: "cloudinary", label: "AI Photo Enhancer (Cloudinary)", icon: Sparkles },
  { id: "security", label: "Security & 2FA", icon: ShieldCheck },
];

function formatUpdatedAt(iso: string | null): string {
  if (!iso) return "Using defaults (not saved yet)";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    }).format(new Date(iso)) + " IST";
  } catch {
    return iso;
  }
}

function AssetUploadZone({
  slot,
  title,
  hint,
  accept,
  maxMb,
  currentUrl,
  fallbackUrl,
  previewBg = "light",
  resetLabel = "Remove",
  onUploaded,
  onReset,
}: {
  slot: AssetSlot;
  title: string;
  hint: string;
  accept: string;
  maxMb: number;
  currentUrl: string | null;
  fallbackUrl?: string | null;
  previewBg?: "light" | "dark" | "cover";
  resetLabel?: string;
  onUploaded: (url: string) => void;
  onReset: () => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);

  async function processFile(file: File) {
    if (file.size > maxMb * 1024 * 1024) {
      toast.error(`${title} must be ${maxMb} MB or smaller.`);
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("slot", slot);
      fd.append("file", file);
      const res = await fetch("/api/settings/asset", {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || `Failed to upload ${title}.`);
        return;
      }
      onUploaded(json.url);
      toast.success(json.message || `${title} uploaded!`);
    } catch {
      toast.error(`Network error while uploading ${title}.`);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void processFile(file);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void processFile(file);
  }

  async function handleRemove() {
    if (!confirm(`Reset ${title} back to default?`)) return;
    setRemoving(true);
    try {
      const res = await fetch(`/api/settings/asset?slot=${slot}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || `Could not reset ${title}.`);
        return;
      }
      onReset();
      toast.success(json.message || `${title} reset.`);
    } catch {
      toast.error("Network error while resetting asset.");
    } finally {
      setRemoving(false);
    }
  }

  const displayUrl = currentUrl || fallbackUrl || null;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
        dragging ? "border-blue-600 bg-blue-50/70" : "border-slate-200 bg-slate-50/50"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500 mt-0.5">{hint}</p>
        </div>
        <Badge variant={currentUrl ? "success" : "muted"}>
          {currentUrl ? "Custom Active" : fallbackUrl ? "Default SVG" : "Not Set"}
        </Badge>
      </div>

      {displayUrl ? (
        <div
          className={`mt-3 rounded-lg border flex items-center justify-center overflow-hidden ${
            previewBg === "dark"
              ? "border-slate-800 bg-blue-950 p-4 min-h-[88px]"
              : previewBg === "cover"
                ? "border-slate-200 bg-slate-100 h-32"
                : "border-slate-200 bg-white p-4 min-h-[88px]"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={displayUrl}
            alt={title}
            className={
              previewBg === "cover"
                ? "h-full w-full object-cover"
                : slot === "favicon"
                  ? "h-12 w-12 object-contain"
                  : "max-h-14 w-auto object-contain"
            }
          />
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-5 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ImageIcon className="h-4 w-4" />
          <span>Drag &amp; drop an image here or click upload below</span>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleFileChange}
        className="sr-only"
        aria-label={`Upload ${title}`}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || removing}
        >
          {uploading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading...
            </>
          ) : (
            <>
              <Upload className="h-3.5 w-3.5" /> Upload {slot === "logo_light" ? "Custom Logo" : "Image"}
            </>
          )}
        </Button>
        {currentUrl && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRemove}
            disabled={uploading || removing}
          >
            {removing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Resetting...
              </>
            ) : (
              <>
                <RotateCcw className="h-3.5 w-3.5" /> {resetLabel}
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3.5 hover:border-slate-300 transition-colors">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-semibold text-slate-900 cursor-pointer block">
          {label}
        </label>
        <p className="text-xs text-slate-500 mt-0.5">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? "bg-emerald-600" : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5.5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsClient({
  userEmail,
  initialSettings,
  initialCloudinary,
}: {
  userEmail?: string;
  initialSettings: SiteSettingsData;
  initialCloudinary?: CloudinaryStatus | null;
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<SettingsTabId>("brand");
  const [form, setForm] = React.useState<SiteSettingsData>(initialSettings);
  const [saving, setSaving] = React.useState(false);

  // Cloudinary AI tab state (preserved 100% intact)
  const [enabled, setEnabled] = React.useState(initialCloudinary?.enabled ?? false);
  const [cloudName, setCloudName] = React.useState(initialCloudinary?.cloudName ?? "");
  const [apiKey, setApiKey] = React.useState(initialCloudinary?.apiKey ?? "");
  const [apiSecret, setApiSecret] = React.useState("");
  const [hasSecret, setHasSecret] = React.useState(initialCloudinary?.hasSecret ?? false);
  const [folder, setFolder] = React.useState(initialCloudinary?.folder ?? "amka-edulink");
  const [defaultMode, setDefaultMode] = React.useState<"STANDARD_AI" | "DEEP_AI_RESTORE">(
    initialCloudinary?.defaultMode ?? "STANDARD_AI"
  );
  const [testing, setTesting] = React.useState(false);
  const [savingCld, setSavingCld] = React.useState(false);
  const [clearingCld, setClearingCld] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; text: string } | null>(null);

  // Dedicated ref for primary light logo drag-and-drop button area
  const primaryLogoInputRef = React.useRef<HTMLInputElement>(null);
  const [primaryLogoUploading, setPrimaryLogoUploading] = React.useState(false);
  const [primaryLogoResetting, setPrimaryLogoResetting] = React.useState(false);
  const [logoDragActive, setLogoDragActive] = React.useState(false);

  function update<K extends keyof SiteSettingsData>(key: K, value: SiteSettingsData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function saveSection(section: string, payload: Partial<SiteSettingsData>) {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/site", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, ...payload }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save settings.");
        return;
      }
      if (json.settings) setForm(json.settings);
      toast.success(json.message || "Settings saved and published live!");
      router.refresh();
    } catch {
      toast.error("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadPrimaryLogoFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo file must be 2 MB or smaller.");
      return;
    }
    setPrimaryLogoUploading(true);
    try {
      const fd = new FormData();
      fd.append("slot", "logo_light");
      fd.append("file", file);
      const res = await fetch("/api/settings/asset", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Logo upload failed.");
        return;
      }
      update("logoLightUrl", json.url);
      update("updatedAt", new Date().toISOString());
      toast.success(
        json.driver === "db"
          ? "Custom logo uploaded (DB fallback storage) and published live!"
          : "Custom logo uploaded and published live!"
      );
      router.refresh();
    } catch {
      toast.error("Network error while uploading custom logo.");
    } finally {
      setPrimaryLogoUploading(false);
      if (primaryLogoInputRef.current) primaryLogoInputRef.current.value = "";
    }
  }

  async function resetPrimaryLogo() {
    if (!confirm("Reset back to the official default AMKA EduLink vector SVG logo?")) return;
    setPrimaryLogoResetting(true);
    try {
      const res = await fetch("/api/settings/asset?slot=logo_light", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not reset logo.");
        return;
      }
      update("logoLightUrl", null);
      update("updatedAt", new Date().toISOString());
      toast.success("Restored official default AMKA EduLink SVG logo.");
      router.refresh();
    } catch {
      toast.error("Network error while resetting logo.");
    } finally {
      setPrimaryLogoResetting(false);
    }
  }

  // Cloudinary handlers (unchanged behavior)
  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/settings/cloudinary/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cloudName: cloudName.trim() || undefined,
          apiKey: apiKey.trim() || undefined,
          apiSecret: apiSecret.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTestResult({ ok: false, text: json.error || "Connection failed" });
        toast.error(json.error || "Cloudinary connection failed");
        return;
      }
      setTestResult({ ok: true, text: json.message || "Connected ✓" });
      toast.success(json.message || "Cloudinary connected!");
    } catch {
      setTestResult({ ok: false, text: "Network error while testing connection." });
    } finally {
      setTesting(false);
    }
  }

  async function handleSaveCloudinary(e: React.FormEvent) {
    e.preventDefault();
    setSavingCld(true);
    try {
      const res = await fetch("/api/settings/cloudinary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          cloudName: cloudName.trim(),
          apiKey: apiKey.trim(),
          apiSecret: apiSecret.trim(),
          folder: folder.trim() || "amka-edulink",
          defaultMode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save Cloudinary settings");
        return;
      }
      setHasSecret(Boolean(json.hasSecret));
      setApiSecret("");
      toast.success(json.message || "Cloudinary AI settings saved securely!");
    } catch {
      toast.error("Network error saving settings.");
    } finally {
      setSavingCld(false);
    }
  }

  async function handleClearCloudinary() {
    if (!confirm("Disconnect Cloudinary and clear stored encrypted keys? Built-in Auto-Clear fallback will remain active.")) return;
    setClearingCld(true);
    try {
      const res = await fetch("/api/settings/cloudinary", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not clear keys");
        return;
      }
      setEnabled(false);
      setCloudName("");
      setApiKey("");
      setApiSecret("");
      setHasSecret(false);
      setTestResult(null);
      toast.success(json.message || "Cloudinary disconnected.");
    } finally {
      setClearingCld(false);
    }
  }

  const updateCustomStat = (idx: number, field: "label" | "value", val: string) => {
    const next = [...form.customStats];
    while (next.length <= idx) next.push({ label: "", value: "" });
    next[idx] = { ...next[idx], [field]: val };
    update("customStats", next);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Top Executive Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Website &amp; Branding Settings
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live CMS for your public website, login portal, ERP sidebar, generated PDFs, SEO previews &amp; Cloudinary AI media.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-800">Last Updated:</span>{" "}
            {formatUpdatedAt(form.updatedAt)}
            {form.updatedBy ? ` · ${form.updatedBy}` : ""}
          </div>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
          >
            <Globe className="h-3.5 w-3.5" />
            Open Live Website
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* 6-Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-blue-900 text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BRAND IDENTITY & THEME */}
      {tab === "brand" && (
        <div className="space-y-5">
          {/* Primary Logo Upload Card */}
          <Card className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Brand Identity &amp; Official Logo</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Syncs instantly across Public Website Navbar &amp; Footer, Login Portal, ERP Sidebar, Receipts, Payslips, Daily Summary PDF &amp; ID Cards.
                </p>
              </div>
              <Badge variant={form.logoLightUrl ? "success" : "info"}>
                {form.logoLightUrl ? "Custom Logo Active" : "Official Default SVG"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="brand-name">Brand Name *</Label>
                <Input
                  id="brand-name"
                  value={form.brandName}
                  onChange={(e) => update("brandName", e.target.value)}
                  placeholder="AMKA EduLink"
                />
              </div>
              <div>
                <Label htmlFor="brand-tagline">Brand Tagline</Label>
                <Input
                  id="brand-tagline"
                  value={form.brandTagline}
                  onChange={(e) => update("brandTagline", e.target.value)}
                  placeholder="Trusted Multi-College Admission & ERP Platform"
                />
              </div>
            </div>

            {/* Dual Live Preview Boxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col items-center justify-center min-h-[130px]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
                  Light Background Preview
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.logoLightUrl || "/logo.svg"}
                  alt="Light Preview"
                  className="max-h-14 w-auto object-contain"
                />
              </div>
              <div className="rounded-xl border border-slate-800 bg-blue-950 p-5 flex flex-col items-center justify-center min-h-[130px]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-300 mb-3">
                  Dark Background Preview
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.logoDarkUrl || form.logoLightUrl || "/logo-white.svg"}
                  alt="Dark Preview"
                  className="max-h-14 w-auto object-contain"
                />
              </div>
            </div>

            {/* Explicit useRef Drag & Drop Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setLogoDragActive(true);
              }}
              onDragLeave={() => setLogoDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setLogoDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void uploadPrimaryLogoFile(f);
              }}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                logoDragActive
                  ? "border-blue-600 bg-blue-50/70"
                  : "border-slate-300 bg-slate-50/60"
              }`}
            >
              <input
                ref={primaryLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadPrimaryLogoFile(f);
                }}
                className="sr-only"
                aria-label="Upload custom brand logo"
              />
              <p className="text-xs text-slate-600 mb-3">
                Drag &amp; drop PNG, JPG, WEBP, or SVG logo (max 2 MB) here, or click the button below.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  onClick={() => primaryLogoInputRef.current?.click()}
                  disabled={primaryLogoUploading || primaryLogoResetting}
                >
                  {primaryLogoUploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" /> Upload Custom Logo
                    </>
                  )}
                </Button>
                {form.logoLightUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetPrimaryLogo}
                    disabled={primaryLogoUploading || primaryLogoResetting}
                  >
                    {primaryLogoResetting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Resetting...
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-4 w-4" /> Reset to Official Default SVG
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 p-3 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              <p>
                Recommended: horizontal transparent PNG logo (~440 × 100 px). Uploads use Vercel Blob when available and automatically fall back to validated DB storage so uploads never fail silently.
              </p>
            </div>

            {/* Secondary Branding Assets */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <AssetUploadZone
                slot="logo_dark"
                title="Dark-Mode / Footer Logo"
                hint="Optional white/light logo shown in the website footer and dark login panel (PNG/JPG/WEBP/SVG, max 2 MB)."
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                maxMb={2}
                currentUrl={form.logoDarkUrl}
                fallbackUrl="/logo-white.svg"
                previewBg="dark"
                resetLabel="Reset to Default"
                onUploaded={(url) => {
                  update("logoDarkUrl", url);
                  router.refresh();
                }}
                onReset={() => {
                  update("logoDarkUrl", null);
                  router.refresh();
                }}
              />
              <AssetUploadZone
                slot="favicon"
                title="Browser Favicon"
                hint="Square icon shown in browser tabs & bookmarks (PNG/SVG/ICO/WEBP, max 1 MB)."
                accept="image/png,image/svg+xml,image/x-icon,image/webp,.ico,.svg"
                maxMb={1}
                currentUrl={form.faviconUrl}
                previewBg="light"
                resetLabel="Remove Favicon"
                onUploaded={(url) => {
                  update("faviconUrl", url);
                  router.refresh();
                }}
                onReset={() => {
                  update("faviconUrl", null);
                  router.refresh();
                }}
              />
            </div>
          </Card>

          {/* Theme Color Customizer */}
          <Card className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Theme Color Customizer</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose a curated professional college palette or enter custom hex colors.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  update("primaryColor", DEFAULT_SITE_SETTINGS.primaryColor);
                  update("accentColor", DEFAULT_SITE_SETTINGS.accentColor);
                  toast.success("Colors reset to Royal Blue default (click Save to publish).");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Colors
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {CURATED_THEME_PALETTES.map((p) => {
                const selected =
                  form.primaryColor.toLowerCase() === p.primary.toLowerCase() &&
                  form.accentColor.toLowerCase() === p.accent.toLowerCase();
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      update("primaryColor", p.primary);
                      update("accentColor", p.accent);
                    }}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      selected
                        ? "border-blue-700 ring-2 ring-blue-600/20 bg-blue-50/40"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex -space-x-1">
                        <span
                          className="h-6 w-6 rounded-full border border-white shadow-xs"
                          style={{ backgroundColor: p.primary }}
                        />
                        <span
                          className="h-6 w-6 rounded-full border border-white shadow-xs"
                          style={{ backgroundColor: p.accent }}
                        />
                      </div>
                      {selected && <Check className="h-4 w-4 text-blue-700" />}
                    </div>
                    <p className="mt-2 text-xs font-bold text-slate-900">{p.name}</p>
                    <p className="text-[10px] text-slate-500 leading-snug mt-0.5">{p.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="primary-color">Primary Brand Color</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.primaryColor}
                    onChange={(e) => update("primaryColor", e.target.value)}
                    className="h-10 w-12 rounded-lg border border-slate-300 p-1 cursor-pointer bg-white"
                    aria-label="Primary color picker"
                  />
                  <Input
                    id="primary-color"
                    value={form.primaryColor}
                    onChange={(e) => update("primaryColor", e.target.value)}
                    placeholder="#1e3a8a"
                    className="font-mono"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="accent-color">Secondary / Accent Color</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.accentColor}
                    onChange={(e) => update("accentColor", e.target.value)}
                    className="h-10 w-12 rounded-lg border border-slate-300 p-1 cursor-pointer bg-white"
                    aria-label="Accent color picker"
                  />
                  <Input
                    id="accent-color"
                    value={form.accentColor}
                    onChange={(e) => update("accentColor", e.target.value)}
                    placeholder="#059669"
                    className="font-mono"
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Announcement Banner */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Megaphone className="h-4 w-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">Top Announcement Banner</h2>
            </div>

            <ToggleRow
              id="ann-toggle"
              label="Show Announcement Banner on Public Website"
              description="Displays a crisp ticker strip at the very top of your homepage above the navigation bar."
              checked={form.announcementEnabled}
              onChange={(v) => update("announcementEnabled", v)}
            />

            <div>
              <Label htmlFor="ann-text">Banner Text</Label>
              <Input
                id="ann-text"
                value={form.announcementText}
                onChange={(e) => update("announcementText", e.target.value)}
                placeholder="Admissions Open for 2026-27 Academic Session — Apply Online Now"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="ann-cta-label">CTA Button Label (optional)</Label>
                <Input
                  id="ann-cta-label"
                  value={form.announcementCtaLabel}
                  onChange={(e) => update("announcementCtaLabel", e.target.value)}
                  placeholder="Apply Now"
                />
              </div>
              <div>
                <Label htmlFor="ann-cta-url">CTA Link URL</Label>
                <Input
                  id="ann-cta-url"
                  value={form.announcementCtaUrl}
                  onChange={(e) => update("announcementCtaUrl", e.target.value)}
                  placeholder="#register"
                />
              </div>
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-200">
              <p className="bg-slate-100 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Live Banner Preview
              </p>
              <div
                className="px-4 py-2.5 text-xs font-medium text-white flex flex-wrap items-center justify-center gap-3 text-center"
                style={{ backgroundColor: form.accentColor }}
              >
                <span>{form.announcementText || "Your announcement text appears here"}</span>
                {form.announcementCtaLabel && (
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-bold">
                    {form.announcementCtaLabel} →
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                disabled={saving}
                onClick={() =>
                  saveSection("brand", {
                    brandName: form.brandName,
                    brandTagline: form.brandTagline,
                    primaryColor: form.primaryColor,
                    accentColor: form.accentColor,
                    announcementEnabled: form.announcementEnabled,
                    announcementText: form.announcementText,
                    announcementCtaLabel: form.announcementCtaLabel,
                    announcementCtaUrl: form.announcementCtaUrl,
                  })
                }
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" /> Save Brand &amp; Theme Settings
                  </>
                )}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: HOMEPAGE HERO & ABOUT */}
      {tab === "hero" && (
        <Card className="p-6 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Homepage Hero Section</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize the headline, intro paragraph, call-to-action buttons, and optional campus cover image.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <Label htmlFor="hero-badge">Hero Badge Pill</Label>
              <Input
                id="hero-badge"
                value={form.heroBadge}
                onChange={(e) => update("heroBadge", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="hero-title">Main Headline *</Label>
              <Input
                id="hero-title"
                value={form.heroTitle}
                onChange={(e) => update("heroTitle", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="hero-subtitle">Subheadline / Intro Paragraph</Label>
              <Textarea
                id="hero-subtitle"
                rows={4}
                value={form.heroSubtitle}
                onChange={(e) => update("heroSubtitle", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="hero-p-label">Primary CTA Label</Label>
                <Input
                  id="hero-p-label"
                  value={form.heroPrimaryCtaLabel}
                  onChange={(e) => update("heroPrimaryCtaLabel", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="hero-p-url">Primary CTA Link</Label>
                <Input
                  id="hero-p-url"
                  value={form.heroPrimaryCtaUrl}
                  onChange={(e) => update("heroPrimaryCtaUrl", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="hero-s-label">Secondary CTA Label</Label>
                <Input
                  id="hero-s-label"
                  value={form.heroSecondaryCtaLabel}
                  onChange={(e) => update("heroSecondaryCtaLabel", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="hero-s-url">Secondary CTA Link</Label>
                <Input
                  id="hero-s-url"
                  value={form.heroSecondaryCtaUrl}
                  onChange={(e) => update("heroSecondaryCtaUrl", e.target.value)}
                />
              </div>
            </div>

            <AssetUploadZone
              slot="hero_banner"
              title="Optional Hero Banner / Campus Cover Image"
              hint="Displays as a subtle blended backdrop behind the Hero section (JPG/PNG/WEBP, max 2 MB)."
              accept="image/jpeg,image/png,image/webp"
              maxMb={2}
              currentUrl={form.heroBannerUrl}
              previewBg="cover"
              resetLabel="Remove Banner"
              onUploaded={(url) => {
                update("heroBannerUrl", url);
                router.refresh();
              }}
              onReset={() => {
                update("heroBannerUrl", null);
                router.refresh();
              }}
            />
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">About Us, Vision &amp; Mission</h2>
            <div>
              <Label htmlFor="about-heading">About Heading</Label>
              <Input
                id="about-heading"
                value={form.aboutHeading}
                onChange={(e) => update("aboutHeading", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="about-desc">About Description</Label>
              <Textarea
                id="about-desc"
                rows={3}
                value={form.aboutDescription}
                onChange={(e) => update("aboutDescription", e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="vision-text">Vision Statement</Label>
                <Textarea
                  id="vision-text"
                  rows={3}
                  value={form.visionText}
                  onChange={(e) => update("visionText", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="mission-text">Mission Statement</Label>
                <Textarea
                  id="mission-text"
                  rows={3}
                  value={form.missionText}
                  onChange={(e) => update("missionText", e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Homepage Stats Counter Mode</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Show real live database counts from your ERP or enter custom marketing stats.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => update("statsMode", "AUTO_FROM_ERP")}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  form.statsMode === "AUTO_FROM_ERP"
                    ? "border-blue-700 bg-blue-50/70"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <p className="text-sm font-bold text-slate-900">Auto Live From ERP</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically shows live active Colleges, Courses, Universities &amp; Students/Faculty.
                </p>
              </button>
              <button
                type="button"
                onClick={() => update("statsMode", "CUSTOM")}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  form.statsMode === "CUSTOM"
                    ? "border-blue-700 bg-blue-50/70"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <p className="text-sm font-bold text-slate-900">Custom Marketing Numbers</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Display your own 4 curated headline numbers inside the Hero card.
                </p>
              </button>
            </div>

            {form.statsMode === "CUSTOM" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="grid grid-cols-5 gap-2">
                    <div className="col-span-2">
                      <Label htmlFor={`stat-v-${idx}`}>Value #{idx + 1}</Label>
                      <Input
                        id={`stat-v-${idx}`}
                        value={form.customStats[idx]?.value ?? ""}
                        onChange={(e) => updateCustomStat(idx, "value", e.target.value)}
                        placeholder="e.g. 1,500+"
                      />
                    </div>
                    <div className="col-span-3">
                      <Label htmlFor={`stat-l-${idx}`}>Label #{idx + 1}</Label>
                      <Input
                        id={`stat-l-${idx}`}
                        value={form.customStats[idx]?.label ?? ""}
                        onChange={(e) => updateCustomStat(idx, "label", e.target.value)}
                        placeholder="e.g. Students Placed"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="button"
              disabled={saving}
              onClick={() =>
                saveSection("hero", {
                  heroBadge: form.heroBadge,
                  heroTitle: form.heroTitle,
                  heroSubtitle: form.heroSubtitle,
                  heroPrimaryCtaLabel: form.heroPrimaryCtaLabel,
                  heroPrimaryCtaUrl: form.heroPrimaryCtaUrl,
                  heroSecondaryCtaLabel: form.heroSecondaryCtaLabel,
                  heroSecondaryCtaUrl: form.heroSecondaryCtaUrl,
                  aboutHeading: form.aboutHeading,
                  aboutDescription: form.aboutDescription,
                  visionText: form.visionText,
                  missionText: form.missionText,
                  statsMode: form.statsMode,
                  customStats: form.customStats.filter((s) => s.label.trim() && s.value.trim()),
                })
              }
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" /> Save Hero &amp; About Content
                </>
              )}
            </Button>
          </div>
        </Card>
      )}

      {/* TAB 3: CONTACT, WHATSAPP & SOCIAL */}
      {tab === "contact" && (
        <Card className="p-6 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Contact, WhatsApp Desk &amp; Social Links</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Synced automatically to the footer Contact section, floating WhatsApp help button, and Student Registration Confirmation screen.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
              <MessageCircle className="h-4 w-4" /> WhatsApp Admission Desk Configuration
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="wa-num">Official WhatsApp Number (with country code or 10 digits)</Label>
                <Input
                  id="wa-num"
                  value={form.whatsappNumber}
                  onChange={(e) => update("whatsappNumber", e.target.value)}
                  placeholder="e.g. +91 9876543210"
                />
              </div>
              <div>
                <Label htmlFor="office-timings">Office Timings</Label>
                <Input
                  id="office-timings"
                  value={form.officeTimings}
                  onChange={(e) => update("officeTimings", e.target.value)}
                  placeholder="Mon – Sat: 9:30 AM to 6:30 PM"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="wa-msg">Default Pre-filled WhatsApp Message</Label>
              <Input
                id="wa-msg"
                value={form.whatsappDefaultMessage}
                onChange={(e) => update("whatsappDefaultMessage", e.target.value)}
                placeholder="Hello AMKA EduLink, I would like admission guidance."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Label htmlFor="off-addr">Office Address</Label>
              <Textarea
                id="off-addr"
                rows={2}
                value={form.officeAddress}
                onChange={(e) => update("officeAddress", e.target.value)}
                placeholder="Full head office street address"
              />
            </div>
            <div>
              <Label htmlFor="off-city">City &amp; State</Label>
              <Input
                id="off-city"
                value={form.cityState}
                onChange={(e) => update("cityState", e.target.value)}
                placeholder="e.g. Bengaluru, Karnataka"
              />
            </div>
            <div>
              <Label htmlFor="off-email">Official Email</Label>
              <Input
                id="off-email"
                type="email"
                value={form.officialEmail}
                onChange={(e) => update("officialEmail", e.target.value)}
                placeholder="admissions@amkaedulink.in"
              />
            </div>
            <div>
              <Label htmlFor="off-phone1">Primary Phone</Label>
              <Input
                id="off-phone1"
                value={form.primaryPhone}
                onChange={(e) => update("primaryPhone", e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>
            <div>
              <Label htmlFor="off-phone2">Secondary Phone (optional)</Label>
              <Input
                id="off-phone2"
                value={form.secondaryPhone}
                onChange={(e) => update("secondaryPhone", e.target.value)}
                placeholder="+91 98765 43211"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="maps-url">Google Maps Link (optional)</Label>
              <Input
                id="maps-url"
                value={form.googleMapsUrl}
                onChange={(e) => update("googleMapsUrl", e.target.value)}
                placeholder="https://maps.google.com/..."
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Social Media Links</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="soc-ig">Instagram URL</Label>
                <Input
                  id="soc-ig"
                  value={form.instagramUrl}
                  onChange={(e) => update("instagramUrl", e.target.value)}
                  placeholder="https://instagram.com/..."
                />
              </div>
              <div>
                <Label htmlFor="soc-fb">Facebook URL</Label>
                <Input
                  id="soc-fb"
                  value={form.facebookUrl}
                  onChange={(e) => update("facebookUrl", e.target.value)}
                  placeholder="https://facebook.com/..."
                />
              </div>
              <div>
                <Label htmlFor="soc-yt">YouTube URL</Label>
                <Input
                  id="soc-yt"
                  value={form.youtubeUrl}
                  onChange={(e) => update("youtubeUrl", e.target.value)}
                  placeholder="https://youtube.com/@..."
                />
              </div>
              <div>
                <Label htmlFor="soc-li">LinkedIn URL</Label>
                <Input
                  id="soc-li"
                  value={form.linkedinUrl}
                  onChange={(e) => update("linkedinUrl", e.target.value)}
                  placeholder="https://linkedin.com/company/..."
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="button"
              disabled={saving}
              onClick={() =>
                saveSection("contact", {
                  officeAddress: form.officeAddress,
                  cityState: form.cityState,
                  primaryPhone: form.primaryPhone,
                  secondaryPhone: form.secondaryPhone,
                  officialEmail: form.officialEmail,
                  whatsappNumber: form.whatsappNumber,
                  whatsappDefaultMessage: form.whatsappDefaultMessage,
                  officeTimings: form.officeTimings,
                  googleMapsUrl: form.googleMapsUrl,
                  facebookUrl: form.facebookUrl,
                  instagramUrl: form.instagramUrl,
                  youtubeUrl: form.youtubeUrl,
                  linkedinUrl: form.linkedinUrl,
                })
              }
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" /> Save Contact &amp; WhatsApp Settings
                </>
              )}
            </Button>
          </div>
        </Card>
      )}

      {/* TAB 4: PUBLIC PORTAL VISIBILITY & RECEIPT SETTINGS */}
      {tab === "visibility" && (
        <Card className="p-6 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Public Portal Module Toggles</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Turn public website sections and online registration forms ON or OFF instantly with zero downtime.
            </p>
          </div>

          <div className="space-y-3">
            <ToggleRow
              id="tg-colleges"
              label="Show Affiliated Colleges on Website"
              description="Displays the live Affiliated Colleges grid & navbar link."
              checked={form.showCollegesSection}
              onChange={(v) => update("showCollegesSection", v)}
            />
            <ToggleRow
              id="tg-courses"
              label="Show Courses Catalog on Website"
              description="Displays the searchable Explore Courses section & navbar link."
              checked={form.showCoursesSection}
              onChange={(v) => update("showCoursesSection", v)}
            />
            <ToggleRow
              id="tg-faculty"
              label="Show Faculty Directory (/our-faculty)"
              description="Displays Our Experienced Faculty highlight section and /our-faculty link."
              checked={form.showFacultySection}
              onChange={(v) => update("showFacultySection", v)}
            />
            <ToggleRow
              id="tg-gallery"
              label="Show Gallery / Photos"
              description="Displays the Campus & Program Gallery section & navbar link."
              checked={form.showGallerySection}
              onChange={(v) => update("showGallerySection", v)}
            />
            <ToggleRow
              id="tg-student-reg"
              label="Enable Public Student Online Registration"
              description="Allows prospective students to submit registrations online (enforced on API too)."
              checked={form.enableStudentRegistration}
              onChange={(v) => update("enableStudentRegistration", v)}
            />
            <ToggleRow
              id="tg-agent-reg"
              label="Enable Public Agent Registration"
              description="Allows partner agents to submit enquiries online (enforced on API too)."
              checked={form.enableAgentRegistration}
              onChange={(v) => update("enableAgentRegistration", v)}
            />
            <ToggleRow
              id="tg-wa"
              label="Show Floating WhatsApp Help Button"
              description="Shows a floating bottom-right WhatsApp quick chat button on public pages."
              checked={form.showWhatsappWidget}
              onChange={(v) => update("showWhatsappWidget", v)}
            />
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Printable Receipt &amp; Footer Branding</h2>
            <div>
              <Label htmlFor="rec-note">Mandatory Original Documents Note (Registration Receipt PDF)</Label>
              <Textarea
                id="rec-note"
                rows={3}
                value={form.receiptOfficeNote}
                onChange={(e) => update("receiptOfficeNote", e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="rec-timings">Document Verification Visit Timings</Label>
                <Input
                  id="rec-timings"
                  value={form.receiptVisitTimings}
                  onChange={(e) => update("receiptVisitTimings", e.target.value)}
                  placeholder="Mon – Sat: 9:30 AM to 6:00 PM (IST)"
                />
              </div>
              <div>
                <Label htmlFor="footer-copy">Footer Copyright Text</Label>
                <Input
                  id="footer-copy"
                  value={form.footerCopyrightText}
                  onChange={(e) => update("footerCopyrightText", e.target.value)}
                  placeholder="© 2026 AMKA EduLink. All rights reserved."
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="button"
              disabled={saving}
              onClick={() =>
                saveSection("visibility", {
                  showCollegesSection: form.showCollegesSection,
                  showCoursesSection: form.showCoursesSection,
                  showFacultySection: form.showFacultySection,
                  showGallerySection: form.showGallerySection,
                  enableStudentRegistration: form.enableStudentRegistration,
                  enableAgentRegistration: form.enableAgentRegistration,
                  showWhatsappWidget: form.showWhatsappWidget,
                  receiptOfficeNote: form.receiptOfficeNote,
                  receiptVisitTimings: form.receiptVisitTimings,
                  footerCopyrightText: form.footerCopyrightText,
                })
              }
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" /> Save Visibility &amp; Receipt Settings
                </>
              )}
            </Button>
          </div>
        </Card>
      )}

      {/* TAB 5: SEO & WHATSAPP/SOCIAL SHARE PREVIEW */}
      {tab === "seo" && (
        <Card className="p-6 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">SEO &amp; WhatsApp / Social Share Preview</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Controls how your website appears on Google Search and when shared in WhatsApp, Telegram, or social apps.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <Label htmlFor="seo-title">Meta Title (ideal: 50–65 chars)</Label>
                <Input
                  id="seo-title"
                  value={form.seoTitle}
                  onChange={(e) => update("seoTitle", e.target.value)}
                />
                <p className="mt-1 text-[11px] text-slate-400">{form.seoTitle.length} / 160 characters</p>
              </div>
              <div>
                <Label htmlFor="seo-desc">Meta Description (ideal: 120–160 chars)</Label>
                <Textarea
                  id="seo-desc"
                  rows={4}
                  value={form.seoDescription}
                  onChange={(e) => update("seoDescription", e.target.value)}
                />
                <p className="mt-1 text-[11px] text-slate-400">{form.seoDescription.length} / 400 characters</p>
              </div>

              <AssetUploadZone
                slot="og_image"
                title="Share Preview Image (OG Image)"
                hint="Recommended 1200 × 630 px horizontal banner (JPG/PNG/WEBP, max 2 MB)."
                accept="image/jpeg,image/png,image/webp"
                maxMb={2}
                currentUrl={form.ogImageUrl}
                previewBg="cover"
                resetLabel="Remove OG Image"
                onUploaded={(url) => {
                  update("ogImageUrl", url);
                  router.refresh();
                }}
                onReset={() => {
                  update("ogImageUrl", null);
                  router.refresh();
                }}
              />
            </div>

            {/* Live Previews */}
            <div className="space-y-5">
              {/* WhatsApp Preview Card */}
              <div className="rounded-xl border border-emerald-200 bg-[#e7f7ec] p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Live WhatsApp Share Preview
                </p>
                <div className="rounded-lg bg-white overflow-hidden shadow-xs border border-emerald-100 max-w-sm">
                  {form.ogImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={form.ogImageUrl} alt="OG preview" className="h-36 w-full object-cover" />
                  ) : (
                    <div
                      className="h-28 w-full flex items-center justify-center px-6"
                      style={{ backgroundColor: form.primaryColor }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={form.logoDarkUrl || form.logoLightUrl || "/logo-white.svg"}
                        alt="Brand"
                        className="max-h-10 object-contain"
                      />
                    </div>
                  )}
                  <div className="p-3 space-y-1">
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">
                      amka-edulink-erp.vercel.app
                    </p>
                    <p className="text-sm font-bold text-slate-900 line-clamp-1">
                      {form.seoTitle || form.brandName}
                    </p>
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {form.seoDescription}
                    </p>
                  </div>
                </div>
              </div>

              {/* Google Search Preview */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Live Google Search Result Preview
                </p>
                <p className="text-[11px] text-slate-500">https://amka-edulink-erp.vercel.app</p>
                <p className="text-base font-medium text-blue-800 hover:underline line-clamp-1">
                  {form.seoTitle || form.brandName}
                </p>
                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                  {form.seoDescription}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="button"
              disabled={saving}
              onClick={() =>
                saveSection("seo", {
                  seoTitle: form.seoTitle,
                  seoDescription: form.seoDescription,
                })
              }
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" /> Save SEO &amp; Share Preview
                </>
              )}
            </Button>
          </div>
        </Card>
      )}

      {/* TAB 6: AI PHOTO ENHANCER (CLOUDINARY) — PRESERVED INTACT */}
      {tab === "cloudinary" && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Cloud className="h-5 w-5 text-blue-700" /> Cloudinary True AI Photo Enhancement
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                API Secret is encrypted at rest using AES-256-GCM and never exposed publicly. Automatically falls back to built-in sharp Auto-Clear if disabled or unreachable.
              </p>
            </div>
            <Badge variant={enabled && hasSecret ? "success" : "muted"}>
              {enabled && hasSecret ? "AI Active" : "Built-in Fallback"}
            </Badge>
          </div>

          <form onSubmit={handleSaveCloudinary} autoComplete="off" className="space-y-4">
            <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900">Enable Cloudinary AI Enhancement</p>
                <p className="text-xs text-slate-500">When OFF, uploads smoothly use the built-in free Auto-Clear engine.</p>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-5 w-5 rounded text-blue-700"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cld-name">Cloud Name *</Label>
                <Input
                  id="cld-name"
                  name="cld_cloud_name_x"
                  autoComplete="off"
                  value={cloudName}
                  onChange={(e) => setCloudName(e.target.value)}
                  placeholder="e.g. dxyz123abc"
                  required
                />
              </div>
              <div>
                <Label htmlFor="cld-key">API Key *</Label>
                <Input
                  id="cld-key"
                  name="cld_api_key_x"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="e.g. 123456789012345"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="cld-secret">API Secret *</Label>
                {hasSecret && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" /> Saved &amp; Encrypted
                  </span>
                )}
              </div>
              <Input
                id="cld-secret"
                name="cld_api_secret_x"
                type="password"
                autoComplete="new-password"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder={hasSecret ? "Leave blank to keep saved encrypted secret" : "Paste your Cloudinary API Secret"}
                required={!hasSecret}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cld-folder">Folder Name</Label>
                <Input
                  id="cld-folder"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  placeholder="amka-edulink"
                />
              </div>
              <div>
                <Label htmlFor="cld-mode">Default Enhancement Mode</Label>
                <Select
                  id="cld-mode"
                  value={defaultMode}
                  onChange={(e) => setDefaultMode(e.target.value as "STANDARD_AI" | "DEEP_AI_RESTORE")}
                >
                  <option value="STANDARD_AI">Standard AI (e_improve + e_sharpen)</option>
                  <option value="DEEP_AI_RESTORE">Deep AI Restore (e_gen_restore + e_upscale)</option>
                </Select>
              </div>
            </div>

            {testResult && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  testResult.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-800"
                }`}
              >
                {testResult.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button type="button" variant="outline" onClick={handleTestConnection} disabled={testing}>
                {testing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Testing...
                  </>
                ) : (
                  "Test Connection"
                )}
              </Button>
              <Button type="submit" disabled={savingCld}>
                {savingCld ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving...
                  </>
                ) : (
                  "Save Cloudinary Settings"
                )}
              </Button>
              {hasSecret && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50 ml-auto"
                  onClick={handleClearCloudinary}
                  disabled={clearingCld}
                >
                  <Trash2 className="h-4 w-4" /> Disconnect / Clear Keys
                </Button>
              )}
            </div>
          </form>
        </Card>
      )}
      {/* TAB 7: SECURITY & 2-STEP VERIFICATION (2FA) */}
      {tab === "security" && <TwoFactorSecurityCard userEmail={userEmail} />}
    </div>
  );
}
