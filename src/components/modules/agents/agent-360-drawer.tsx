"use client";

import * as React from "react";
import { Copy, Download, ExternalLink, FileDown, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatDate, formatINR } from "@/lib/utils";
import { COMMISSION_STATUS_META } from "./types";

interface Agent360Data {
  id: string;
  agentCode: string;
  agencyName: string;
  referralUrl: string;
  referralQrDataUrl: string | null;
  whatsappPhone: string | null;
  city: string | null;
  state: string | null;
  address: string | null;
  panNumber: string | null;
  bankName: string | null;
  accountHolderName: string | null;
  bankAccountNo: string | null;
  ifscCode: string | null;
  upiId: string | null;
  tdsApplicable: boolean;
  tdsRatePct: number;
  status: string;
  user: { fullName: string; email: string; phone: string | null; showInLoginDropdown: boolean };
  students: Array<{
    id: string;
    enrollmentNo: string;
    fullName: string;
    phone: string;
    status: string;
    college: { code: string; name: string };
    course: { code: string; name: string };
    session: { label: string };
    feeBilled: number;
    feePaid: number;
    feePending: number;
    commission: { status: string; netPayable: number; paid: number; balance: number } | null;
  }>;
  payouts: Array<{
    id: string;
    payoutVoucherNo: string;
    payoutDate: string;
    paymentMode: string;
    referenceUtr: string | null;
    netPaidAmount: number;
    status: string;
    sourceAccount: { name: string };
  }>;
}

export function Agent360Drawer({
  agentId,
  onClose,
}: {
  agentId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = React.useState<Agent360Data | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!agentId) {
      setData(null);
      return;
    }
    setLoading(true);
    fetch(`/api/agents/${agentId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.data) setData(j.data);
        else toast.error(j.error || "Could not load agent profile");
      })
      .catch(() => toast.error("Network error loading profile"))
      .finally(() => setLoading(false));
  }, [agentId]);

  if (!agentId) return null;

  function copyLink() {
    if (!data?.referralUrl) return;
    navigator.clipboard.writeText(data.referralUrl).then(() => {
      toast.success("Referral link copied!");
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              360° Partner Agent Profile
            </p>
            <h2 className="text-lg font-bold text-slate-900">
              {data ? `${data.agencyName} (${data.agentCode})` : "Loading..."}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading || !data ? (
            <p className="text-sm text-slate-500">Loading complete profile...</p>
          ) : (
            <>
              {/* Referral Kit */}
              <div className="flex flex-col sm:flex-row gap-4 items-center rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                {data.referralQrDataUrl && (
                  <img
                    src={data.referralQrDataUrl}
                    alt="Referral QR"
                    className="h-28 w-28 rounded-lg border border-blue-200 bg-white p-1 shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-800">
                    Personal Referral Link &amp; QR Code
                  </p>
                  <p className="rounded-lg bg-white border border-blue-200 px-3 py-1.5 font-mono text-xs text-slate-700 break-all">
                    {data.referralUrl}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={copyLink}>
                      <Copy className="h-3.5 w-3.5" /> Copy Link
                    </Button>
                    <a
                      href={`https://wa.me/${(data.whatsappPhone || data.user.phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(`Your AMKA EduLink Referral Link (${data.agentCode}):\n${data.referralUrl}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Share WhatsApp
                    </a>
                    {data.referralQrDataUrl && (
                      <a
                        href={data.referralQrDataUrl}
                        download={`AMKA_${data.agentCode}_QR.png`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" /> QR PNG
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Contact & KYC Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 text-xs">
                  <p className="font-bold uppercase text-slate-500 mb-2">Contact &amp; Login</p>
                  <p><span className="text-slate-500">Agent Name:</span> <strong>{data.user.fullName}</strong></p>
                  <p><span className="text-slate-500">Email:</span> {data.user.email}</p>
                  <p><span className="text-slate-500">Phone:</span> {data.user.phone || "—"}</p>
                  <p><span className="text-slate-500">Location:</span> {[data.city, data.state].filter(Boolean).join(", ") || "—"}</p>
                  <p><span className="text-slate-500">Login Dropdown:</span> {data.user.showInLoginDropdown ? "Visible" : "Hidden"}</p>
                  <p><span className="text-slate-500">Status:</span> <Badge variant={data.status === "ACTIVE" ? "success" : "danger"}>{data.status}</Badge></p>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 text-xs">
                  <p className="font-bold uppercase text-slate-500 mb-2">Bank / UPI / KYC</p>
                  <p><span className="text-slate-500">Bank:</span> {data.bankName || "—"}</p>
                  <p><span className="text-slate-500">Holder:</span> {data.accountHolderName || "—"}</p>
                  <p><span className="text-slate-500">Account No:</span> <span className="font-mono">{data.bankAccountNo || "—"}</span></p>
                  <p><span className="text-slate-500">IFSC:</span> <span className="font-mono">{data.ifscCode || "—"}</span></p>
                  <p><span className="text-slate-500">UPI:</span> {data.upiId || "—"}</p>
                  <p><span className="text-slate-500">PAN / TDS:</span> {data.panNumber || "—"} {data.tdsApplicable ? `(TDS ${data.tdsRatePct}%)` : "(No TDS)"}</p>
                </div>
              </div>

              {/* Referred Students */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Referred Students ({data.students.length})
                </h3>
                {data.students.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    No confirmed students referred by this agent yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2">Student</th>
                          <th className="px-3 py-2">Course</th>
                          <th className="px-3 py-2 text-right">Paid / Due</th>
                          <th className="px-3 py-2">Commission</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.students.map((st) => (
                          <tr key={st.id}>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-slate-900">{st.fullName}</p>
                              <p className="font-mono text-[10px] text-slate-500">{st.enrollmentNo}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="text-slate-800">{st.course.name}</p>
                              <p className="text-[10px] text-slate-500">{st.college.code} · {st.session.label}</p>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              <p className="font-semibold text-emerald-700">{formatINR(st.feePaid)}</p>
                              <p className="text-[10px] text-amber-700">Due: {formatINR(st.feePending)}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              {st.commission ? (
                                <div>
                                  <Badge variant={COMMISSION_STATUS_META[st.commission.status]?.variant ?? "default"}>
                                    {COMMISSION_STATUS_META[st.commission.status]?.label ?? st.commission.status}
                                  </Badge>
                                  <p className="mt-0.5 text-[10px] font-semibold text-slate-700">
                                    {formatINR(st.commission.netPayable)}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-slate-400">No rule</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Payout History */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Disbursed Payout History ({data.payouts.length})
                </h3>
                {data.payouts.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    No payouts disbursed yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.payouts.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs">
                        <div>
                          <p className="font-bold text-slate-900">
                            {p.payoutVoucherNo} · <span className="text-emerald-700">{formatINR(p.netPaidAmount)}</span>
                          </p>
                          <p className="text-slate-500">
                            {formatDate(p.payoutDate)} · {p.paymentMode.replace(/_/g, " ")} · {p.sourceAccount.name}
                            {p.referenceUtr ? ` · Ref: ${p.referenceUtr}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={p.status === "REVERSED" ? "danger" : "success"}>{p.status}</Badge>
                          <a
                            href={`/api/pdf/agent-payouts/${p.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                          >
                            <FileDown className="h-3 w-3" /> PDF <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
