"use client";

import * as React from "react";
import { Edit3, Layers, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { ModuleChecklistSelector } from "@/components/subscriptions/ModuleChecklistSelector";
import { formatINR } from "@/lib/utils";

interface PlanItem {
  id: string;
  planName: string;
  billingCycle: "MONTHLY" | "QUARTERLY" | "YEARLY";
  priceInr: number;
  maxStudents: number | null;
  maxStaff: number | null;
  enabledModules: string[];
  description: string | null;
  isActive: boolean;
}

export function PlansClient() {
  const [loading, setLoading] = React.useState(true);
  const [plans, setPlans] = React.useState<PlanItem[]>([]);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [planName, setPlanName] = React.useState("");
  const [billingCycle, setBillingCycle] = React.useState<"MONTHLY" | "QUARTERLY" | "YEARLY">(
    "YEARLY"
  );
  const [priceInr, setPriceInr] = React.useState("0");
  const [maxStudents, setMaxStudents] = React.useState("");
  const [maxStaff, setMaxStaff] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [enabledModules, setEnabledModules] = React.useState<string[]>([]);

  const loadPlans = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/subscriptions/plans", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load plans");
      setPlans(data.plans ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  function openModal(plan?: PlanItem) {
    if (plan) {
      setEditingId(plan.id);
      setPlanName(plan.planName);
      setBillingCycle(plan.billingCycle);
      setPriceInr(String(plan.priceInr));
      setMaxStudents(plan.maxStudents ? String(plan.maxStudents) : "");
      setMaxStaff(plan.maxStaff ? String(plan.maxStaff) : "");
      setDescription(plan.description ?? "");
      setEnabledModules([...plan.enabledModules]);
    } else {
      setEditingId(null);
      setPlanName("");
      setBillingCycle("YEARLY");
      setPriceInr("25000");
      setMaxStudents("");
      setMaxStaff("");
      setDescription("");
      setEnabledModules([]);
    }
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingId
        ? `/api/subscriptions/plans/${editingId}`
        : "/api/subscriptions/plans";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planName,
          billingCycle,
          priceInr: Number(priceInr || 0),
          maxStudents: maxStudents ? Number(maxStudents) : null,
          maxStaff: maxStaff ? Number(maxStaff) : null,
          description: description || null,
          enabledModules,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save plan");
      toast.success(editingId ? "Plan updated" : "Plan created");
      setModalOpen(false);
      await loadPlans();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(plan: PlanItem) {
    try {
      const res = await fetch(`/api/subscriptions/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !plan.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update");
      toast.success(plan.isActive ? "Plan deactivated" : "Plan activated");
      await loadPlans();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleDelete(plan: PlanItem) {
    if (!confirm(`Delete plan "${plan.planName}"?`)) return;
    try {
      const res = await fetch(`/api/subscriptions/plans/${plan.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      toast.success("Plan deleted");
      await loadPlans();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ERP Rental Plans &amp; Modules</h1>
          <p className="text-sm text-slate-500">
            Create reusable subscription packages with Click-to-Select module templates.
          </p>
        </div>
        <Button size="sm" onClick={() => openModal()}>
          <Plus className="h-4 w-4 mr-1.5" />
          Create Rent Plan
        </Button>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-slate-500">Loading plans...</Card>
      ) : plans.length === 0 ? (
        <Card className="p-8 text-center text-slate-500">No subscription plans found.</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {plans.map((plan) => (
            <Card key={plan.id} className="p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{plan.planName}</h3>
                    <p className="text-xs text-slate-500">{plan.description || "Custom ERP plan"}</p>
                  </div>
                  <Badge variant={plan.isActive ? "success" : "default"}>
                    {plan.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-100 p-3">
                  <p className="text-2xl font-extrabold text-blue-900">
                    {formatINR(plan.priceInr)}
                    <span className="text-xs font-medium text-slate-500">
                      {" "}
                      / {plan.billingCycle}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Max Students: {plan.maxStudents ?? "Unlimited"} · Max Staff:{" "}
                    {plan.maxStaff ?? "Unlimited"}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
                  <Layers className="h-4 w-4" />
                  <span>{plan.enabledModules.length} Modules Included</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <Button size="sm" variant="outline" onClick={() => openModal(plan)}>
                  <Edit3 className="h-3.5 w-3.5 mr-1" />
                  Edit Modules
                </Button>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleToggleActive(plan)}
                  >
                    {plan.isActive ? "Disable" : "Enable"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDelete(plan)}
                    className="text-red-600 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit Rental Plan" : "Create Rental Plan"}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <Label>Plan Name *</Label>
              <Input
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                required
                placeholder="e.g. Standard College ERP"
              />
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
              <Label>Price (INR) *</Label>
              <Input
                type="number"
                min="0"
                value={priceInr}
                onChange={(e) => setPriceInr(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Max Students</Label>
              <Input
                type="number"
                min="1"
                value={maxStudents}
                onChange={(e) => setMaxStudents(e.target.value)}
                placeholder="Unlimited"
              />
            </div>
            <div>
              <Label>Max Staff</Label>
              <Input
                type="number"
                min="1"
                value={maxStaff}
                onChange={(e) => setMaxStaff(e.target.value)}
                placeholder="Unlimited"
              />
            </div>
            <div>
              <Label>Description</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary..."
              />
            </div>
          </div>

          <div>
            <Label className="mb-2 block">Included Modules</Label>
            <ModuleChecklistSelector value={enabledModules} onChange={setEnabledModules} />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save Plan" : "Create Plan"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
