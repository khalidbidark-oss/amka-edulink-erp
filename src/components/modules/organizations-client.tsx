"use client";

import * as React from "react";
import { Building2, CheckCircle2, Landmark, Lock, Plus, RefreshCw, Unlock, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";

interface OrgAdminRow {
  id: string;
  fullName: string;
  email: string;
  isActive: boolean;
}

interface OrgRow {
  id: string;
  code: string;
  slug: string;
  name: string;
  legalName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  city: string | null;
  state: string | null;
  isPrimary: boolean;
  status: string;
  counts: { colleges: number; campuses: number; users: number; students: number };
  admins: OrgAdminRow[];
  collegeIds: string[];
}

interface CollegeRef {
  id: string;
  name: string;
  code: string;
  organizationId: string | null;
}

export function OrganizationsClient() {
  const [loading, setLoading] = React.useState(true);
  const [orgs, setOrgs] = React.useState<OrgRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeRef[]>([]);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [adminTarget, setAdminTarget] = React.useState<OrgRow | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Create Org form
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [legalName, setLegalName] = React.useState("");
  const [contactEmail, setContactEmail] = React.useState("");
  const [contactPhone, setContactPhone] = React.useState("");
  const [city, setCity] = React.useState("");
  const [state, setState] = React.useState("");
  const [adminName, setAdminName] = React.useState("");
  const [adminEmail, setAdminEmail] = React.useState("");
  const [adminPassword, setAdminPassword] = React.useState("");

  // Add Org Admin / Assign Colleges
  const [newAdminName, setNewAdminName] = React.useState("");
  const [newAdminEmail, setNewAdminEmail] = React.useState("");
  const [newAdminPassword, setNewAdminPassword] = React.useState("");
  const [selectedCollegeIds, setSelectedCollegeIds] = React.useState<string[]>([]);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/organizations", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load organizations");
      setOrgs(data.organizations ?? []);
      setColleges(data.colleges ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          legalName: legalName || null,
          contactEmail: contactEmail || null,
          contactPhone: contactPhone || null,
          city: city || null,
          state: state || null,
          adminName: adminName || null,
          adminEmail: adminEmail || null,
          adminPassword: adminPassword || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create organization");
      toast.success("Organization created");
      setCreateOpen(false);
      setCode("");
      setName("");
      setLegalName("");
      setContactEmail("");
      setContactPhone("");
      setCity("");
      setState("");
      setAdminName("");
      setAdminEmail("");
      setAdminPassword("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(org: OrgRow) {
    if (org.isPrimary) {
      toast.error("Primary AMKA EduLink organization cannot be suspended.");
      return;
    }
    const nextStatus = org.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    try {
      const res = await fetch(`/api/organizations/${org.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      toast.success(`${org.name} is now ${nextStatus}`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleManageOrgSave(e: React.FormEvent) {
    e.preventDefault();
    if (!adminTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/organizations/${adminTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeIds: selectedCollegeIds,
          ...(newAdminEmail && newAdminPassword
            ? {
                newAdminName: newAdminName || `${adminTarget.name} Admin`,
                newAdminEmail,
                newAdminPassword,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      toast.success("Organization colleges & admin updated");
      setAdminTarget(null);
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPassword("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Organizations (Multi-Tenant Master)</h1>
          <p className="text-sm text-slate-500">
            Manage Platform Organizations, assign Colleges, and issue isolated ORG_ADMIN logins.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-1.5" />
            New Organization
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Organization</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Colleges / Campuses</th>
                <th className="px-4 py-3 font-semibold">Users / Students</th>
                <th className="px-4 py-3 font-semibold">ORG_ADMIN Logins</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Loading organizations...
                  </td>
                </tr>
              ) : orgs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No organizations found.
                  </td>
                </tr>
              ) : (
                orgs.map((org) => (
                  <tr key={org.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Landmark className="h-4 w-4 text-blue-700 shrink-0" />
                        <div>
                          <p className="font-semibold text-slate-900">
                            {org.name}{" "}
                            {org.isPrimary && (
                              <Badge variant="info" className="ml-1">
                                Primary
                              </Badge>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            {org.code} · {org.city || "HQ"}
                            {org.state ? `, ${org.state}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={org.status === "ACTIVE" ? "success" : "danger"}>
                        {org.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-semibold">{org.counts.colleges} Colleges</p>
                      <p className="text-slate-500">{org.counts.campuses} Campuses</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-semibold">{org.counts.students} Students</p>
                      <p className="text-slate-500">{org.counts.users} Users</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {org.admins.length === 0 ? (
                        <span className="text-slate-400">No ORG_ADMIN yet</span>
                      ) : (
                        org.admins.map((a) => (
                          <p key={a.id} className="text-slate-700">
                            {a.fullName} ({a.email})
                          </p>
                        ))
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdminTarget(org);
                            setSelectedCollegeIds(org.collegeIds);
                          }}
                        >
                          <UserPlus className="h-3.5 w-3.5 mr-1" />
                          Colleges &amp; Admin
                        </Button>
                        {!org.isPrimary && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleStatus(org)}
                          >
                            {org.status === "SUSPENDED" ? (
                              <>
                                <Unlock className="h-3.5 w-3.5 mr-1" />
                                Activate
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5 mr-1" />
                                Suspend
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Create Organization Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Organization"
        size="lg"
      >
        <form onSubmit={handleCreateOrg} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Organization Code *</Label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. ORG-STMARY"
                required
              />
            </div>
            <div>
              <Label>Organization Name *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. St. Mary Group of Institutions"
                required
              />
            </div>
            <div>
              <Label>Legal Name</Label>
              <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} />
            </div>
            <div>
              <Label>Contact Email</Label>
              <Input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
            <div>
              <Label>Contact Phone</Label>
              <Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>City</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div>
                <Label>State</Label>
                <Input value={state} onChange={(e) => setState(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Optional Initial ORG_ADMIN Account
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>Admin Name</Label>
                <Input value={adminName} onChange={(e) => setAdminName(e.target.value)} />
              </div>
              <div>
                <Label>Admin Email</Label>
                <Input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                />
              </div>
              <div>
                <Label>Initial Password</Label>
                <Input
                  type="password"
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Organization"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manage Colleges & Add ORG_ADMIN Modal */}
      <Modal
        open={Boolean(adminTarget)}
        onClose={() => setAdminTarget(null)}
        title={`Manage ${adminTarget?.name ?? ""}`}
        size="lg"
      >
        <form onSubmit={handleManageOrgSave} className="space-y-4">
          <div>
            <Label className="mb-2 block">Assign Colleges to this Organization</Label>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
              {colleges.map((c) => {
                const checked = selectedCollegeIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedCollegeIds((prev) =>
                          checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        )
                      }
                    />
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-medium text-slate-800">
                      {c.name} ({c.code})
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-blue-700" />
              Create New ORG_ADMIN Login (Optional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>Full Name</Label>
                <Input
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                />
              </div>
              <div>
                <Label>Password (min 8)</Label>
                <Input
                  type="password"
                  minLength={8}
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdminTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
