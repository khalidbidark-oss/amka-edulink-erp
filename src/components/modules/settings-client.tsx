"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Cloud,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";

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

export function SettingsClient({
  isSuperAdmin = false,
  initialCustomLogoUrl,
  initialCloudinary,
}: {
  isSuperAdmin?: boolean;
  initialCustomLogoUrl: string | null;
  initialCloudinary?: CloudinaryStatus | null;
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<"logo" | "cloudinary">("logo");
  const [customLogoUrl, setCustomLogoUrl] = React.useState<string | null>(initialCustomLogoUrl);
  const [uploading, setUploading] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  // Cloudinary state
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

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Please select a JPG, PNG, or WEBP logo image.");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Logo image must be 5 MB or smaller.");
      e.target.value = "";
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/settings/logo", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Logo upload failed"); return; }
      setCustomLogoUrl(json.customLogoUrl);
      toast.success("Custom logo uploaded! It now appears across the website and ERP.");
      router.refresh();
    } catch {
      toast.error("Network error while uploading logo.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleReset() {
    if (!confirm("Reset back to the official default AMKA EduLink vector SVG logo?")) return;
    setResetting(true);
    try {
      const res = await fetch("/api/settings/logo", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not reset logo"); return; }
      setCustomLogoUrl(null);
      toast.success("Restored official default AMKA EduLink SVG logo.");
      router.refresh();
    } catch {
      toast.error("Network error while resetting logo.");
    } finally {
      setResetting(false);
    }
  }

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
      const json = await res.json();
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
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save Cloudinary settings"); return; }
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
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not clear keys"); return; }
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

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Website &amp; AI Media Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage the official AMKA EduLink logo and connect Cloudinary AI Photo Enhancement without touching Vercel env vars.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2.5">
        <Button size="sm" variant={tab === "logo" ? "default" : "ghost"} onClick={() => setTab("logo")}>
          Brand Logo
        </Button>
        {isSuperAdmin && (
          <Button size="sm" variant={tab === "cloudinary" ? "default" : "ghost"} onClick={() => setTab("cloudinary")}>
            <Sparkles className="h-3.5 w-3.5" /> AI Photo Enhancer (Cloudinary)
          </Button>
        )}
      </div>

      {tab === "logo" ? (
        <Card className="p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Brand Logo</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload a custom JPG, PNG, or WEBP logo to override the built-in vector SVG logo.
              </p>
            </div>
            <Badge variant={customLogoUrl ? "success" : "info"}>
              {customLogoUrl ? "Custom Logo Active" : "Official Default SVG"}
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col items-center justify-center min-h-[140px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Light Background Preview
              </p>
              <img src={customLogoUrl || "/logo.svg"} alt="AMKA EduLink Light Preview" className="max-h-14 w-auto object-contain" />
            </div>
            <div className="rounded-xl border border-slate-800 bg-blue-950 p-5 flex flex-col items-center justify-center min-h-[140px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-300 mb-3">
                Dark Background Preview
              </p>
              <img src={customLogoUrl || "/logo-white.svg"} alt="AMKA EduLink Dark Preview" className="max-h-14 w-auto object-contain" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer">
              <Upload className="h-4 w-4" />
              {uploading ? "Uploading..." : "Upload Custom Logo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleLogoUpload} disabled={uploading} className="hidden" />
            </label>
            {customLogoUrl && (
              <Button type="button" variant="outline" onClick={handleReset} disabled={resetting}>
                <RotateCcw className="h-4 w-4" />
                {resetting ? "Resetting..." : "Restore Default SVG"}
              </Button>
            )}
          </div>

          <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            <p>
              Recommended: horizontal transparent PNG logo (approx. 440 × 100 px). All active Colleges and Courses reflect live on the public website automatically.
            </p>
          </div>
        </Card>
      ) : (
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
                <Input id="cld-name" name="cld_cloud_name_x" autoComplete="off" value={cloudName} onChange={(e) => setCloudName(e.target.value)} placeholder="e.g. dxyz123abc" required />
              </div>
              <div>
                <Label htmlFor="cld-key">API Key *</Label>
                <Input id="cld-key" name="cld_api_key_x" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="e.g. 123456789012345" required />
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
                <Input id="cld-folder" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="amka-edulink" />
              </div>
              <div>
                <Label htmlFor="cld-mode">Default Enhancement Mode</Label>
                <Select id="cld-mode" value={defaultMode} onChange={(e) => setDefaultMode(e.target.value as "STANDARD_AI" | "DEEP_AI_RESTORE")}>
                  <option value="STANDARD_AI">Standard AI (e_improve + e_sharpen)</option>
                  <option value="DEEP_AI_RESTORE">Deep AI Restore (e_gen_restore + e_upscale)</option>
                </Select>
              </div>
            </div>

            {testResult && (
              <div className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${testResult.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
                {testResult.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button type="button" variant="outline" onClick={handleTestConnection} disabled={testing}>
                {testing ? <><Loader2 className="h-4 w-4 animate-spin" /> Testing...</> : "Test Connection"}
              </Button>
              <Button type="submit" disabled={savingCld}>
                {savingCld ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : "Save Cloudinary Settings"}
              </Button>
              {hasSecret && (
                <Button type="button" variant="ghost" className="text-red-600 hover:bg-red-50 ml-auto" onClick={handleClearCloudinary} disabled={clearingCld}>
                  <Trash2 className="h-4 w-4" /> Disconnect / Clear Keys
                </Button>
              )}
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
