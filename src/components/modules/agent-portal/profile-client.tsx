"use client";

import * as React from "react";
import { Copy, Download, MessageCircle, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/inputs";

export function AgentPortalProfileClient() {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [meta, setMeta] = React.useState({
    agentCode: "",
    agencyName: "",
    fullName: "",
    email: "",
    referralUrl: "",
    referralQrDataUrl: "" as string | null,
  });

  const [form, setForm] = React.useState({
    phone: "",
    whatsappPhone: "",
    address: "",
    city: "",
    state: "",
    bankName: "",
    accountHolderName: "",
    bankAccountNo: "",
    ifscCode: "",
    upiId: "",
    panNumber: "",
  });

  React.useEffect(() => {
    fetch("/api/agent-portal/profile", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.data) {
          setMeta({
            agentCode: j.data.agentCode,
            agencyName: j.data.agencyName,
            fullName: j.data.fullName,
            email: j.data.email,
            referralUrl: j.data.referralUrl,
            referralQrDataUrl: j.data.referralQrDataUrl,
          });
          setForm({
            phone: j.data.phone || "",
            whatsappPhone: j.data.whatsappPhone || "",
            address: j.data.address || "",
            city: j.data.city || "",
            state: j.data.state || "",
            bankName: j.data.bankName || "",
            accountHolderName: j.data.accountHolderName || "",
            bankAccountNo: j.data.bankAccountNo || "",
            ifscCode: j.data.ifscCode || "",
            upiId: j.data.upiId || "",
            panNumber: j.data.panNumber || "",
          });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/agent-portal/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not update profile");
        return;
      }
      toast.success("Profile & payout details updated!");
    } finally {
      setSaving(false);
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(meta.referralUrl).then(() => toast.success("Referral link copied!"));
  }

  if (loading) return <p className="text-sm text-slate-500">Loading your profile...</p>;

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          My Profile &amp; Referral Kit
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Share your personal referral link/QR and keep your Bank/UPI payout details updated.
        </p>
      </div>

      {/* Referral Kit Poster Card */}
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          {meta.referralQrDataUrl && (
            <div className="rounded-xl border-2 border-blue-900 bg-white p-3 text-center shrink-0">
              <img src={meta.referralQrDataUrl} alt="Referral QR" className="h-36 w-36" />
              <p className="mt-1 font-mono text-xs font-bold text-blue-900">{meta.agentCode}</p>
            </div>
          )}
          <div className="flex-1 min-w-0 space-y-3">
            <h2 className="text-lg font-bold text-slate-900">{meta.agencyName}</h2>
            <p className="text-xs text-slate-600">{meta.fullName} · {meta.email}</p>
            <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 font-mono text-xs text-blue-900 break-all">
              {meta.referralUrl}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={copyLink}><Copy className="h-3.5 w-3.5" /> Copy Referral Link</Button>
              {meta.referralQrDataUrl && (
                <a
                  href={meta.referralQrDataUrl}
                  download={`AMKA_${meta.agentCode}_QR_Poster.png`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> Download QR Poster
                </a>
              )}
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Apply online for Nursing / Physiotherapy / Allied Health admissions via ${meta.agencyName} (${meta.agentCode}):\n${meta.referralUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Share on WhatsApp
              </a>
            </div>
          </div>
        </div>
      </Card>

      {/* Editable Contact & Payout Details */}
      <Card className="p-6">
        <form onSubmit={handleSave} className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Contact &amp; Payout Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><Label>WhatsApp Phone</Label><Input value={form.whatsappPhone} onChange={(e) => setForm({ ...form, whatsappPhone: e.target.value })} /></div>
            <div><Label>City</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div><Label>State</Label><Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><Label>Bank Name</Label><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></div>
            <div><Label>Account Holder Name</Label><Input value={form.accountHolderName} onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })} /></div>
            <div><Label>Bank Account No.</Label><Input value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} className="font-mono" /></div>
            <div><Label>IFSC Code</Label><Input value={form.ifscCode} onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })} className="font-mono uppercase" /></div>
            <div><Label>UPI ID</Label><Input value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} /></div>
            <div><Label>PAN Number</Label><Input value={form.panNumber} onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })} className="font-mono uppercase" /></div>
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={saving}><Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Profile"}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
