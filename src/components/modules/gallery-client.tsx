"use client";

import * as React from "react";
import {
  Calendar,
  Eye,
  EyeOff,
  ImagePlus,
  Images,
  Layers,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert } from "@/components/states/states";
import {
  engineBadgeLabel,
  SmartPhotoUploader,
  type EnhancedPhotoResult,
} from "@/components/shared/SmartPhotoUploader";
import { AcademicCascadeSelector } from "@/components/shared/AcademicCascadeSelector";

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

interface GalleryItem {
  id: string;
  collegeId: string | null;
  title: string;
  caption: string | null;
  category: "COLLEGE_PHOTO" | "PROGRAM_PHOTO";
  eventDate: string | null;
  mimeType: string;
  sizeBytes: number;
  isPublished: boolean;
  createdAt: string;
  imageUrl: string;
  cloudinaryPublicId?: string | null;
  enhancementEngine?: string | null;
  enhancementMode?: string | null;
  college: { id: string; name: string; code: string } | null;
  uploadedBy: { id: string; fullName: string } | null;
}

export function GalleryClient({
  colleges,
  canManage,
}: {
  colleges: CollegeOption[];
  canManage: boolean;
}) {
  const [items, setItems] = React.useState<GalleryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [categoryTab, setCategoryTab] = React.useState<"" | "COLLEGE_PHOTO" | "PROGRAM_PHOTO">("");
  const [collegeFilter, setCollegeFilter] = React.useState("");

  // Upload modal (SmartPhotoUploader w/ Before/After slider)
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [enhanced, setEnhanced] = React.useState<EnhancedPhotoResult | null>(null);
  const [uploadForm, setUploadForm] = React.useState({
    title: "",
    caption: "",
    category: "COLLEGE_PHOTO" as "COLLEGE_PHOTO" | "PROGRAM_PHOTO",
    collegeId: "",
    eventDate: "",
    isPublished: true,
  });

  // Bulk Upload modal
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkFiles, setBulkFiles] = React.useState<File[]>([]);
  const [bulkCategory, setBulkCategory] = React.useState<"COLLEGE_PHOTO" | "PROGRAM_PHOTO">("COLLEGE_PHOTO");
  const [bulkCollegeId, setBulkCollegeId] = React.useState("");
  const [bulkMode, setBulkMode] = React.useState<"AUTO_CLEAR" | "SUPER_CLEAR">("AUTO_CLEAR");
  const [bulkProgress, setBulkProgress] = React.useState<string | null>(null);

  // Edit modal
  const [editItem, setEditItem] = React.useState<GalleryItem | null>(null);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [reEnhancing, setReEnhancing] = React.useState(false);
  const [editForm, setEditForm] = React.useState({
    title: "",
    caption: "",
    category: "COLLEGE_PHOTO" as "COLLEGE_PHOTO" | "PROGRAM_PHOTO",
    collegeId: "",
    eventDate: "",
    isPublished: true,
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (categoryTab) qs.set("category", categoryTab);
      if (collegeFilter) qs.set("collegeId", collegeFilter);
      const res = await fetch(`/api/gallery?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load gallery photos");
        return;
      }
      setItems(json.data ?? []);
    } catch {
      setError("Network error while loading gallery photos.");
    } finally {
      setLoading(false);
    }
  }, [categoryTab, collegeFilter]);

  React.useEffect(() => {
    load();
  }, [load]);

  function openUpload() {
    setEnhanced(null);
    setUploadForm({
      title: "",
      caption: "",
      category: "COLLEGE_PHOTO",
      collegeId: "",
      eventDate: "",
      isPublished: true,
    });
    setUploadOpen(true);
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!enhanced) {
      toast.error("Please choose and enhance a photo first.");
      return;
    }
    if (uploadForm.title.trim().length < 2) {
      toast.error("Please enter a photo title.");
      return;
    }
    setUploading(true);
    try {
      const res = await fetch("/api/gallery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: uploadForm.title.trim(),
          caption: uploadForm.caption.trim(),
          category: uploadForm.category,
          collegeId: uploadForm.collegeId || "",
          eventDate: uploadForm.eventDate || "",
          isPublished: uploadForm.isPublished,
          cloudinaryPublicId: enhanced.cloudinaryPublicId,
          imageUrl: enhanced.storageDriver === "cloudinary" ? enhanced.enhancedUrl : null,
          originalUrl: enhanced.storageDriver === "cloudinary" ? enhanced.originalPreviewUrl : null,
          enhancementMode: enhanced.mode,
          enhancementEngine: enhanced.engine,
          storageDriver: enhanced.storageDriver,
          storageKey: enhanced.storageKey,
          mimeType: enhanced.mimeType,
          sizeBytes: enhanced.sizeBytes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Photo save failed");
        return;
      }
      toast.success("Photo saved & published! Live on the public website immediately.");
      setUploadOpen(false);
      load();
    } catch {
      toast.error("Network error while saving photo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleBulkUpload(e: React.FormEvent) {
    e.preventDefault();
    if (bulkFiles.length === 0) {
      toast.error("Select one or more photos for bulk upload.");
      return;
    }
    let okCount = 0;
    for (let i = 0; i < bulkFiles.length; i++) {
      const f = bulkFiles[i];
      setBulkProgress(`Enhancing & uploading ${i + 1} of ${bulkFiles.length}: ${f.name}`);
      try {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("title", f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 120) || `Campus Photo ${i + 1}`);
        fd.append("category", bulkCategory);
        if (bulkCollegeId) fd.append("collegeId", bulkCollegeId);
        fd.append("mode", bulkMode);
        fd.append("isPublished", "true");
        const res = await fetch("/api/gallery", { method: "POST", body: fd });
        if (res.ok) okCount += 1;
      } catch { /* continue */ }
    }
    setBulkProgress(null);
    setBulkFiles([]);
    setBulkOpen(false);
    toast.success(`Bulk upload complete: ${okCount} / ${bulkFiles.length} photo(s) enhanced & published!`);
    load();
  }

  function openEdit(item: GalleryItem) {
    setEditItem(item);
    setEditForm({
      title: item.title,
      caption: item.caption ?? "",
      category: item.category,
      collegeId: item.collegeId ?? "",
      eventDate: item.eventDate ? item.eventDate.slice(0, 10) : "",
      isPublished: item.isPublished,
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/gallery/${editItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editForm.title.trim(),
          caption: editForm.caption.trim(),
          category: editForm.category,
          collegeId: editForm.collegeId || null,
          eventDate: editForm.eventDate || null,
          isPublished: editForm.isPublished,
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to update photo"); return; }
      toast.success("Photo details updated");
      setEditItem(null);
      load();
    } catch {
      toast.error("Network error while updating photo.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleReEnhance(mode: "AUTO_CLEAR" | "SUPER_CLEAR") {
    if (!editItem) return;
    setReEnhancing(true);
    try {
      const res = await fetch(`/api/gallery/${editItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RE_ENHANCE", mode, preset: "AUTO" }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Re-enhance failed"); return; }
      toast.success(json.message || "Photo enhanced!");
      setEditItem(json.data);
      load();
    } catch {
      toast.error("Network error while re-enhancing photo.");
    } finally {
      setReEnhancing(false);
    }
  }

  async function togglePublished(item: GalleryItem) {
    try {
      const res = await fetch(`/api/gallery/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to update visibility"); return; }
      toast.success(!item.isPublished ? "Photo published on the main website" : "Photo hidden from the main website");
      load();
    } catch {
      toast.error("Network error");
    }
  }

  async function handleDelete(item: GalleryItem) {
    if (!confirm(`Delete "${item.title}" permanently from both DB and cloud storage?`)) return;
    try {
      const res = await fetch(`/api/gallery/${item.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to delete photo"); return; }
      toast.success("Photo deleted cleanly");
      load();
    } catch {
      toast.error("Network error");
    }
  }

  const publishedCount = items.filter((i) => i.isPublished).length;
  const collegePhotoCount = items.filter((i) => i.category === "COLLEGE_PHOTO").length;
  const programPhotoCount = items.filter((i) => i.category === "PROGRAM_PHOTO").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Campus &amp; Program Gallery
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Upload photos with Cloudinary AI HD Enhancement (or built-in Auto-Clear fallback). Live on the public website immediately.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(true)}>
              <Layers className="h-4 w-4" /> Bulk Upload (AI Auto-Clear)
            </Button>
            <Button onClick={openUpload}>
              <ImagePlus className="h-4 w-4" /> Upload Photo
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Showing Photos</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{items.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">{publishedCount} published live</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">College Photos</p>
          <p className="mt-1 text-2xl font-bold text-blue-700">{collegePhotoCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">Campus, labs &amp; infrastructure</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Program Photos</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{programPhotoCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">Events, seminars &amp; ceremonies</p>
        </Card>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: "", label: "All Photos" },
                { value: "COLLEGE_PHOTO", label: "College Photos" },
                { value: "PROGRAM_PHOTO", label: "Program Photos" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value || "all"}
                type="button"
                onClick={() => setCategoryTab(tab.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  categoryTab === tab.value ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="sm:w-72">
            <AcademicCascadeSelector
              showCollege
              showCourse={false}
              allowAllOption
              value={{ collegeId: collegeFilter || "ALL" }}
              onChange={(next) => setCollegeFilter(next.collegeId === "ALL" ? "" : next.collegeId)}
              gridClassName="grid grid-cols-1"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
            {[1, 2, 3].map((n) => <div key={n} className="h-64 animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState title="No gallery photos yet" description="Upload campus photos or event/program highlights to showcase them on the public website." />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 p-5">
            {items.map((item) => {
              const eBadge = item.enhancementEngine ? engineBadgeLabel(item.enhancementEngine) : null;
              return (
                <div key={item.id} className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-shadow hover:shadow-md flex flex-col">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <img src={item.imageUrl} alt={item.title} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                      <Badge variant={item.category === "COLLEGE_PHOTO" ? "info" : "success"}>
                        {item.category === "COLLEGE_PHOTO" ? "College Photo" : "Program Photo"}
                      </Badge>
                      {eBadge && (
                        <Badge variant={eBadge.variant} className="gap-1">
                          <Sparkles className="h-2.5 w-2.5" /> {eBadge.text}
                        </Badge>
                      )}
                      {!item.isPublished && <Badge variant="warning">Hidden</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="text-sm font-semibold text-slate-900 line-clamp-1">{item.title}</h3>
                    {item.caption && <p className="mt-1 text-xs text-slate-500 line-clamp-2">{item.caption}</p>}
                    <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                      {item.college && <p className="truncate">College: <strong className="text-slate-700">{item.college.name}</strong></p>}
                      {item.eventDate && (
                        <p className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(item.eventDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </p>
                      )}
                      <p className="text-slate-400">
                        {(item.sizeBytes / 1024).toFixed(0)} KB
                        {item.uploadedBy ? ` · by ${item.uploadedBy.fullName}` : ""}
                      </p>
                    </div>
                    {canManage && (
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <button type="button" onClick={() => togglePublished(item)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                          {item.isPublished ? <><EyeOff className="h-3 w-3" /> Hide</> : <><Eye className="h-3 w-3" /> Publish</>}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => openEdit(item)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer">
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          <button type="button" onClick={() => handleDelete(item)} className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer">
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Upload Modal with SmartPhotoUploader & Before/After Slider */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload & AI-Enhance Gallery Photo"
        description="Preview the real Before / After enhancement before saving & publishing."
        size="lg"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <SmartPhotoUploader
            module="gallery"
            value={enhanced}
            onEnhanced={setEnhanced}
            onClear={() => setEnhanced(null)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="gal-title">Photo Title *</Label>
              <Input id="gal-title" placeholder="e.g., Nursing Simulation Lab" value={uploadForm.title} onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="gal-category">Category *</Label>
              <Select id="gal-category" value={uploadForm.category} onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value as "COLLEGE_PHOTO" | "PROGRAM_PHOTO" })}>
                <option value="COLLEGE_PHOTO">College Photo</option>
                <option value="PROGRAM_PHOTO">Program Photo</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="gal-college">Linked College (optional)</Label>
              <Select id="gal-college" value={uploadForm.collegeId} onChange={(e) => setUploadForm({ ...uploadForm, collegeId: e.target.value })}>
                <option value="">General / AMKA EduLink</option>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="gal-date">Event Date (optional)</Label>
              <Input id="gal-date" type="date" value={uploadForm.eventDate} onChange={(e) => setUploadForm({ ...uploadForm, eventDate: e.target.value })} />
            </div>
          </div>

          <div>
            <Label htmlFor="gal-caption">Caption / Description (optional)</Label>
            <Textarea id="gal-caption" rows={2} value={uploadForm.caption} onChange={(e) => setUploadForm({ ...uploadForm, caption: e.target.value })} />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={uploadForm.isPublished} onChange={(e) => setUploadForm({ ...uploadForm, isPublished: e.target.checked })} className="h-4 w-4 rounded" />
            <span>Publish immediately on the public main website</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={uploading || !enhanced}>
              <Images className="h-4 w-4" />
              {uploading ? "Saving..." : "Save & Publish Photo"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Upload Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => !bulkProgress && setBulkOpen(false)}
        title="Bulk Upload (Auto AI-Clear All)"
        description="Select multiple campus/event photos — each is enhanced automatically."
      >
        <form onSubmit={handleBulkUpload} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Category</Label>
              <Select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value as "COLLEGE_PHOTO" | "PROGRAM_PHOTO")}>
                <option value="COLLEGE_PHOTO">College Photos</option>
                <option value="PROGRAM_PHOTO">Program Photos</option>
              </Select>
            </div>
            <div>
              <Label>AI Mode</Label>
              <Select value={bulkMode} onChange={(e) => setBulkMode(e.target.value as "AUTO_CLEAR" | "SUPER_CLEAR")}>
                <option value="AUTO_CLEAR">AI Auto-Clear (Fast)</option>
                <option value="SUPER_CLEAR">AI 2x Super-Clear</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Linked College (optional)</Label>
            <Select value={bulkCollegeId} onChange={(e) => setBulkCollegeId(e.target.value)}>
              <option value="">General / AMKA EduLink</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          </div>
          <div>
            <Label>Select Photos *</Label>
            <Input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => setBulkFiles(Array.from(e.target.files ?? []))} disabled={Boolean(bulkProgress)} />
            {bulkFiles.length > 0 && <p className="mt-1 text-xs text-slate-600">{bulkFiles.length} photo(s) selected.</p>}
          </div>
          {bulkProgress && (
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{bulkProgress}</span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={Boolean(bulkProgress)} onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={Boolean(bulkProgress) || bulkFiles.length === 0}>
              {bulkProgress ? "Enhancing..." : "Enhance & Publish All"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal with 1-Click Re-Enhance */}
      <Modal open={Boolean(editItem)} onClose={() => setEditItem(null)} title="Edit Photo & Re-Enhance" size="md">
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editItem && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
              <p className="text-xs font-semibold text-indigo-950 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" /> Re-Enhance With Cloudinary AI
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={reEnhancing} onClick={() => handleReEnhance("AUTO_CLEAR")}>
                  {reEnhancing ? "Enhancing..." : "AI Auto-Clear"}
                </Button>
                <Button type="button" size="sm" disabled={reEnhancing} onClick={() => handleReEnhance("SUPER_CLEAR")}>
                  {reEnhancing ? "Enhancing..." : "AI 2x Super-Clear"}
                </Button>
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="edit-title">Photo Title *</Label>
            <Input id="edit-title" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-category">Category *</Label>
              <Select id="edit-category" value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value as "COLLEGE_PHOTO" | "PROGRAM_PHOTO" })}>
                <option value="COLLEGE_PHOTO">College Photo</option>
                <option value="PROGRAM_PHOTO">Program Photo</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-date">Event Date</Label>
              <Input id="edit-date" type="date" value={editForm.eventDate} onChange={(e) => setEditForm({ ...editForm, eventDate: e.target.value })} />
            </div>
          </div>
          <div>
            <Label htmlFor="edit-college">Linked College</Label>
            <Select id="edit-college" value={editForm.collegeId} onChange={(e) => setEditForm({ ...editForm, collegeId: e.target.value })}>
              <option value="">General / AMKA EduLink</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="edit-caption">Caption</Label>
            <Textarea id="edit-caption" rows={2} value={editForm.caption} onChange={(e) => setEditForm({ ...editForm, caption: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={editForm.isPublished} onChange={(e) => setEditForm({ ...editForm, isPublished: e.target.checked })} className="h-4 w-4 rounded" />
            <span>Published on public website</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditItem(null)}>Cancel</Button>
            <Button type="submit" disabled={savingEdit}>{savingEdit ? "Saving..." : "Save Changes"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
