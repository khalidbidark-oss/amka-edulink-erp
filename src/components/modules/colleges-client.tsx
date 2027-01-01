"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, Search, Pencil, Ban, CheckSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { CampusesSectionsManager } from "@/components/modules/campuses-sections-manager";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";

interface College {
  id: string;
  universityId: string;
  name: string;
  code: string;
  address: string | null;
  city: string;
  state: string;
  pincode: string | null;
  contactEmail: string;
  contactPhone: string;
  website: string | null;
  isCentralIntake?: boolean;
  isActive: boolean;
  university: { id: string; name: string; code: string };
  _count?: { courses: number; users: number; sessions: number };
}

interface UniversityOption {
  id: string;
  name: string;
  code: string;
}

export function CollegesClient({ canWrite }: { canWrite: boolean }) {
  const [items, setItems] = React.useState<College[]>([]);
  const [universities, setUniversities] = React.useState<UniversityOption[]>([]);
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<College | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    universityId: "",
    name: "",
    code: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    contactEmail: "",
    contactPhone: "",
    website: "",
    isActive: true,
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const res = await fetch(`/api/colleges?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load colleges");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading colleges.");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (!canWrite) return;
    fetch("/api/universities?all=true")
      .then((r) => r.json())
      .then((j) => setUniversities(j.data ?? []))
      .catch(() => undefined);
  }, [canWrite]);

  function openCreate() {
    setEditing(null);
    setForm({
      universityId: universities[0]?.id ?? "",
      name: "",
      code: "",
      address: "",
      city: "",
      state: "",
      pincode: "",
      contactEmail: "",
      contactPhone: "",
      website: "",
      isActive: true,
    });
    setModalOpen(true);
  }

  function openEdit(c: College) {
    setEditing(c);
    setForm({
      universityId: c.universityId,
      name: c.name,
      code: c.code,
      address: c.address ?? "",
      city: c.city,
      state: c.state,
      pincode: c.pincode ?? "",
      contactEmail: c.contactEmail,
      contactPhone: c.contactPhone,
      website: c.website ?? "",
      isActive: c.isActive,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const url = editing ? `/api/colleges/${editing.id}` : "/api/colleges";
      const res = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save college");
        setSubmitting(false);
        return;
      }
      toast.success(editing ? "College updated" : "College added");
      setModalOpen(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeactivate(c: College) {
    if (!confirm(`Deactivate "${c.name}"? Users of this college will be locked out.`))
      return;
    const res = await fetch(`/api/colleges/${c.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Failed to deactivate");
      return;
    }
    toast.success("College deactivated");
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Colleges
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {canWrite
              ? "Add and manage affiliated colleges. Each college has isolated records."
              : "Your assigned college profile and affiliation details."}
          </p>
        </div>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add College
          </Button>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search college name, code, city..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-40"
          >
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No colleges found"
            description="No college records matched your search or filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">College</th>
                  <th className="px-5 py-3 font-medium">Code</th>
                  <th className="px-5 py-3 font-medium">Affiliated University / Board</th>
                  <th className="px-5 py-3 font-medium">Contact</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Courses</th>
                  {canWrite && (
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-medium text-slate-900">{c.name}</p>
                        {c.isCentralIntake && (
                          <Badge variant="info" className="bg-blue-50 text-blue-800 border-blue-200 text-[10px]">
                            Central Intake HQ
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {c.city}, {c.state}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="info">{c.code}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{c.university.code}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      <p>{c.contactEmail}</p>
                      <p className="text-slate-400">{c.contactPhone}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={c.isActive ? "success" : "danger"}>
                        {c.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                      <Link
                        href={`/courses?tab=assign&collegeId=${c.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                        title="Assign Master Courses to this college"
                      >
                        {c._count?.courses ?? 0} Courses
                      </Link>
                    </td>
                    {canWrite && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link href={`/courses?tab=assign&collegeId=${c.id}`}>
                            <Button variant="outline" size="sm" title="Tick-Mark Assign Courses">
                              <CheckSquare className="h-3.5 w-3.5 text-blue-700" /> Assign Courses
                            </Button>
                          </Link>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEdit(c)}
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4 text-slate-600" />
                          </Button>
                          {c.isActive && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeactivate(c)}
                              title="Deactivate"
                            >
                              <Ban className="h-4 w-4 text-amber-600" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete College (if 0 students/payments)"
                            className="text-red-600 hover:bg-red-50"
                            onClick={async () => {
                              if (!confirm(`Permanently delete "${c.name}"? (Blocked safely if students or payments exist.)`)) return;
                              const r = await fetch(`/api/colleges/${c.id}?hard=1`, { method: "DELETE" });
                              const j = await r.json().catch(() => ({}));
                              if (!r.ok) {
                                toast.error(j.error || "Cannot delete college.");
                                return;
                              }
                              toast.success(j.message || "College deleted.");
                              load();
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          onPageChange={setPage}
        />
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit College" : "Register Affiliated College"}
        description="Every college automatically receives an isolated tenant space."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Label htmlFor="c-uni">Affiliated University / Board *</Label>
              <Select
                id="c-uni"
                value={form.universityId}
                onChange={(e) => setForm({ ...form, universityId: e.target.value })}
                required
              >
                <option value="">Select university / board...</option>
                {universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="c-name">College Name *</Label>
              <Input
                id="c-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="c-code">Unique Code *</Label>
              <Input
                id="c-code"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="AITM"
                required
              />
            </div>
            <div>
              <Label htmlFor="c-email">Contact Email *</Label>
              <Input
                id="c-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="c-phone">Contact Phone *</Label>
              <Input
                id="c-phone"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                placeholder="+91 9830011223"
                required
              />
            </div>
            <div>
              <Label htmlFor="c-city">City *</Label>
              <Input
                id="c-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="c-state">State *</Label>
              <Input
                id="c-state"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="c-pin">Pincode</Label>
              <Input
                id="c-pin"
                value={form.pincode}
                maxLength={6}
                onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "") })}
              />
            </div>
            <div>
              <Label htmlFor="c-web">Website</Label>
              <Input
                id="c-web"
                type="url"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="c-addr">Address</Label>
              <Textarea
                id="c-addr"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                rows={2}
              />
            </div>
            {editing && (
              <div className="sm:col-span-2 flex items-center gap-2">
                <input
                  id="c-active"
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <Label htmlFor="c-active" className="mb-0">
                  College is Active
                </Label>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : editing ? "Save Changes" : "Register College"}
            </Button>
          </div>
        </form>
      </Modal>

      <CampusesSectionsManager colleges={items} canWrite={canWrite} />
    </div>
  );
}
