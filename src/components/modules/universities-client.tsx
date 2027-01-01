"use client";

import * as React from "react";
import { Plus, Search, Pencil, Trash2, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";

interface University {
  id: string;
  name: string;
  code: string;
  city: string | null;
  state: string;
  website: string | null;
  isActive: boolean;
  _count?: { colleges: number; courses: number };
}

export function UniversitiesClient({ canWrite }: { canWrite: boolean }) {
  const [items, setItems] = React.useState<University[]>([]);
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<University | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    code: "",
    city: "",
    state: "",
    website: "",
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        ...(search ? { search } : {}),
      });
      const res = await fetch(`/api/universities?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load universities");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading universities.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ name: "", code: "", city: "", state: "", website: "" });
    setModalOpen(true);
  }

  function openEdit(u: University) {
    setEditing(u);
    setForm({
      name: u.name,
      code: u.code,
      city: u.city ?? "",
      state: u.state,
      website: u.website ?? "",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const url = editing ? `/api/universities/${editing.id}` : "/api/universities";
      const res = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save university / board");
        setSubmitting(false);
        return;
      }
      toast.success(editing ? "University / Board updated" : "University / Board created");
      setModalOpen(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(u: University) {
    if (!confirm(`Delete university / board "${u.name}"?`)) return;
    try {
      const res = await fetch(`/api/universities/${u.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not delete university / board");
        return;
      }
      toast.success("University / Board deleted");
      load();
    } catch {
      toast.error("Network error");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Affiliated Universities / Board
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Regulatory universities and examination boards linked to your consultancy&apos;s partner colleges.
          </p>
        </div>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add University / Board
          </Button>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search university / board name, code, state..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No universities or boards found"
            description="Add an affiliated university / board before registering partner colleges."
            action={
              canWrite ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Add University / Board
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-5 py-3 font-medium">Code</th>
                  <th className="px-5 py-3 font-medium">Location</th>
                  <th className="px-5 py-3 font-medium text-right">Colleges</th>
                  <th className="px-5 py-3 font-medium text-right">Courses</th>
                  {canWrite && (
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{u.name}</p>
                      {u.website && (
                        <a
                          href={u.website}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                        >
                          {u.website} <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="info">{u.code}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {u.city ? `${u.city}, ` : ""}
                      {u.state}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                      {u._count?.colleges ?? 0}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                      {u._count?.courses ?? 0}
                    </td>
                    {canWrite && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEdit(u)}
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4 text-slate-600" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(u)}
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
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
        title={editing ? "Edit University / Board" : "Add Affiliated University / Board"}
        description="Register a university / board code and jurisdiction state."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label htmlFor="u-name">University / Board Name *</Label>
            <Input
              id="u-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Rajiv Gandhi University of Health Sciences"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="u-code">Code *</Label>
              <Input
                id="u-code"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="MAKAUT"
                required
              />
            </div>
            <div>
              <Label htmlFor="u-state">State *</Label>
              <Input
                id="u-state"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                placeholder="West Bengal"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="u-city">City</Label>
              <Input
                id="u-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Kolkata"
              />
            </div>
            <div>
              <Label htmlFor="u-website">Website URL</Label>
              <Input
                id="u-website"
                type="url"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                placeholder="https://example.ac.in"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : editing ? "Save Changes" : "Create University / Board"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
