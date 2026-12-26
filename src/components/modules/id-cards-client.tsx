"use client";

import * as React from "react";
import { Plus, Printer, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDate } from "@/lib/utils";
import type { IdCardHolderType } from "@prisma/client";

interface IdCardRow {
  id: string;
  cardNo: string;
  holderType: IdCardHolderType;
  validUntil: string;
  college: { code: string };
  student: { fullName: string; enrollmentNo: string; course: { code: string } } | null;
  staff: { fullName: string; employeeCode: string; designation: string } | null;
}

export function IdCardsClient({ canManage }: { canManage: boolean }) {
  const [cards, setCards] = React.useState<IdCardRow[]>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string }>>([]);
  const [staff, setStaff] = React.useState<Array<{ id: string; fullName: string; employeeCode: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [holderType, setHolderType] = React.useState<IdCardHolderType>("STUDENT");
  const [holderId, setHolderId] = React.useState("");
  const [validUntil, setValidUntil] = React.useState("2029-06-30");
  const [submitting, setSubmitting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/id-cards");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load ID cards");
      setCards(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    if (canManage) {
      fetch("/api/students?limit=100").then((r) => r.json()).then((j) => setStudents(j.data ?? [])).catch(() => undefined);
      fetch("/api/academics/staff").then((r) => r.json()).then((j) => setStaff(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canManage]);

  async function issueCard(e: React.FormEvent) {
    e.preventDefault();
    if (!holderId) { toast.error("Select a student or staff member."); return; }
    setSubmitting(true);
    try {
      const res = await fetch("/api/id-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ holderType, holderIds: [holderId], validUntil }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Could not issue ID card"); return; }
      toast.success(`Issued ${json.count} QR ID card(s)`);
      setModalOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">QR ID Cards</h1>
          <p className="mt-1 text-sm text-slate-500">
            Auto-generated student &amp; staff ID cards with scannable QR codes and bulk A4 PDF printing.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <a href="/api/pdf/id-cards/bulk" target="_blank" rel="noreferrer">
              <Button variant="outline"><Printer className="h-4 w-4" /> Bulk Print PDF</Button>
            </a>
            <Button onClick={() => { setHolderId(students[0]?.id ?? ""); setHolderType("STUDENT"); setModalOpen(true); }}>
              <Plus className="h-4 w-4" /> Issue ID Card
            </Button>
          </div>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <Card>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : cards.length === 0 ? (
          <EmptyState title="No ID cards issued" description="Issue QR ID cards for enrolled students or staff members." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Card No</th>
                  <th className="px-5 py-3 font-medium">Holder</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Valid Until</th>
                  <th className="px-5 py-3 font-medium text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cards.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-blue-700">
                      <span className="inline-flex items-center gap-1.5"><QrCode className="h-3.5 w-3.5" /> {c.cardNo}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{c.student?.fullName ?? c.staff?.fullName}</p>
                      <p className="text-xs text-slate-500">{c.student?.enrollmentNo ?? c.staff?.employeeCode} · {c.college.code}</p>
                    </td>
                    <td className="px-5 py-3.5"><Badge variant={c.holderType === "STUDENT" ? "info" : "warning"}>{c.holderType}</Badge></td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{formatDate(c.validUntil)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <a href={`/api/pdf/id-cards/${c.id}`} target="_blank" rel="noreferrer">
                        <Button variant="outline" size="sm"><Printer className="h-3.5 w-3.5" /> Print PDF</Button>
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Issue QR ID Card">
        <form onSubmit={issueCard} className="space-y-4">
          <div>
            <Label>Holder Type</Label>
            <Select value={holderType} onChange={(e) => { const next = e.target.value as IdCardHolderType; setHolderType(next); setHolderId(next === "STUDENT" ? students[0]?.id ?? "" : staff[0]?.id ?? ""); }}>
              <option value="STUDENT">Student</option>
              <option value="STAFF">Staff / Faculty</option>
            </Select>
          </div>
          <div>
            <Label>Select Person *</Label>
            <Select value={holderId} onChange={(e) => setHolderId(e.target.value)} required>
              <option value="">Choose...</option>
              {(holderType === "STUDENT" ? students : staff).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({("enrollmentNo" in p ? p.enrollmentNo : p.employeeCode)})
                </option>
              ))}
            </Select>
          </div>
          <div><Label>Valid Until *</Label><Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} required /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? "Issuing..." : "Generate QR ID"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
