"use client";

import * as React from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  Edit3,
  KeyRound,
  Lock,
  Palette,
  Plus,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { ModuleChecklistSelector } from "@/components/subscriptions/ModuleChecklistSelector";
import { formatINR } from "@/lib/utils";

interface CollegeRow {
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  location: string | null;
  collegeIsActive: boolean;
  subscriptionId: string | null;
  isRentedClient: boolean;
  planId: string | null;
  planName: string;
  subscriptionStatus: string;
  billingCycle: "MONTHLY" | "QUARTERLY" | "YEARLY";
  rentAmountInr: number;
  startDate: string | null;
  expiryDate: string | null;
  maxStudents: number | null;
  maxStaff: number | null;
  enabledModules: string[];
  activeLogins: number;
  rentBilled: number;
  rentCollected: number;
  rentDue: number;
  suspensionReason: string | null;
  notes: string | null;
}

interface PlanOption {
  id: string;
  planName: string;
  billingCycle: "MONTHLY" | "QUARTERLY" | "YEARLY";
  priceInr: number;
  maxStudents: number | null;
  maxStaff: number | null;
  enabledModules: string[];
}

interface Kpis {
  activeClientColleges: number;
  trialOrExpiring: number;
  suspendedColleges: number;
  totalRentValue: number;
  totalRentCollected: number;
  totalRentPending: number;
}

const STATUS_BADGE: Record<string, "success" | "warning" | "danger" | "default"> = {
  ACTIVE: "success",
  TRIAL: "warning",
  GRACE: "warning",
  SUSPENDED: "danger",
  EXPIRED: "danger",
  UNPROVISIONED: "default",
};

