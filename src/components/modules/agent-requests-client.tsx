"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Eye,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";

interface AgentRequestRow {
  id: string;
  referenceNo: string;
  fullName: string;
  agencyName: string;
  phone: string;
  email: string;
  cityState: string;
  courseNames: string[];
  experienceIntake: string | null;
  notes: string | null;
  status: string;
  source: string;
  approvedAgentId: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

function generateInitialPassword(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `Amka@${num}`;
}

export function AgentRequestsClient({
  isSuperAdmin,
  canManage,
}: {
  isSuperAdmin: boolean;
  canManage: boolean;
}) {
  const [loading, setLoading] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState<"PENDING" | "APPROVED" | "REJECTED" | "ALL">("PENDING");
  const [search, setSearch] = React.useState("");
  const [summary, setSummary] = React.useState({
    pending: 0,
    approved: 0,
    rejected: 0,
    total: 0,
  });
  const [requests, setRequests] = React.useState<AgentRequestRow[]>([]);

  const [detailRow, setDetailRow] = React.useState<AgentRequestRow | null>(null);
  const [approveTarget, setApproveTarget] = React.useState<AgentRequestRow | null>(null);
  const [approvePwd, setApprovePwd] = React.useState("");
  const [approving, setApproving] = React.useState(false);

  const [approvedCreds, setApprovedCreds] = React.useState<{
    agentCode: string;
    agencyName: string;
    email: string;
    phone: string;
    password: string;
  } | null>(null);

  const [rejectTarget, setRejectTarget] = React.useState<AgentRequestRow | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [rejecting, setRejecting] = React.useState(false);

  const loadRequests = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/agents/requests?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const j = await res.json();
        setSummary(j.summary ?? { pending: 0, approved: 0, rejected: 0, total: 0 });
        setRequests(j.requests ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  React.useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  function copyJoinLink() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/#agent-register`
        : "https://amka-edulink-erp.vercel.app/#agent-register";
    navigator.clipboard.writeText(url).then(
      () => toast.success("Public Become-an-Agent link copied!"),
      () => toast.error("Unable to copy link")
    );
  }

  async function handleApprove(e: React.FormEvent) {
    e.preventDefault();
    if (!approveTarget) return;
    setApproving(true);
    try {
      const res = await fetch(`/api/approvals/agents/${approveTarget.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: approveTarget.fullName,
          agencyName: approveTarget.agencyName,
          phone: approveTarget.phone,
          email: approveTarget.email,
          password: approvePwd,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Approval failed.");
        return;
      }
      toast.success("Agent approved & login created!");
      setApprovedCreds({
        agentCode: json.agentCode || json.data?.agentCode || "AGT-NEW",
        agencyName: approveTarget.agencyName,
        email: approveTarget.email,
        phone: approveTarget.phone,
        password: approvePwd,
      });
      setApproveTarget(null);
      await loadRequests();
    } finally {
      setApproving(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget || !rejectReason.trim()) return;
    setRejecting(true);
    try {
      const res = await fetch(`/api/approvals/agents/${rejectTarget.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Rejection failed.");
        return;
      }
      toast.success("Agent request rejected.");
      setRejectTarget(null);
      setRejectReason("");
      await loadRequests();
    } finally {
      setRejecting(false);
    }
  }

  async function handleDelete(row: AgentRequestRow) {
    if (!confirm(`Delete agent request ${row.referenceNo} (${row.agencyName})?`)) return;
    const res = await fetch(`/api/agents/requests/${row.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Agent request deleted.");
      await loadRequests();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || "Delete failed.");
    }
  }

  const loginUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/agent-login`
      : "https://amka-edulink-erp.vercel.app/agent-login";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Agent Requests</h1>
          <p className="text-sm text-slate-500">
            Central inbox for all incoming agent partnership applications from Public Website &amp; referral join links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={copyJoinLink}>
            <Copy className="h-4 w-4 mr-1.5" /> Copy Public &quot;Become an Agent&quot; Link
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadRequests()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-xs font-medium text-amber-800">Pending Requests</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{summary.pending}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs font-medium text-emerald-800">Approved Agents</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{summary.approved}</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
          <p className="text-xs font-medium text-red-800">Rejected Requests</p>
          <p className="mt-1 text-2xl font-bold text-red-700">{summary.rejected}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Applications</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["PENDING", "APPROVED", "REJECTED", "ALL"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === st
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {st === "PENDING"
                ? `Pending (${summary.pending})`
                : st === "APPROVED"
                  ? `Approved (${summary.approved})`
                  : st === "REJECTED"
                    ? `Rejected (${summary.rejected})`
                    : `All (${summary.total})`}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agency, name, phone, email, city..."
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Requests Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Submitted (IST)</th>
                <th className="px-4 py-3 text-left">Agency &amp; Applicant</th>
                <th className="px-4 py-3 text-left">Phone &amp; Email</th>
                <th className="px-4 py-3 text-left">City / State</th>
                <th className="px-4 py-3 text-left">Source</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No agent requests found for the selected filter.
                  </td>
                </tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      <p className="font-mono font-bold text-blue-700">{r.referenceNo}</p>
                      <p className="text-[11px]">
                        {new Date(r.createdAt).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{r.agencyName}</p>
                      <p className="text-slate-600">{r.fullName}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{r.phone}</p>
                      <p className="text-slate-500">{r.email}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.cityState}</td>
                    <td className="px-4 py-3">
                      <Badge variant="info">{r.source}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          r.status === "APPROVED"
                            ? "success"
                            : r.status === "REJECTED"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <Button size="sm" variant="outline" onClick={() => setDetailRow(r)}>
                        <Eye className="h-3.5 w-3.5 mr-1" /> Details
                      </Button>
                      {canManage && (r.status === "PENDING" || r.status === "CONTACTED") && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => {
                              setApproveTarget(r);
                              setApprovePwd(generateInitialPassword());
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => {
                              setRejectTarget(r);
                              setRejectReason("");
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                      {isSuperAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() => void handleDelete(r)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Details Modal */}
      <Modal
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title={`Agent Application — ${detailRow?.referenceNo}`}
      >
        {detailRow && (
          <div className="space-y-3 text-xs">
            <p><strong>Agency Name:</strong> {detailRow.agencyName}</p>
            <p><strong>Applicant Name:</strong> {detailRow.fullName}</p>
            <p><strong>Phone:</strong> {detailRow.phone}</p>
            <p><strong>Email:</strong> {detailRow.email}</p>
            <p><strong>City / State:</strong> {detailRow.cityState}</p>
            <p><strong>Interested Courses:</strong> {detailRow.courseNames.join(", ") || "—"}</p>
            <p><strong>Experience / Expected Intake:</strong> {detailRow.experienceIntake || "—"}</p>
            <p><strong>Notes:</strong> {detailRow.notes || "—"}</p>
            {detailRow.rejectionReason && (
              <p className="text-red-700"><strong>Rejection Reason:</strong> {detailRow.rejectionReason}</p>
            )}
          </div>
        )}
      </Modal>

      {/* Approve & Create Agent Login Modal */}
      <Modal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title={`Approve & Create Agent Login — ${approveTarget?.agencyName}`}
      >
        <form onSubmit={handleApprove} className="space-y-4 text-xs">
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900">
            Creates an active <strong>AMKA EduLink HQ</strong> Partner Agent account (auto-assigns{" "}
            <strong>AGT-XXXX</strong>) and stores the initial password in the encrypted vault.
          </p>
          <div>
            <Label>Initial Password *</Label>
            <Input
              required
              minLength={8}
              value={approvePwd}
              onChange={(e) => setApprovePwd(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setApproveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={approving}>
              {approving ? "Approving..." : "Approve & Create Agent Login"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Approved Credentials Success Modal */}
      <Modal
        open={Boolean(approvedCreds)}
        onClose={() => setApprovedCreds(null)}
        title="Agent Login Created Successfully"
      >
        {approvedCreds && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1.5">
              <p><strong>Agency:</strong> {approvedCreds.agencyName} ({approvedCreds.agentCode})</p>
              <p><strong>Login URL:</strong> <span className="font-mono">{loginUrl}</span></p>
              <p><strong>Agent Code:</strong> <span className="font-mono">{approvedCreds.agentCode}</span></p>
              <p><strong>Email:</strong> {approvedCreds.email}</p>
              <p><strong>Password:</strong> <span className="font-mono">{approvedCreds.password}</span></p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const text = `Welcome to AMKA EduLink Partner Portal!\nLogin: ${loginUrl}\nAgent Code: ${approvedCreds.agentCode}\nEmail: ${approvedCreds.email}\nPassword: ${approvedCreds.password}`;
                  navigator.clipboard.writeText(text);
                  toast.success("Login credentials copied!");
                }}
              >
                <Copy className="h-3.5 w-3.5 mr-1" /> Copy Login Details
              </Button>
              <a
                href={`https://wa.me/${approvedCreds.phone.replace(/\D/g, "")}?text=${encodeURIComponent(
                  `Welcome to AMKA EduLink Partner Portal!\nLogin URL: ${loginUrl}\nAgent Code: ${approvedCreds.agentCode}\nEmail: ${approvedCreds.email}\nPassword: ${approvedCreds.password}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Send on WhatsApp
              </a>
              <Link
                href="/agents/fixed-rates"
                className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
              >
                Set Fixed Rates &amp; MoU <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject Application — ${rejectTarget?.referenceNo}`}
      >
        <form onSubmit={handleReject} className="space-y-4 text-xs">
          <div>
            <Label>Rejection Reason *</Label>
            <Input
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason for rejecting this partner application..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-red-600 hover:bg-red-700" disabled={rejecting}>
              {rejecting ? "Rejecting..." : "Confirm Reject"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
