"use client";

import * as React from "react";
import { Copy, KeyRound, MessageCircle, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";

interface CollegeLoginRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: string;
  workTitle: string | null;
  collegeId: string;
  isActive: boolean;
  showInLoginDropdown: boolean;
  lastLoginAt: string | null;
  college: { id: string; name: string; code: string } | null;
}

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

export function LoginsClient() {
  const [loading, setLoading] = React.useState(true);
  const [users, setUsers] = React.useState<CollegeLoginRow[]>([]);
  const [colleges, setColleges] = React.useState<CollegeOption[]>([]);
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");

  // Create Modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [collegeId, setCollegeId] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [role, setRole] = React.useState("COLLEGE_ADMIN");
  const [workTitle, setWorkTitle] = React.useState("");
  const [password, setPassword] = React.useState("");

  // Reset Password Modal
  const [resetTarget, setResetTarget] = React.useState<CollegeLoginRow | null>(null);
  const [resetPwd, setResetPwd] = React.useState("");

  // Latest issued credentials banner
  const [issuedCreds, setIssuedCreds] = React.useState<{
    collegeName: string;
    email: string;
    password: string;
    phone?: string | null;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const url = collegeFilter
        ? `/api/subscriptions/logins?collegeId=${encodeURIComponent(collegeFilter)}`
        : "/api/subscriptions/logins";
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load college logins");
      setUsers(data.users ?? []);
      setColleges(data.colleges ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [collegeFilter]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  function generateRandomPassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#";
    let out = "Amka@";
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/subscriptions/logins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          fullName,
          email,
          phone,
          role,
          workTitle,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create login");
      const col = colleges.find((c) => c.id === collegeId);
      setIssuedCreds({
        collegeName: col?.name ?? "Client College",
        email,
        password,
        phone,
      });
      toast.success("College login created & synced with college subscription modules");
      setCreateOpen(false);
      setFullName("");
      setEmail("");
      setPhone("");
      setWorkTitle("");
      setPassword("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/subscriptions/logins/${resetTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: resetPwd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reset failed");
      setIssuedCreds({
        collegeName: resetTarget.college?.name ?? "Client College",
        email: resetTarget.email,
        password: resetPwd,
        phone: resetTarget.phone,
      });
      toast.success("Password updated");
      setResetTarget(null);
      setResetPwd("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setSaving(false);
    }
  }

  async function toggleUserField(
    user: CollegeLoginRow,
    field: "isActive" | "showInLoginDropdown"
  ) {
    try {
      const res = await fetch(`/api/subscriptions/logins/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: !user[field] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      toast.success("Login updated");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  function copyCreds() {
    if (!issuedCreds) return;
    const text = `AMKA EduLink — ${issuedCreds.collegeName} ERP Login\nURL: ${window.location.origin}/login\nEmail: ${issuedCreds.email}\nPassword: ${issuedCreds.password}`;
    navigator.clipboard.writeText(text);
    toast.success("Credentials copied to clipboard");
  }

  function sendWhatsApp() {
    if (!issuedCreds) return;
    const cleanPhone = (issuedCreds.phone || "").replace(/\D/g, "");
    const text = encodeURIComponent(
      `AMKA EduLink — ${issuedCreds.collegeName} ERP Login\nPortal: ${window.location.origin}/login\nEmail: ${issuedCreds.email}\nPassword: ${issuedCreds.password}`
    );
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  const filtered = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.college?.name ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Client College Logins</h1>
          <p className="text-sm text-slate-500">
            Create strictly college-isolated Admin &amp; Staff credentials synced with subscribed modules.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setCollegeId(collegeFilter || colleges[0]?.id || "");
              setPassword(generateRandomPassword());
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Create College Admin Login
          </Button>
        </div>
      </div>

      {issuedCreds && (
        <Card className="border-emerald-300 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 text-sm">
              <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                Credentials Ready — {issuedCreds.collegeName}
              </p>
              <p className="text-emerald-800">
                Email: <strong>{issuedCreds.email}</strong> · Password:{" "}
                <strong>{issuedCreds.password}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={copyCreds}>
                <Copy className="h-3.5 w-3.5 mr-1" />
                Copy
              </Button>
              <Button size="sm" onClick={sendWhatsApp}>
                <MessageCircle className="h-3.5 w-3.5 mr-1" />
                Share on WhatsApp
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={collegeFilter}
            onChange={(e) => setCollegeFilter(e.target.value)}
            className="w-64"
          >
            <option value="">All Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </Select>
          <Input
            placeholder="Search user name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Assigned College</th>
                <th className="px-4 py-3 font-semibold">Role &amp; Title</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Dropdown</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Loading logins...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No college logins found.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{u.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {u.email}
                        {u.phone ? ` · ${u.phone}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{u.college?.name ?? "—"}</p>
                      <p className="text-xs text-slate-500">{u.college?.code ?? ""}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="info">{u.role}</Badge>
                      {u.workTitle && <p className="text-xs text-slate-500 mt-0.5">{u.workTitle}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.isActive ? "success" : "danger"}>
                        {u.isActive ? "Active" : "Disabled"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleUserField(u, "showInLoginDropdown")}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {u.showInLoginDropdown ? "Visible" : "Hidden"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPwd(generateRandomPassword());
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5 mr-1" />
                          Reset Password
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleUserField(u, "isActive")}
                        >
                          {u.isActive ? "Disable" : "Enable"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Create College Login Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create College Admin / Staff Login"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <Label>College *</Label>
            <Select value={collegeId} onChange={(e) => setCollegeId(e.target.value)} required>
              <option value="">Select College...</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Full Name *</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div>
              <Label>Email *</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <Label>Role *</Label>
              <Select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="COLLEGE_ADMIN">COLLEGE_ADMIN</option>
                <option value="ADMISSION_STAFF">ADMISSION_STAFF</option>
                <option value="ACCOUNTANT">ACCOUNTANT</option>
                <option value="TEACHER_STAFF">TEACHER_STAFF</option>
                <option value="LIBRARIAN">LIBRARIAN</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Work Title (Optional)</Label>
            <Input
              value={workTitle}
              onChange={(e) => setWorkTitle(e.target.value)}
              placeholder="e.g. Principal / Campus Director"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label>Initial Password *</Label>
              <button
                type="button"
                onClick={() => setPassword(generateRandomPassword())}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Generate Strong Password
              </button>
            </div>
            <Input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Login"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password — ${resetTarget?.fullName ?? ""}`}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <Label>New Password *</Label>
              <button
                type="button"
                onClick={() => setResetPwd(generateRandomPassword())}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Generate
              </button>
            </div>
            <Input
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              minLength={8}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
