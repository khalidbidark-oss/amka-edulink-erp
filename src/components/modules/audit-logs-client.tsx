"use client";

import * as React from "react";
import { Search, ShieldCheck } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/inputs";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";
import { formatDateTime } from "@/lib/utils";

interface AuditRow {
  id: string;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  actorEmail: string | null;
  actorRole: string | null;
  ipAddress: string | null;
  createdAt: string;
  college: { id: string; name: string; code: string } | null;
}

export function AuditLogsClient({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [items, setItems] = React.useState<AuditRow[]>([]);
  const [moduleFilter, setModuleFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "15",
        ...(search ? { search } : {}),
        ...(moduleFilter ? { module: moduleFilter } : {}),
      });
      const res = await fetch(`/api/audit-logs?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load audit logs");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading audit logs.");
    } finally {
      setLoading(false);
    }
  }, [page, search, moduleFilter]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Security Audit Logs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isSuperAdmin
              ? "Append-only trail of authentication, college, fee, and permission events across all colleges."
              : "Append-only trail of activity scoped exclusively to your college."}
          </p>
        </div>
        <Badge variant="success">
          <ShieldCheck className="h-3.5 w-3.5 mr-1" /> Immutable Log
        </Badge>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search action, actor email, entity..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-48"
          >
            <option value="">All Modules</option>
            <option value="AUTH">Auth</option>
            <option value="UNIVERSITIES">Universities</option>
            <option value="COLLEGES">Colleges</option>
            <option value="SESSIONS">Sessions</option>
            <option value="COURSES">Courses</option>
            <option value="FEE_STRUCTURES">Fee Structures</option>
            <option value="USERS">Users &amp; Permissions</option>
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No audit entries found"
            description="Sensitive changes and sign-in events will appear here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Timestamp</th>
                  <th className="px-5 py-3 font-medium">Action</th>
                  <th className="px-5 py-3 font-medium">Module</th>
                  <th className="px-5 py-3 font-medium">Actor</th>
                  <th className="px-5 py-3 font-medium">College Scope</th>
                  <th className="px-5 py-3 font-medium">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-900 text-xs">
                      {log.action}
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant="default">{log.module}</Badge>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <p className="text-slate-800">{log.actorEmail ?? "System"}</p>
                      <p className="text-slate-400">{log.actorRole ?? "—"}</p>
                    </td>
                    <td className="px-5 py-3">
                      {log.college ? (
                        <Badge variant="info">{log.college.code}</Badge>
                      ) : (
                        <Badge variant="muted">Global</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs font-mono text-slate-500">
                      {log.ipAddress ?? "—"}
                    </td>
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
    </div>
  );
}
