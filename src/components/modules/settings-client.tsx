"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Upload, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export function SettingsClient({
  initialCustomLogoUrl,
}: {
  initialCustomLogoUrl: string | null;
}) {
  const router = useRouter();
  const [customLogoUrl, setCustomLogoUrl] = React.useState<string | null>(initialCustomLogoUrl);
  const [uploading, setUploading] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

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
      if (!res.ok) {
        toast.error(json.error || "Logo upload failed");
        return;
      }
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
      if (!res.ok) {
        toast.error(json.error || "Could not reset logo");
        return;
      }
      setCustomLogoUrl(null);
      toast.success("Restored official default AMKA EduLink SVG logo.");
      router.refresh();
    } catch {
      toast.error("Network error while resetting logo.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Website &amp; Branding Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage the official AMKA EduLink logo displayed on the public website, login portal, and ERP sidebar.
        </p>
      </div>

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
            <img
              src={customLogoUrl || "/logo.svg"}
              alt="AMKA EduLink Light Preview"
              className="max-h-14 w-auto object-contain"
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-blue-950 p-5 flex flex-col items-center justify-center min-h-[140px]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-300 mb-3">
              Dark Background Preview
            </p>
            <img
              src={customLogoUrl || "/logo-white.svg"}
              alt="AMKA EduLink Dark Preview"
              className="max-h-14 w-auto object-contain"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer">
            <Upload className="h-4 w-4" />
            {uploading ? "Uploading..." : "Upload Custom Logo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleLogoUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>

          {customLogoUrl && (
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              disabled={resetting}
            >
              <RotateCcw className="h-4 w-4" />
              {resetting ? "Resetting..." : "Restore Default SVG"}
            </Button>
          )}
        </div>

        <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
          <p>
            Recommended: horizontal transparent PNG logo (approx. 440 × 100 px). All active Colleges and Courses you add in the ERP automatically reflect live on the public website without needing code changes.
          </p>
        </div>
      </Card>
    </div>
  );
}
