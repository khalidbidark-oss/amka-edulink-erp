"use client";

import * as React from "react";
import { Plus, Search, CheckCircle2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";
import { formatDate } from "@/lib/utils";

interface SessionItem {
  id: string;
  collegeId: string;
  label: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isActive: boolean;
  college: { id: string; name: string; code: string };
  _count?: { feeStructures: number };
}

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

export function SessionsClient({
  isSuperAdmin,
  canWrite,
}: {
  isSuperAdmin: boolean;
  canWrite: boolean;
}) {
  const [items, setItems] = React.useState<SessionItem[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    collegeId: "",
    label: "",
    startDate: "",
    endDate: "",
    isCurrent: true,
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        ...(search ? { search } : {}),
        ...(collegeFilter ? { collegeId: collegeFilter } : {}),
      });
      const res = await fetch(`/api/sessions?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load sessions");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading sessions.");
    } finally {
      setLoading(false);
    }
  }, [page, search, collegeFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  React.useEffect(() => {
    if (!isSuperAdmin) return;
    fetch("/api/colleges?all=true")
      .then((r) => r.json())
      .then((j) => setColleges(j.data ?? []))
      .catch(() => undefined);
  }, [isSuperAdmin]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create session");
        setSubmitting(false);
        return;
      }
      toast.success("Academic session created");
      setModalOpen(false);
      load();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function markCurrent(s: SessionItem) {
    const res = await fetch(`/api/sessions/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isCurrent: true }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Failed to update session");
      return;
    }
    toast.success(`${s.label} is now the current session for ${s.college.code}`);
    load();
  }

  async function handleDelete(s: SessionItem) {
    if (!confirm(`Delete session ${s.label} (${s.college.code})?`)) return;
    const res = await fetch(`/api/sessions/${s.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Could not delete session");
      return;
    }
    toast.success("Session deleted");
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Academic Sessions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure admission cycles and mark the active session per college.
          </p>
        </div>
        {canWrite && (
          <Button
            onClick={() => {
              setForm({
                collegeId: colleges[0]?.id ?? "",
                label: "2027-28",
                startDate: "2027-07-01",
                endDate: "2028-06-30",
                isCurrent: false,
              });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Session
          </Button>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search session label (e.g. 2026-27)..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          {isSuperAdmin && (
            <Select
              value={collegeFilter}
              onChange={(e) => {
                setCollegeFilter(e.target.value);
                setPage(1);
              }}
              className="sm:w-56"
            >
              <option value="">All Colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No sessions found"
            description="Create an academic session to link fee structures and admissions."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Session</th>
                  <th className="px-5 py-3 font-medium">College</th>
                  <th className="px-5 py-3 font-medium">Duration</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Fee Plans</th>
                  {canWrite && (
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {s.label}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="info">{s.college.code}</Badge>
                      <span className="ml-2 text-xs text-slate-500">{s.college.name}</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 text-xs">
                      {formatDate(s.startDate)} → {formatDate(s.endDate)}
                    </td>
                    <td className="px-5 py-3.5">
                      {s.isCurrent ? (
                        <Badge variant="success">Current</Badge>
                      ) : (
                        <Badge variant="muted">Archived</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                      {s._count?.feeStructures ?? 0}
                    </td>
                    {canWrite && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {!s.isCurrent && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => markCurrent(s)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Set Current
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(s)}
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
        title="Add Academic Session"
        description="Define a start and end date for an admission cycle."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {isSuperAdmin && (
            <div>
              <Label htmlFor="s-col">College *</Label>
              <Select
                id="s-col"
                value={form.collegeId}
                onChange={(e) => setForm({ ...form, collegeId: e.target.value })}
                required
              >
                <option value="">Select college...</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label htmlFor="s-label">Session Label *</Label>
            <Input
              id="s-label"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder="2026-27"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="s-start">Start Date *</Label>
              <Input
                id="s-start"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="s-end">End Date *</Label>
              <Input
                id="s-end"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="s-cur"
              type="checkbox"
              checked={form.isCurrent}
              onChange={(e) => setForm({ ...form, isCurrent: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            <Label htmlFor="s-cur" className="mb-0">
              Mark as current active session
            </Label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Create Session"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
