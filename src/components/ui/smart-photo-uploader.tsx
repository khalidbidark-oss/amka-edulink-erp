"use client";

import * as React from "react";
import { Loader2, Sparkles, Upload, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/inputs";

export interface EnhancedPhotoResult {
  engine: "CLOUDINARY_AI" | "CLOUDINARY_FAST" | "SHARP_LOCAL" | "ORIGINAL";
  mode: "AUTO_CLEAR" | "SUPER_CLEAR" | "ORIGINAL";
  preset: "AUTO" | "INDOOR" | "OUTDOOR";
  cloudinaryPublicId: string | null;
  originalPreviewUrl: string;
  enhancedUrl: string;
  thumbnailUrl: string;
  storageDriver: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  fallbackReason?: string | null;
}

export function engineBadgeLabel(engine?: string | null) {
  if (engine === "CLOUDINARY_AI") return { text: "Cloudinary AI HD", variant: "success" as const };
  if (engine === "CLOUDINARY_FAST") return { text: "Cloudinary Auto-Clear", variant: "info" as const };
  if (engine === "SHARP_LOCAL") return { text: "Built-in Auto-Clear", variant: "default" as const };
  return { text: "Original", variant: "muted" as const };
}

export function SmartPhotoUploader({
  module,
  onEnhanced,
  value,
  onClear,
}: {
  module: "gallery" | "faculty" | "students" | "colleges" | "logo";
  onEnhanced: (result: EnhancedPhotoResult) => void;
  value: EnhancedPhotoResult | null;
  onClear?: () => void;
}) {
  const [mode, setMode] = React.useState<"AUTO_CLEAR" | "SUPER_CLEAR" | "ORIGINAL">("AUTO_CLEAR");
  const [preset, setPreset] = React.useState<"AUTO" | "INDOOR" | "OUTDOOR">("AUTO");
  const [processing, setProcessing] = React.useState(false);
  const [sliderPos, setSliderPos] = React.useState(50);
  const [lastFile, setLastFile] = React.useState<File | null>(null);

  async function processFile(file: File, nextMode = mode, nextPreset = preset) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPG, PNG, or WEBP images are supported.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Image must be 10 MB or smaller.");
      return;
    }
    setProcessing(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("module", module);
      fd.append("mode", nextMode);
      fd.append("preset", nextPreset);
      const res = await fetch("/api/media/enhance-upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Enhancement failed");
        return;
      }
      setLastFile(file);
      onEnhanced(json as EnhancedPhotoResult);
      if (json.fallbackReason) {
        toast.info(json.fallbackReason);
      } else {
        toast.success(
          json.engine === "CLOUDINARY_AI"
            ? "Photo enhanced with Cloudinary AI HD! Drag the slider to compare."
            : json.engine === "SHARP_LOCAL"
              ? "Photo enhanced with Built-in Auto-Clear!"
              : "Photo ready!"
        );
      }
    } catch {
      toast.error("Network error while enhancing photo.");
    } finally {
      setProcessing(false);
    }
  }

  const badge = value ? engineBadgeLabel(value.engine) : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>AI Enhancement Mode</Label>
          <Select
            value={mode}
            onChange={(e) => {
              const m = e.target.value as "AUTO_CLEAR" | "SUPER_CLEAR" | "ORIGINAL";
              setMode(m);
              if (lastFile) processFile(lastFile, m, preset);
            }}
            disabled={processing}
          >
            <option value="AUTO_CLEAR">AI Auto-Clear (Fast — Recommended)</option>
            <option value="SUPER_CLEAR">AI Super-Clear &amp; 2x Upscale (Blurry/Low-Res)</option>
            <option value="ORIGINAL">Original (No AI Filter)</option>
          </Select>
        </div>
        <div>
          <Label>Lighting Preset</Label>
          <Select
            value={preset}
            onChange={(e) => {
              const p = e.target.value as "AUTO" | "INDOOR" | "OUTDOOR";
              setPreset(p);
              if (lastFile) processFile(lastFile, mode, p);
            }}
            disabled={processing || mode === "ORIGINAL"}
          >
            <option value="AUTO">Auto Detect</option>
            <option value="INDOOR">Indoor / Lab / Classroom</option>
            <option value="OUTDOOR">Outdoor Campus Daylight</option>
          </Select>
        </div>
      </div>

      {!value ? (
        <label className="flex h-44 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-center hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer transition-colors">
          {processing ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
              <p className="text-xs font-semibold text-blue-900">
                Enhancing photo with AI...
              </p>
            </div>
          ) : (
            <div className="p-4">
              <Upload className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-xs font-semibold text-slate-700">
                Click to select photo (Auto AI Preview)
              </p>
              <p className="text-[11px] text-slate-400">JPG / PNG / WEBP · up to 10 MB</p>
            </div>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={processing}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {badge && (
                <Badge variant={badge.variant} className="gap-1">
                  <Sparkles className="h-3 w-3" /> {badge.text}
                </Badge>
              )}
              <span className="text-[11px] text-slate-500">
                Drag slider to compare Before / After
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {lastFile && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={processing}
                  onClick={() => processFile(lastFile, mode, preset)}
                >
                  <Wand2 className="h-3.5 w-3.5" /> Re-Run
                </Button>
              )}
              {onClear && (
                <Button type="button" size="sm" variant="ghost" onClick={() => { setLastFile(null); onClear(); }}>
                  Change Photo
                </Button>
              )}
            </div>
          </div>

          {value.fallbackReason && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
              {value.fallbackReason}
            </p>
          )}

          {/* Before / After Draggable Comparison Slider */}
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 select-none">
            {/* After (Enhanced) full base */}
            <img
              src={value.enhancedUrl}
              alt="Enhanced preview"
              className="absolute inset-0 h-full w-full object-contain"
            />
            {/* Before (Original) clipped left */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
            >
              <img
                src={value.originalPreviewUrl}
                alt="Original preview"
                className="absolute inset-0 h-full w-full object-contain"
              />
            </div>
            {/* Divider line */}
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
              style={{ left: `${sliderPos}%` }}
            />
            <span className="pointer-events-none absolute left-2 top-2 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-bold text-white">
              BEFORE
            </span>
            <span className="pointer-events-none absolute right-2 top-2 rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
              AFTER (HD)
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={sliderPos}
              onChange={(e) => setSliderPos(Number(e.target.value))}
              aria-label="Before and after comparison slider"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}
