"use client";

import * as React from "react";
import { Send, RotateCcw, Settings } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatDateTime } from "@/lib/utils";
import type { WhatsAppEventType } from "@prisma/client";

const EVENTS: WhatsAppEventType[] = [
  "ADMISSION_STATUS",
  "FEE_DUE",
  "PAYMENT_RECEIPT",
  "ATTENDANCE_ALERT",
  "EXAM_SCHEDULE",
  "RESULT_PUBLISHED",
];

interface WaLog {
  id: string;
  recipientPhone: string;
  eventType: WhatsAppEventType;
  templateName: string;
  status: string;
  retryCount: number;
  errorMessage: string | null;
  createdAt: string;
  college: { code: string };
  student: { fullName: string; enrollmentNo: string } | null;
}

export function WhatsAppClient({ canManage }: { canManage: boolean }) {
  const [envMode, setEnvMode] = React.useState("mock");
  const [templates, setTemplates] = React.useState<Array<{ id: string; eventType: string; metaTemplateName: string; sampleBody: string }>>([]);
  const [logs, setLogs] = React.useState<WaLog[]>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; phone: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [cfg, setCfg] = React.useState({ phoneNumberId: "", businessAccountId: "", accessToken: "", isEnabled: true, testMode: true });
  const [sendForm, setSendForm] = React.useState({ studentId: "", recipientPhone: "+91 9800000010", eventType: "FEE_DUE" as WhatsAppEventType, var1: "37500", var2: "15 Jan 2027" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, tRes, lRes] = await Promise.all([
        fetch("/api/whatsapp/settings"),
        fetch("/api/whatsapp/templates"),
        fetch("/api/whatsapp/logs"),
      ]);
      const sJson = await sRes.json();
      if (!sRes.ok) throw new Error(sJson.error || "Failed to load WhatsApp settings");
      setEnvMode(sJson.envMode ?? "mock");
      if (sJson.data?.[0]) {
        setCfg((prev) => ({
          ...prev,
          phoneNumberId: sJson.data[0].phoneNumberId ?? "",
          businessAccountId: sJson.data[0].businessAccountId ?? "",
          isEnabled: sJson.data[0].isEnabled,
          testMode: sJson.data[0].testMode,
        }));
      }
      const tJson = await tRes.json();
      if (tRes.ok) setTemplates(tJson.data ?? []);
      const lJson = await lRes.json();
      if (lRes.ok) setLogs(lJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    load();
    if (canManage) {
      fetch("/api/students?limit=100").then((r) => r.json()).then((j) => setStudents(j.data ?? [])).catch(() => undefined);
    }
  }, [load, canManage]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/whatsapp/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Failed to save settings"); return; }
      toast.success("WhatsApp settings saved (access token encrypted at rest)");
      setSettingsOpen(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function sendTest(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: sendForm.studentId || null,
          recipientPhone: sendForm.recipientPhone,
          eventType: sendForm.eventType,
          variables: [sendForm.var1, sendForm.var2].filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Send blocked or failed"); load(); return; }
      toast.success(json.isMockMode ? "Sent in Mock/Test Mode & logged!" : "Sent via WhatsApp Cloud API!");
      setSendOpen(false);
      load();
    } finally { setSubmitting(false); }
  }

  async function retryLog(logId: string) {
    const res = await fetch("/api/whatsapp/retry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ logId }) });
    const json = await res.json();
    if (!res.ok) { toast.error(json.error || "Retry failed"); return; }
    toast.success("Retry processed");
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">WhatsApp Business Cloud API</h1>
          <p className="mt-1 text-sm text-slate-500">
            College-wise credentials (encrypted at rest), templates, opt-in enforcement, delivery logs &amp; retries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={envMode === "live" ? "success" : "warning"}>Mode: {envMode.toUpperCase()}</Badge>
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setSettingsOpen(true)}><Settings className="h-4 w-4" /> Settings</Button>
              <Button onClick={() => setSendOpen(true)}><Send className="h-4 w-4" /> Send Alert</Button>
            </>
          )}
        </div>
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {templates.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {templates.map((t) => (
            <Card key={t.id} className="p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <Badge variant="info">{t.eventType}</Badge>
                <span className="font-mono text-[10px] text-slate-400">{t.metaTemplateName}</span>
              </div>
              <p className="text-slate-600">{t.sampleBody}</p>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">
          Message Delivery Log
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : logs.length === 0 ? (
          <EmptyState title="No messages logged yet" description="Send an alert above to test opt-in enforcement and logging." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-medium">Time</th>
                  <th className="px-5 py-3 font-medium">Recipient</th>
                  <th className="px-5 py-3 font-medium">Event / Template</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-semibold text-slate-800">{l.student?.fullName ?? "Direct"}</p>
                      <p className="font-mono text-slate-500">{l.recipientPhone}</p>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-medium text-slate-800">{l.eventType}</p>
                      <p className="font-mono text-[10px] text-slate-400">{l.templateName}</p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant={l.status === "SENT" || l.status === "DELIVERED" ? "success" : l.status === "OPTED_OUT" ? "warning" : "danger"}>
                        {l.status}
                      </Badge>
                      {l.errorMessage && <p className="text-[10px] text-red-600 mt-0.5">{l.errorMessage}</p>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canManage && l.status === "FAILED" && l.retryCount < 3 ? (
                        <Button variant="outline" size="sm" onClick={() => retryLog(l.id)}>
                          <RotateCcw className="h-3 w-3" /> Retry ({l.retryCount}/3)
                        </Button>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="College WhatsApp Settings">
        <form onSubmit={saveSettings} className="space-y-4">
          <div><Label>Meta Phone Number ID</Label><Input value={cfg.phoneNumberId} onChange={(e) => setCfg({ ...cfg, phoneNumberId: e.target.value })} /></div>
          <div><Label>Business Account ID</Label><Input value={cfg.businessAccountId} onChange={(e) => setCfg({ ...cfg, businessAccountId: e.target.value })} /></div>
          <div><Label>Permanent Access Token (AES-256 encrypted at rest)</Label><Input type="password" value={cfg.accessToken} onChange={(e) => setCfg({ ...cfg, accessToken: e.target.value })} placeholder="Leave blank to keep existing" /></div>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={cfg.testMode} onChange={(e) => setCfg({ ...cfg, testMode: e.target.checked })} /> Keep in Test / Mock Mode</label>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Save Settings</Button></div>
        </form>
      </Modal>

      <Modal open={sendOpen} onClose={() => setSendOpen(false)} title="Send WhatsApp Alert">
        <form onSubmit={sendTest} className="space-y-4">
          <div>
            <Label>Student (checks opt-in automatically)</Label>
            <Select value={sendForm.studentId} onChange={(e) => { const st = students.find((s) => s.id === e.target.value); setSendForm({ ...sendForm, studentId: e.target.value, recipientPhone: st?.phone ?? sendForm.recipientPhone }); }}>
              <option value="">Direct Phone Number</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.phone})</option>)}
            </Select>
          </div>
          <div><Label>Recipient Phone *</Label><Input value={sendForm.recipientPhone} onChange={(e) => setSendForm({ ...sendForm, recipientPhone: e.target.value })} required /></div>
          <div><Label>Event Type</Label><Select value={sendForm.eventType} onChange={(e) => setSendForm({ ...sendForm, eventType: e.target.value as WhatsAppEventType })}>{EVENTS.map((ev) => <option key={ev} value={ev}>{ev}</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Variable 1</Label><Input value={sendForm.var1} onChange={(e) => setSendForm({ ...sendForm, var1: e.target.value })} /></div>
            <div><Label>Variable 2</Label><Input value={sendForm.var2} onChange={(e) => setSendForm({ ...sendForm, var2: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSendOpen(false)}>Cancel</Button><Button type="submit" disabled={submitting}>Send Notification</Button></div>
        </form>
      </Modal>
    </div>
  );
}
