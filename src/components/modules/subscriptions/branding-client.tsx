"use client";

import * as React from "react";
import { Building2, Palette, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";

interface CollegeBrandingRow {
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  customBrandName: string;
  customLogoUrl: string;
  customHeaderSubtitle: string;
  customAddress: string;
  customPhone: string;
  customEmail: string;
}

export function BrandingClient() {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [colleges, setColleges] = React.useState<CollegeBrandingRow[]>([]);
  const [selectedCollegeId, setSelectedCollegeId] = React.useState("");

  const [customBrandName, setCustomBrandName] = React.useState("");
  const [customLogoUrl, setCustomLogoUrl] = React.useState("");
  const [customHeaderSubtitle, setCustomHeaderSubtitle] = React.useState("");
  const [customAddress, setCustomAddress] = React.useState("");
  const [customPhone, setCustomPhone] = React.useState("");
  const [customEmail, setCustomEmail] = React.useState("");

  const applySelection = React.useCallback((row: CollegeBrandingRow | undefined) => {
    if (!row) return;
    setCustomBrandName(row.customBrandName ?? "");
    setCustomLogoUrl(row.customLogoUrl ?? "");
    setCustomHeaderSubtitle(row.customHeaderSubtitle ?? "");
    setCustomAddress(row.customAddress ?? "");
    setCustomPhone(row.customPhone ?? "");
    setCustomEmail(row.customEmail ?? "");
  }, []);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/subscriptions/branding", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load branding");
      const list: CollegeBrandingRow[] = data.colleges ?? [];
      setColleges(list);
      const initial = list.find((c) => c.collegeId === selectedCollegeId) ?? list[0];
      if (initial) {
        setSelectedCollegeId(initial.collegeId);
        applySelection(initial);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [selectedCollegeId, applySelection]);

  React.useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleCollegeChange(nextId: string) {
    setSelectedCollegeId(nextId);
    const row = colleges.find((c) => c.collegeId === nextId);
    applySelection(row);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCollegeId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/subscriptions/branding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: selectedCollegeId,
          customBrandName: customBrandName || null,
          customLogoUrl: customLogoUrl || null,
          customHeaderSubtitle: customHeaderSubtitle || null,
          customAddress: customAddress || null,
          customPhone: customPhone || null,
          customEmail: customEmail || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      toast.success("White-label branding saved for college portal & PDFs");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const activeCollege = colleges.find((c) => c.collegeId === selectedCollegeId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">White-Label College Branding</h1>
        <p className="text-sm text-slate-500">
          Customize each client college&apos;s ERP topbar, sidebar logo, and printed PDF headers.
        </p>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-slate-500">Loading branding settings...</Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 p-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <Label>Select Client College *</Label>
                <Select
                  value={selectedCollegeId}
                  onChange={(e) => handleCollegeChange(e.target.value)}
                >
                  {colleges.map((c) => (
                    <option key={c.collegeId} value={c.collegeId}>
                      {c.collegeName} ({c.collegeCode})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Custom Brand Name</Label>
                  <Input
                    value={customBrandName}
                    onChange={(e) => setCustomBrandName(e.target.value)}
                    placeholder={activeCollege?.collegeName || "e.g. St. Mary Nursing College"}
                  />
                </div>
                <div>
                  <Label>Header Subtitle</Label>
                  <Input
                    value={customHeaderSubtitle}
                    onChange={(e) => setCustomHeaderSubtitle(e.target.value)}
                    placeholder="e.g. Affiliated to RGUHS · Campus ERP"
                  />
                </div>
              </div>

              <div>
                <Label>Custom Logo URL (PNG / SVG)</Label>
                <Input
                  value={customLogoUrl}
                  onChange={(e) => setCustomLogoUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>College Phone</Label>
                  <Input
                    value={customPhone}
                    onChange={(e) => setCustomPhone(e.target.value)}
                    placeholder="+91 ..."
                  />
                </div>
                <div>
                  <Label>College Email</Label>
                  <Input
                    type="email"
                    value={customEmail}
                    onChange={(e) => setCustomEmail(e.target.value)}
                    placeholder="office@college.edu.in"
                  />
                </div>
              </div>

              <div>
                <Label>Official Campus Address (PDF Header)</Label>
                <Textarea
                  rows={2}
                  value={customAddress}
                  onChange={(e) => setCustomAddress(e.target.value)}
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4 mr-1.5" />
                  {saving ? "Saving..." : "Save White-Label Branding"}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-6 space-y-4 bg-slate-50/70">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Palette className="h-4 w-4 text-blue-700" />
              <span>Live Header &amp; PDF Preview</span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
              <div className="flex items-center gap-3">
                {customLogoUrl ? (
                  <img
                    src={customLogoUrl}
                    alt={customBrandName || activeCollege?.collegeName || "Logo"}
                    className="h-12 w-12 rounded-lg object-contain border border-slate-100"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                    <Building2 className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate">
                    {customBrandName || activeCollege?.collegeName || "College Brand Name"}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {customHeaderSubtitle || "Campus Management & Admissions ERP"}
                  </p>
                </div>
              </div>
              <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 space-y-0.5">
                <p>{customAddress || "Campus Address"}</p>
                <p>
                  {customPhone || "Phone"} · {customEmail || "Email"}
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
