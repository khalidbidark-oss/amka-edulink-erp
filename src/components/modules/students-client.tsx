"use client";

import * as React from "react";
import { Download, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input } from "@/components/ui/inputs";
import {
  EmptyState,
  ErrorAlert,
  PaginationBar,
  TableSkeleton,
} from "@/components/states/states";
import { formatDate } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

interface StudentRow {
  id: string;
  enrollmentNo: string;
  rollNo: string | null;
  fullName: string;
  email: string;
  phone: string;
  aadhaarMasked: string;
  whatsappOptIn: boolean;
  status: string;
  admittedAt: string;
  college: { code: string; name: string };
  course: { code: string; name: string };
  session: { label: string };
  agent: { agentCode: string; agencyName: string } | null;
  consentRecords: Array<{ policyVersion: string; accepted: boolean }>;
  _count: { documents: number };
}

export function StudentsClient({
  role,
  canExport,
}: {
  role: UserRole;
  canExport: boolean;
}) {
  const [items, setItems] = React.useState<StudentRow[]>([]);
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
        limit: "12",
        ...(search ? { search } : {}),
      });
      const res = await fetch(`/api/students?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load students");
        setLoading(false);
        return;
      }
      setItems(json.data);
      setTotal(json.pagination.total);
      setTotalPages(json.pagination.totalPages);
    } catch {
      setError("Network error while loading students.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Enrolled Students
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "AGENT"
              ? "Students enrolled strictly through your own referrals."
              : role === "STUDENT"
                ? "Your official enrollment profile and data-use consent status."
                : "Confirmed students with masked Aadhaar and DPDP consent tracking."}
          </p>
        </div>
        {canExport && (
          <a href="/api/exports/students">
            <Button variant="outline">
              <Download className="h-4 w-4" /> Export Excel
            </Button>
          </a>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        {role !== "STUDENT" && (
          <div className="border-b border-slate-100 p-4">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search enrollment no, name, email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>
          </div>
        )}

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No enrolled students found"
            description="Confirm an approved admission application to generate an enrollment record."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Enrollment / Student</th>
                  <th className="px-5 py-3 font-medium">College / Course</th>
                  <th className="px-5 py-3 font-medium">Aadhaar</th>
                  <th className="px-5 py-3 font-medium">Consent / Agent</th>
                  <th className="px-5 py-3 font-medium">Admitted</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{s.fullName}</p>
                      <p className="text-[11px] font-mono text-blue-700 font-semibold">
                        {s.enrollmentNo}
                      </p>
                      <p className="text-[11px] text-slate-400">{s.email}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="info">{s.college.code}</Badge>
                      <span className="ml-1.5 text-xs font-medium text-slate-700">{s.course.code}</span>
                      <p className="text-[11px] text-slate-400">{s.session.label} · {s._count.documents} docs</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {s.aadhaarMasked}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {s.consentRecords[0]?.accepted ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <ShieldCheck className="h-3.5 w-3.5" /> {s.consentRecords[0].policyVersion}
                        </span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                      {s.agent && (
                        <p className="text-amber-700 text-[11px]">{s.agent.agentCode}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDate(s.admittedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={s.status === "ACTIVE" ? "success" : "muted"}>
                        {s.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Card>
    </div>
  );
}