export function ClientCollegesClient() {
  const [loading, setLoading] = React.useState(true);
  const [rows, setRows] = React.useState<CollegeRow[]>([]);
  const [plans, setPlans] = React.useState<PlanOption[]>([]);
  const [kpis, setKpis] = React.useState<Kpis>({
    activeClientColleges: 0,
    trialOrExpiring: 0,
    suspendedColleges: 0,
    totalRentValue: 0,
    totalRentCollected: 0,
    totalRentPending: 0,
  });
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  // Provision / Edit Modal
  const [modalOpen, setModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [collegeId, setCollegeId] = React.useState("");
  const [planId, setPlanId] = React.useState("");
  const [subscriptionStatus, setSubscriptionStatus] = React.useState<
    "ACTIVE" | "TRIAL" | "GRACE" | "SUSPENDED" | "EXPIRED"
  >("ACTIVE");
  const [billingCycle, setBillingCycle] = React.useState<"MONTHLY" | "QUARTERLY" | "YEARLY">(
    "YEARLY"
  );
  const [rentAmountInr, setRentAmountInr] = React.useState("0");
  const [startDate, setStartDate] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("");
  const [maxStudents, setMaxStudents] = React.useState("");
  const [maxStaff, setMaxStaff] = React.useState("");
  const [enabledModules, setEnabledModules] = React.useState<string[]>([]);
  const [suspensionReason, setSuspensionReason] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load subscriptions");
      setRows(data.colleges ?? []);
      setPlans(data.plans ?? []);
      if (data.kpis) setKpis(data.kpis);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load client colleges");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  function openProvisionModal(row?: CollegeRow) {
    if (row) {
      setCollegeId(row.collegeId);
      setPlanId(row.planId ?? "");
      setSubscriptionStatus(
        row.subscriptionStatus === "UNPROVISIONED"
          ? "ACTIVE"
          : (row.subscriptionStatus as "ACTIVE" | "TRIAL" | "GRACE" | "SUSPENDED" | "EXPIRED")
      );
      setBillingCycle(row.billingCycle ?? "YEARLY");
      setRentAmountInr(String(row.rentAmountInr ?? 0));
      setStartDate(row.startDate ?? new Date().toISOString().slice(0, 10));
      setExpiryDate(row.expiryDate ?? "");
      setMaxStudents(row.maxStudents ? String(row.maxStudents) : "");
      setMaxStaff(row.maxStaff ? String(row.maxStaff) : "");
      setEnabledModules(row.enabledModules ?? []);
      setSuspensionReason(row.suspensionReason ?? "");
      setNotes(row.notes ?? "");
    } else {
      const firstUnprovisioned = rows.find((r) => !r.subscriptionId) ?? rows[0];
      setCollegeId(firstUnprovisioned?.collegeId ?? "");
      setPlanId("");
      setSubscriptionStatus("ACTIVE");
      setBillingCycle("YEARLY");
      setRentAmountInr("0");
      setStartDate(new Date().toISOString().slice(0, 10));
      setExpiryDate("");
      setMaxStudents("");
      setMaxStaff("");
      setEnabledModules([]);
      setSuspensionReason("");
      setNotes("");
    }
    setModalOpen(true);
  }

  function handlePlanSelect(selectedPlanId: string) {
    setPlanId(selectedPlanId);
    const p = plans.find((x) => x.id === selectedPlanId);
    if (p) {
      setBillingCycle(p.billingCycle);
      setRentAmountInr(String(p.priceInr));
      setMaxStudents(p.maxStudents ? String(p.maxStudents) : "");
      setMaxStaff(p.maxStaff ? String(p.maxStaff) : "");
      setEnabledModules([...p.enabledModules]);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!collegeId) {
      toast.error("Please select a college.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          planId: planId || null,
          isRentedClient: true,
          subscriptionStatus,
          billingCycle,
          rentAmountInr: Number(rentAmountInr || 0),
          startDate: startDate || null,
          expiryDate: expiryDate || null,
          maxStudents: maxStudents ? Number(maxStudents) : null,
          maxStaff: maxStaff ? Number(maxStaff) : null,
          enabledModules,
          suspensionReason: suspensionReason || null,
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save subscription");
      toast.success("College subscription & module access updated");
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleLock(row: CollegeRow) {
    const nextStatus = row.subscriptionStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    const reason =
      nextStatus === "SUSPENDED"
        ? "Access temporarily suspended by AMKA EduLink HQ."
        : null;
    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: row.collegeId,
          planId: row.planId,
          isRentedClient: true,
          subscriptionStatus: nextStatus,
          billingCycle: row.billingCycle,
          rentAmountInr: row.rentAmountInr,
          startDate: row.startDate,
          expiryDate: row.expiryDate,
          maxStudents: row.maxStudents,
          maxStaff: row.maxStaff,
          enabledModules: row.enabledModules,
          suspensionReason: reason,
          notes: row.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update lock status");
      toast.success(
        nextStatus === "SUSPENDED"
          ? `${row.collegeName} locked`
          : `${row.collegeName} unlocked & active`
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Toggle failed");
    }
  }

  const filtered = rows.filter((r) => {
    if (statusFilter !== "ALL" && r.subscriptionStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.collegeName.toLowerCase().includes(q) ||
        r.collegeCode.toLowerCase().includes(q) ||
        r.planName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Client Colleges &amp; ERP Rental</h1>
          <p className="text-sm text-slate-500">
            Provision rented client colleges, tick exact allowed modules, and control subscription access.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Link href="/colleges">
            <Button variant="outline" size="sm">
              <Building2 className="h-4 w-4 mr-1.5" />
              Manage Colleges
            </Button>
          </Link>
          <Button size="sm" onClick={() => openProvisionModal()}>
            <Plus className="h-4 w-4 mr-1.5" />
            Provision College ERP
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Active Colleges</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{kpis.activeClientColleges}</p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Trial / Expiring</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{kpis.trialOrExpiring}</p>
          </div>
          <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Suspended / Expired</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{kpis.suspendedColleges}</p>
          </div>
          <Lock className="h-5 w-5 text-red-600 shrink-0" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Rent Value</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{formatINR(kpis.totalRentValue)}</p>
          </div>
          <Receipt className="h-5 w-5 text-blue-700 shrink-0" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Rent Collected</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">{formatINR(kpis.totalRentCollected)}</p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Rent Pending</p>
            <p className="text-xl font-bold text-rose-600 mt-1">{formatINR(kpis.totalRentPending)}</p>
          </div>
          <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0" />
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
            <Input
              placeholder="Search college name, code, or plan..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-xs"
            />
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-48"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="TRIAL">Trial</option>
              <option value="GRACE">Grace</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="EXPIRED">Expired</option>
              <option value="UNPROVISIONED">Not Provisioned</option>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link href="/subscriptions/plans" className="text-blue-700 font-semibold hover:underline">
              Plans &amp; Modules →
            </Link>
            <span className="text-slate-300">|</span>
            <Link href="/subscriptions/logins" className="text-blue-700 font-semibold hover:underline">
              College Logins →
            </Link>
            <span className="text-slate-300">|</span>
            <Link href="/subscriptions/invoices" className="text-blue-700 font-semibold hover:underline">
              Rent &amp; Invoices →
            </Link>
          </div>
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">College</th>
                <th className="px-4 py-3 font-semibold">Plan &amp; Cycle</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Modules</th>
                <th className="px-4 py-3 font-semibold">Logins</th>
                <th className="px-4 py-3 font-semibold">Rent / Collected / Due</th>
                <th className="px-4 py-3 font-semibold">Validity</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Loading client college subscriptions...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No colleges match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.collegeId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{row.collegeName}</p>
                      <p className="text-xs text-slate-500">
                        Code: {row.collegeCode}
                        {row.location ? ` · ${row.location}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{row.planName}</p>
                      <p className="text-xs text-slate-500">
                        {formatINR(row.rentAmountInr)} / {row.billingCycle}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_BADGE[row.subscriptionStatus] ?? "default"}>
                        {row.subscriptionStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">
                        {row.enabledModules.length} Modules
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">{row.activeLogins}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs space-y-0.5">
                        <p className="text-slate-700">Billed: {formatINR(row.rentBilled)}</p>
                        <p className="text-emerald-700 font-medium">
                          Paid: {formatINR(row.rentCollected)}
                        </p>
                        {row.rentDue > 0 && (
                          <p className="text-rose-600 font-semibold">
                            Due: {formatINR(row.rentDue)}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p>Start: {row.startDate || "—"}</p>
                      <p>Expiry: {row.expiryDate || "No expiry"}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openProvisionModal(row)}
                          title="Configure Plan & Modules"
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" />
                          Modules
                        </Button>
                        {row.subscriptionId && (
                          <Button
                            size="sm"
                            variant={row.subscriptionStatus === "SUSPENDED" ? "default" : "outline"}
                            onClick={() => handleToggleLock(row)}
                            title={
                              row.subscriptionStatus === "SUSPENDED"
                                ? "Unlock College ERP"
                                : "Lock / Suspend College ERP"
                            }
                          >
                            {row.subscriptionStatus === "SUSPENDED" ? (
                              <>
                                <Unlock className="h-3.5 w-3.5 mr-1" />
                                Unlock
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5 mr-1" />
                                Lock
                              </>
                            )}
                          </Button>
                        )}
                        <Link href="/subscriptions/logins" title="College Logins">
                          <Button size="sm" variant="ghost">
                            <KeyRound className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <Link href="/subscriptions/branding" title="White-Label Branding">
                          <Button size="sm" variant="ghost">
                            <Palette className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Provision / Configure Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Provision Client College & Click-to-Select Modules"
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <Label>Client College *</Label>
              <Select
                value={collegeId}
                onChange={(e) => setCollegeId(e.target.value)}
                required
              >
                <option value="">Select College...</option>
                {rows.map((c) => (
                  <option key={c.collegeId} value={c.collegeId}>
                    {c.collegeName} ({c.collegeCode})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Apply Plan Template (Optional)</Label>
              <Select value={planId} onChange={(e) => handlePlanSelect(e.target.value)}>
                <option value="">Custom Module Selection</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.planName} — {formatINR(p.priceInr)} / {p.billingCycle}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Subscription Status *</Label>
              <Select
                value={subscriptionStatus}
                onChange={(e) =>
                  setSubscriptionStatus(
                    e.target.value as "ACTIVE" | "TRIAL" | "GRACE" | "SUSPENDED" | "EXPIRED"
                  )
                }
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="TRIAL">TRIAL</option>
                <option value="GRACE">GRACE</option>
                <option value="SUSPENDED">SUSPENDED (Locked)</option>
                <option value="EXPIRED">EXPIRED (Locked)</option>
              </Select>
            </div>
            <div>
              <Label>Billing Cycle</Label>
              <Select
                value={billingCycle}
                onChange={(e) =>
                  setBillingCycle(e.target.value as "MONTHLY" | "QUARTERLY" | "YEARLY")
                }
              >
                <option value="MONTHLY">MONTHLY</option>
                <option value="QUARTERLY">QUARTERLY</option>
                <option value="YEARLY">YEARLY</option>
              </Select>
            </div>
            <div>
              <Label>Agreed Rent Amount (INR)</Label>
              <Input
                type="number"
                min="0"
                value={rentAmountInr}
                onChange={(e) => setRentAmountInr(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label>Expiry Date</Label>
                <Input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label>Max Students (blank = unlimited)</Label>
              <Input
                type="number"
                min="1"
                value={maxStudents}
                onChange={(e) => setMaxStudents(e.target.value)}
                placeholder="Unlimited"
              />
            </div>
            <div>
              <Label>Max Staff (blank = unlimited)</Label>
              <Input
                type="number"
                min="1"
                value={maxStaff}
                onChange={(e) => setMaxStaff(e.target.value)}
                placeholder="Unlimited"
              />
            </div>
            {(subscriptionStatus === "SUSPENDED" || subscriptionStatus === "EXPIRED") && (
              <div>
                <Label>Lock / Suspension Reason</Label>
                <Input
                  value={suspensionReason}
                  onChange={(e) => setSuspensionReason(e.target.value)}
                  placeholder="Shown on college lock screen"
                />
              </div>
            )}
          </div>

          <div>
            <Label className="mb-2 block">
              Click-to-Select Enabled Modules (Agent System &amp; AMKA Subscriptions are strictly excluded)
            </Label>
            <ModuleChecklistSelector value={enabledModules} onChange={setEnabledModules} />
          </div>

          <div>
            <Label>Internal Notes</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional agreement notes..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Subscription & Modules"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
