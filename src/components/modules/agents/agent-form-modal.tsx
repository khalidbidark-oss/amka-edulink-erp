"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import type { AgentRow, CollegeOption } from "./types";

interface AgentFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (created?: { agentCode: string; agencyName: string; email?: string; password?: string; referralUrl?: string; phone?: string }) => void;
  editingAgent: AgentRow | null;
  colleges: CollegeOption[];
  prefillEnquiry?: {
    enquiryId: string;
    fullName: string;
    agencyName: string;
    email: string;
    phone: string;
    city: string;
    state: string;
    interestedCourseIds: string[];
    interestedCourseNames: string[];
  } | null;
}

export function AgentFormModal({
  open,
  onClose,
  onSaved,
  editingAgent,
  colleges,
  prefillEnquiry,
}: AgentFormModalProps) {
  const isEdit = Boolean(editingAgent);
  const [submitting, setSubmitting] = React.useState(false);

  const [agencyName, setAgencyName] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [whatsappPhone, setWhatsappPhone] = React.useState("");
  const [city, setCity] = React.useState("");
  const [state, setState] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [agentCode, setAgentCode] = React.useState("");
  const [scopeMode, setScopeMode] = React.useState<"ALL_COLLEGES" | "SELECTED_COLLEGES">("ALL_COLLEGES");
  const [allowedCollegeIds, setAllowedCollegeIds] = React.useState<string[]>([]);
  const [showInLoginDropdown, setShowInLoginDropdown] = React.useState(true);
  const [status, setStatus] = React.useState<"ACTIVE" | "SUSPENDED" | "INACTIVE">("ACTIVE");

  // KYC & Payout Details (Section 2)
  const [bankName, setBankName] = React.useState("");
  const [accountHolderName, setAccountHolderName] = React.useState("");
  const [bankAccountNo, setBankAccountNo] = React.useState("");
  const [ifscCode, setIfscCode] = React.useState("");
  const [upiId, setUpiId] = React.useState("");
  const [panNumber, setPanNumber] = React.useState("");
  const [tdsApplicable, setTdsApplicable] = React.useState(false);
  const [tdsRatePct, setTdsRatePct] = React.useState("5");
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    if (editingAgent) {
      setAgencyName(editingAgent.agencyName);
      setFullName(editingAgent.user.fullName);
      setEmail(editingAgent.user.email);
      setPhone(editingAgent.user.phone || "");
      setWhatsappPhone(editingAgent.whatsappPhone || editingAgent.user.phone || "");
      setCity(editingAgent.city || "");
      setState(editingAgent.state || "");
      setAddress(editingAgent.address || "");
      setPassword("");
      setAgentCode(editingAgent.agentCode);
      setScopeMode(editingAgent.collegeScopeMode || "ALL_COLLEGES");
      setAllowedCollegeIds(editingAgent.allowedCollegeIds || []);
      setShowInLoginDropdown(editingAgent.user.showInLoginDropdown !== false);
      setStatus(editingAgent.status || "ACTIVE");
      setBankName(editingAgent.bankName || "");
      setAccountHolderName(editingAgent.accountHolderName || "");
      setBankAccountNo(editingAgent.bankAccountNo || "");
      setIfscCode(editingAgent.ifscCode || "");
      setUpiId(editingAgent.upiId || "");
      setPanNumber(editingAgent.panNumber || "");
      setTdsApplicable(Boolean(editingAgent.tdsApplicable));
      setTdsRatePct(String(editingAgent.tdsRatePct || 5));
      setNotes(editingAgent.notes || "");
    } else if (prefillEnquiry) {
      setAgencyName(prefillEnquiry.agencyName);
      setFullName(prefillEnquiry.fullName);
      setEmail(prefillEnquiry.email);
      setPhone(prefillEnquiry.phone);
      setWhatsappPhone(prefillEnquiry.phone);
      setCity(prefillEnquiry.city);
      setState(prefillEnquiry.state);
      setAddress("");
      setPassword("");
      setAgentCode("");
      setScopeMode("ALL_COLLEGES");
      setAllowedCollegeIds([]);
      setShowInLoginDropdown(true);
      setStatus("ACTIVE");
      setBankName("");
      setAccountHolderName("");
      setBankAccountNo("");
      setIfscCode("");
      setUpiId("");
      setPanNumber("");
      setTdsApplicable(false);
      setTdsRatePct("5");
      setNotes("");
    } else {
      setAgencyName("");
      setFullName("");
      setEmail("");
      setPhone("");
      setWhatsappPhone("");
      setCity("");
      setState("");
      setAddress("");
      setPassword("");
      setAgentCode("");
      setScopeMode("ALL_COLLEGES");
      setAllowedCollegeIds([]);
      setShowInLoginDropdown(true);
      setStatus("ACTIVE");
      setBankName("");
      setAccountHolderName("");
      setBankAccountNo("");
      setIfscCode("");
      setUpiId("");
      setPanNumber("");
      setTdsApplicable(false);
      setTdsRatePct("5");
      setNotes("");
    }
  }, [open, editingAgent, prefillEnquiry]);

  function toggleCollege(id: string) {
    setAllowedCollegeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (scopeMode === "SELECTED_COLLEGES" && allowedCollegeIds.length === 0) {
      toast.error("Please tick at least one college for Selected Colleges scope.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        agencyName,
        fullName,
        phone,
        whatsappPhone,
        city,
        state,
        address,
        agentCode: agentCode.trim() || undefined,
        collegeScopeMode: scopeMode,
        allowedCollegeIds: scopeMode === "SELECTED_COLLEGES" ? allowedCollegeIds : [],
        showInLoginDropdown,
        status,
        bankName,
        accountHolderName,
        bankAccountNo,
        ifscCode: ifscCode.toUpperCase(),
        upiId,
        panNumber: panNumber.toUpperCase(),
        tdsApplicable,
        tdsRatePct: tdsApplicable ? Number(tdsRatePct || 0) : 0,
        notes,
        ...(isEdit
          ? {}
          : {
              email,
              password,
              enquiryId: prefillEnquiry?.enquiryId || undefined,
              interestedCourseIds: prefillEnquiry?.interestedCourseIds || [],
              interestedCourseNames: prefillEnquiry?.interestedCourseNames || [],
            }),
      };

      const url = isEdit ? `/api/agents/${editingAgent!.id}` : "/api/agents";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save agent.");
        return;
      }

      toast.success(
        isEdit
          ? `Updated ${agencyName} successfully`
          : `Created Agent ${json.data.agentCode} (${json.data.agencyName})`
      );
      onClose();
      onSaved(
        isEdit
          ? undefined
          : {
              agentCode: json.data.agentCode,
              agencyName: json.data.agencyName,
              email,
              password,
              phone: whatsappPhone || phone,
              referralUrl: json.data.referralUrl,
            }
      );
    } catch {
      toast.error("Network error while saving agent.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isEdit
          ? `Edit Partner Agent — ${editingAgent?.agentCode}`
          : prefillEnquiry
            ? "Approve & Create Agent Login"
            : "Create Partner Agent"
      }
      description="Configure login access, college scope, and optional KYC/bank payout details."
      size="lg"
    >
      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
          <span className="font-semibold">Connected to: AMKA EduLink HQ</span>
          <span className="text-[11px] text-blue-700">Central Partner Onboarding (College assigned per student by AMKA)</span>
        </div>
        {/* Section 1: Login & Scope */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-800">
            1. Login, Territory &amp; College Scope
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Agency Name *</Label>
              <Input value={agencyName} onChange={(e) => setAgencyName(e.target.value)} placeholder="e.g. Global Education Consultancy" required />
            </div>
            <div>
              <Label>Agent Full Name *</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Rajesh Kumar" required />
            </div>
            <div>
              <Label>Email (Login ID) *</Label>
              <Input
                type="email"
                name="agent-login-email"
                autoComplete="new-password"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isEdit}
                required
              />
            </div>
            <div>
              <Label>Phone *</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98XXXXXXXX" required />
            </div>
            <div>
              <Label>WhatsApp Number</Label>
              <Input value={whatsappPhone} onChange={(e) => setWhatsappPhone(e.target.value)} placeholder="Same as phone if blank" />
            </div>
            <div>
              <Label>Agent Code (auto if blank)</Label>
              <Input
                value={agentCode}
                onChange={(e) => setAgentCode(e.target.value.toUpperCase())}
                placeholder="AGT-0002"
                className="font-mono uppercase"
              />
            </div>
            <div>
              <Label>City</Label>
              <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Bidar / Bengaluru" />
            </div>
            <div>
              <Label>State</Label>
              <Input value={state} onChange={(e) => setState(e.target.value)} placeholder="e.g. Karnataka" />
            </div>
            {!isEdit && (
              <div className="sm:col-span-2">
                <Label>Login Password *</Label>
                <Input
                  type="password"
                  name="agent-new-password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 characters (stored encrypted in vault)"
                  required
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <Label>Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Office address (optional)" />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <Label>College Access Scope</Label>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  checked={scopeMode === "ALL_COLLEGES"}
                  onChange={() => setScopeMode("ALL_COLLEGES")}
                />
                All Affiliated Colleges
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  checked={scopeMode === "SELECTED_COLLEGES"}
                  onChange={() => setScopeMode("SELECTED_COLLEGES")}
                />
                Selected Colleges Only
              </label>
            </div>
            {scopeMode === "SELECTED_COLLEGES" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-3">
                {colleges.map((c) => (
                  <label key={c.id} className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowedCollegeIds.includes(c.id)}
                      onChange={() => toggleCollege(c.id)}
                    />
                    <span className="font-semibold text-blue-700">{c.code}</span>
                    <span className="truncate">{c.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showInLoginDropdown}
                onChange={(e) => setShowInLoginDropdown(e.target.checked)}
              />
              Show in Login Dropdown
            </label>
            <div className="flex items-center gap-2">
              <Label className="mb-0">Status:</Label>
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value as "ACTIVE" | "SUSPENDED" | "INACTIVE")}
                className="h-8 w-36 text-xs"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="INACTIVE">INACTIVE</option>
              </Select>
            </div>
          </div>
        </div>

        {/* Section 2: KYC & Payout Details */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
            2. KYC &amp; Bank / UPI Payout Details (Optional)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div><Label>Bank Name</Label><Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. HDFC Bank" /></div>
            <div><Label>Account Holder Name</Label><Input value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} placeholder="Name as per bank" /></div>
            <div><Label>Bank Account No.</Label><Input value={bankAccountNo} onChange={(e) => setBankAccountNo(e.target.value)} placeholder="Account number" className="font-mono" /></div>
            <div><Label>IFSC Code</Label><Input value={ifscCode} onChange={(e) => setIfscCode(e.target.value.toUpperCase())} placeholder="HDFC0001234" className="font-mono uppercase" /></div>
            <div><Label>UPI ID</Label><Input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="agency@upi" /></div>
            <div><Label>PAN Number</Label><Input value={panNumber} onChange={(e) => setPanNumber(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className="font-mono uppercase" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={tdsApplicable}
                onChange={(e) => setTdsApplicable(e.target.checked)}
              />
              TDS Applicable
            </label>
            {tdsApplicable && (
              <div className="flex items-center gap-2">
                <Label className="mb-0 text-xs">TDS %:</Label>
                <Input
                  type="number"
                  step="0.1"
                  min={0}
                  max={50}
                  value={tdsRatePct}
                  onChange={(e) => setTdsRatePct(e.target.value)}
                  className="h-8 w-24 text-xs"
                />
              </div>
            )}
          </div>
          <div>
            <Label>Internal Notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Territory notes, agreement details..." />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving..." : isEdit ? "Save Changes" : prefillEnquiry ? "Approve & Create Login" : "Create Agent"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
