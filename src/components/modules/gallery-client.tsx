"use client";

import * as React from "react";
import {
  Calendar,
  Eye,
  EyeOff,
  ImagePlus,
  Images,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert } from "@/components/states/states";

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

  // Upload modal
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [uploadForm, setUploadForm] = React.useState({
    title: "",
    caption: "",
    category: "COLLEGE_PHOTO" as "COLLEGE_PHOTO" | "PROGRAM_PHOTO",
    collegeId: "",
    eventDate: "",
    isPublished: true,
  });

  // Edit modal
  const [editItem, setEditItem] = React.useState<GalleryItem | null>(null);
  const [savingEdit, setSavingEdit] = React.useState(false);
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
      const res = await fetch(`/api/gallery?${qs.toString()}`);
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

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function openUpload() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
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

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    if (!selected) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
      toast.error("Only JPG, PNG, or WEBP images are allowed.");
      e.target.value = "";
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      toast.error("Image size must be 5 MB or less.");
      e.target.value = "";
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      toast.error("Please select a photo to upload.");
      return;
    }
    if (uploadForm.title.trim().length < 2) {
      toast.error("Please enter a photo title.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", uploadForm.title.trim());
      fd.append("caption", uploadForm.caption.trim());
      fd.append("category", uploadForm.category);
      if (uploadForm.collegeId) fd.append("collegeId", uploadForm.collegeId);
      if (uploadForm.eventDate) fd.append("eventDate", uploadForm.eventDate);
      fd.append("isPublished", String(uploadForm.isPublished));

      const res = await fetch("/api/gallery", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Photo upload failed");
        return;
      }
      toast.success("Photo uploaded! It will appear on the public website immediately.");
      setUploadOpen(false);
      load();
    } catch {
      toast.error("Network error while uploading photo.");
    } finally {
      setUploading(false);
    }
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
      if (!res.ok) {
        toast.error(json.error || "Failed to update photo");
        return;
      }
      toast.success("Photo details updated");
      setEditItem(null);
      load();
    } catch {
      toast.error("Network error while updating photo.");
    } finally {
      setSavingEdit(false);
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
      if (!res.ok) {
        toast.error(json.error || "Failed to update visibility");
        return;
      }
      toast.success(
        !item.isPublished
          ? "Photo published on the main website"
          : "Photo hidden from the main website"
      );
      load();
    } catch {
      toast.error("Network error");
    }
  }

  async function handleDelete(item: GalleryItem) {
    if (!confirm(`Delete "${item.title}" permanently?`)) return;
    try {
      const res = await fetch(`/api/gallery/${item.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to delete photo");
        return;
      }
      toast.success("Photo deleted");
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
            Upload college campus photos and event/program photos. Published photos appear live on the main website.
          </p>
        </div>
        {canManage && (
          <Button onClick={openUpload}>
            <ImagePlus className="h-4 w-4" /> Upload Photo
          </Button>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Showing Photos
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{items.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">{publishedCount} published live</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            College Photos
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-700">{collegePhotoCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">Campus, labs &amp; infrastructure</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Program Photos
          </p>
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
                  categoryTab === tab.value
                    ? "bg-blue-700 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Select
            value={collegeFilter}
            onChange={(e) => setCollegeFilter(e.target.value)}
            className="sm:w-64"
          >
            <option value="">All Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No gallery photos yet"
            description="Upload campus photos or event/program highlights to showcase them on the public website."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 p-5">
            {items.map((item) => (
              <div
                key={item.id}
                className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-shadow hover:shadow-md flex flex-col"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                    <Badge
                      variant={item.category === "COLLEGE_PHOTO" ? "info" : "success"}
                    >
                      {item.category === "COLLEGE_PHOTO" ? "College Photo" : "Program Photo"}
                    </Badge>
                    {!item.isPublished && (
                      <Badge variant="warning">Hidden</Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <h3 className="text-sm font-semibold text-slate-900 line-clamp-1">
                    {item.title}
                  </h3>
                  {item.caption && (
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                      {item.caption}
                    </p>
                  )}

                  <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                    {item.college && (
                      <p className="truncate">
                        College: <strong className="text-slate-700">{item.college.name}</strong>
                      </p>
                    )}
                    {item.eventDate && (
                      <p className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(item.eventDate).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    )}
                    <p className="text-slate-400">
                      {(item.sizeBytes / 1024).toFixed(0)} KB
                      {item.uploadedBy ? ` · by ${item.uploadedBy.fullName}` : ""}
                    </p>
                  </div>

                  {canManage && (
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 mt-3">
                      <button
                        type="button"
                        onClick={() => togglePublished(item)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {item.isPublished ? (
                          <>
                            <EyeOff className="h-3 w-3" /> Hide
                          </>
                        ) : (
                          <>
                            <Eye className="h-3 w-3" /> Publish
                          </>
                        )}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Gallery Photo"
        description="JPG, PNG, or WEBP up to 5 MB. Stored securely and served on the public website."
        size="lg"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <label className="flex h-40 w-full sm:w-52 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-center hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer overflow-hidden transition-colors">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="p-4">
                  <Upload className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    Choose Photo *
                  </p>
                  <p className="text-[11px] text-slate-400">JPG / PNG / WEBP (max 5 MB)</p>
                </div>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <div className="flex-1 space-y-3">
              <div>
                <Label htmlFor="gal-title">Photo Title *</Label>
                <Input
                  id="gal-title"
                  placeholder="e.g., Nursing Simulation Lab / Annual Convocation"
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="gal-category">Category *</Label>
                  <Select
                    id="gal-category"
                    value={uploadForm.category}
                    onChange={(e) =>
                      setUploadForm({
                        ...uploadForm,
                        category: e.target.value as "COLLEGE_PHOTO" | "PROGRAM_PHOTO",
                      })
                    }
                  >
                    <option value="COLLEGE_PHOTO">College Photo</option>
                    <option value="PROGRAM_PHOTO">Program Photo</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="gal-date">Event Date (optional)</Label>
                  <Input
                    id="gal-date"
                    type="date"
                    value={uploadForm.eventDate}
                    onChange={(e) => setUploadForm({ ...uploadForm, eventDate: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="gal-college">Linked College (optional)</Label>
                <Select
                  id="gal-college"
                  value={uploadForm.collegeId}
                  onChange={(e) => setUploadForm({ ...uploadForm, collegeId: e.target.value })}
                >
                  <option value="">General / AMKA EduLink</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="gal-caption">Caption / Description (optional)</Label>
            <Textarea
              id="gal-caption"
              rows={2}
              placeholder="Short description shown in the website gallery lightbox..."
              value={uploadForm.caption}
              onChange={(e) => setUploadForm({ ...uploadForm, caption: e.target.value })}
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={uploadForm.isPublished}
              onChange={(e) => setUploadForm({ ...uploadForm, isPublished: e.target.checked })}
              className="h-4 w-4 rounded"
            />
            <span>Publish immediately on the public main website</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={uploading}>
              <Images className="h-4 w-4" />
              {uploading ? "Uploading..." : "Upload Photo"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        title="Edit Photo Details"
        size="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <Label htmlFor="edit-title">Photo Title *</Label>
            <Input
              id="edit-title"
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-category">Category *</Label>
              <Select
                id="edit-category"
                value={editForm.category}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    category: e.target.value as "COLLEGE_PHOTO" | "PROGRAM_PHOTO",
                  })
                }
              >
                <option value="COLLEGE_PHOTO">College Photo</option>
                <option value="PROGRAM_PHOTO">Program Photo</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-date">Event Date</Label>
              <Input
                id="edit-date"
                type="date"
                value={editForm.eventDate}
                onChange={(e) => setEditForm({ ...editForm, eventDate: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="edit-college">Linked College</Label>
            <Select
              id="edit-college"
              value={editForm.collegeId}
              onChange={(e) => setEditForm({ ...editForm, collegeId: e.target.value })}
            >
              <option value="">General / AMKA EduLink</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="edit-caption">Caption</Label>
            <Textarea
              id="edit-caption"
              rows={2}
              value={editForm.caption}
              onChange={(e) => setEditForm({ ...editForm, caption: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={editForm.isPublished}
              onChange={(e) => setEditForm({ ...editForm, isPublished: e.target.checked })}
              className="h-4 w-4 rounded"
            />
            <span>Published on public website</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditItem(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
