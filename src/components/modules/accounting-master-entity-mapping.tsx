"use client";

import * as React from "react";
import { Building2, Handshake, Plus, RefreshCw, Save, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Select } from "@/components/ui/inputs";
import { cn, formatINR } from "@/lib/utils";

export function EntityMappingPanel({ onCreatedLedger }: { onCreatedLedger?: () => void }) {
  const [subTab, setSubTab] = React.useState<"colleges" | "agents">("colleges");
  const [loading, setLoading] = React.useState(true);
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [colleges, setColleges] = React.useState<any[]>([]);
  const [agents, setAgents] = React.useState<any[]>([]);
  const [costCentres, setCostCentres] = React.useState<any[]>([]);
  const [accountBooks, setAccountBooks] = React.useState<any[]>([]);
  const [ledgers, setLedgers] = React.useState<any[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/accounting-master/entity-mappings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to load entity mappings");
      setColleges(json.colleges || []);
      setAgents(json.agents || []);
      setCostCentres(json.costCentres || []);
      setAccountBooks(json.accountBooks || []);
      setLedgers(json.ledgers || []);
    } catch (e: any) {
      toast.error(e?.message || "Failed to load Colleges & Agents Mapping");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function saveCollege(c: any) {
    setSavingId(c.id);
    try {
      const res = await fetch("/api/v1/accounting-master/entity-mappings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_MAPPING",
          entityType: "COLLEGE",
          entityId: c.id,
          ...c.mapping,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Save failed");
      toast.success(`Saved mapping for ${c.name}`);
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Save failed");
    } finally {
      setSavingId(null);
    }
  }

  async function saveAgent(a: any) {
    setSavingId(a.id);
    try {
      const res = await fetch("/api/v1/accounting-master/entity-mappings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_MAPPING",
          entityType: "AGENT",
          entityId: a.id,
          ...a.mapping,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Save failed");
      toast.success(`Saved Ledger 2 mapping for ${a.agencyName}`);
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Save failed");
    } finally {
      setSavingId(null);
    }
  }

  async function autoCreate(
    action: "AUTO_CREATE_COST_CENTRE" | "AUTO_CREATE_SUB_LEDGER",
    entityType: "COLLEGE" | "AGENT",
    entityId: string
  ) {
    setSavingId(entityId);
    try {
      const res = await fetch("/api/v1/accounting-master/entity-mappings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          entityType,
          entityId,
          purpose: entityType === "COLLEGE" ? "COLLEGE_PAYOUT" : "AGENT_SETTLEMENT",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Auto-create failed");
      toast.success(
        action === "AUTO_CREATE_COST_CENTRE"
          ? "Cost Centre created & linked."
          : "Sub-Ledger created & linked."
      );
      await load();
      onCreatedLedger?.();
    } catch (e: any) {
      toast.error(e?.message || "Auto-create failed");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab("colleges")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer",
              subTab === "colleges"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            )}
          >
            <Building2 className="h-3.5 w-3.5" /> Colleges Mapping ({colleges.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("agents")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer",
              subTab === "agents"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            )}
          >
            <Handshake className="h-3.5 w-3.5" /> Agents Mapping — Ledger 2 ({agents.length})
          </button>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      {subTab === "colleges" && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b text-slate-500 uppercase">
              <tr>
                <th className="px-3 py-2.5">College</th>
                <th className="px-3 py-2.5">Cost Centre</th>
                <th className="px-3 py-2.5">Default Cash/Bank</th>
                <th className="px-3 py-2.5">Ledger 3 Payout A/C</th>
                <th className="px-3 py-2.5">ERP Rent Income A/C</th>
                <th className="px-3 py-2.5">Scope</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {colleges.map((c, idx) => (
                <tr key={c.id}>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono text-[10px] text-slate-500">{c.code}</span>
                      {c.isCentralIntake && <Badge variant="info">Central Intake HQ</Badge>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <Select
                      value={c.mapping.costCentreId || ""}
                      onChange={(e) => {
                        const next = [...colleges];
                        next[idx] = { ...c, mapping: { ...c.mapping, costCentreId: e.target.value || null } };
                        setColleges(next);
                      }}
                      className="h-8 text-xs w-44"
                    >
                      <option value="">-- Select --</option>
                      {costCentres.map((cc) => (
                        <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-3 py-2.5">
                    <Select
                      value={c.mapping.cashBankAccountBookId || ""}
                      onChange={(e) => {
                        const next = [...colleges];
                        next[idx] = { ...c, mapping: { ...c.mapping, cashBankAccountBookId: e.target.value || null } };
                        setColleges(next);
                      }}
                      className="h-8 text-xs w-40"
                    >
                      <option value="">Default Book</option>
                      {accountBooks.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-3 py-2.5">
                    <Select
                      value={c.mapping.payoutLedgerId || ""}
                      onChange={(e) => {
                        const next = [...colleges];
                        next[idx] = { ...c, mapping: { ...c.mapping, payoutLedgerId: e.target.value || null } };
                        setColleges(next);
                      }}
                      className="h-8 text-xs w-44"
                    >
                      <option value="">4020 Default</option>
                      {ledgers.map((l) => (
                        <option key={l.id} value={l.id}>{l.code} — {l.name}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-3 py-2.5">
                    {c.isCentralIntake ? (
                      <Badge variant="muted">ERP Rent = N/A</Badge>
                    ) : (
                      <Select
                        value={c.mapping.rentIncomeLedgerId || ""}
                        onChange={(e) => {
                          const next = [...colleges];
                          next[idx] = { ...c, mapping: { ...c.mapping, rentIncomeLedgerId: e.target.value || null } };
                          setColleges(next);
                        }}
                        className="h-8 text-xs w-44"
                      >
                        <option value="">3010 Default</option>
                        {ledgers.map((l) => (
                          <option key={l.id} value={l.id}>{l.code} — {l.name}</option>
                        ))}
                      </Select>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <Select
                      value={c.mapping.isInternalEntity ? "INTERNAL" : "EXTERNAL"}
                      onChange={(e) => {
                        const next = [...colleges];
                        next[idx] = {
                          ...c,
                          mapping: { ...c.mapping, isInternalEntity: e.target.value === "INTERNAL" },
                        };
                        setColleges(next);
                      }}
                      className="h-8 text-xs w-40"
                    >
                      <option value="EXTERNAL">External Partner / Client</option>
                      <option value="INTERNAL">Internal Own Unit</option>
                    </Select>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={savingId === c.id}
                      onClick={() => void autoCreate("AUTO_CREATE_SUB_LEDGER", "COLLEGE", c.id)}
                    >
                      <Plus className="h-3 w-3" /> Sub-Ledger
                    </Button>
                    <Button
                      size="sm"
                      disabled={savingId === c.id}
                      onClick={() => void saveCollege(c)}
                    >
                      <Save className="h-3 w-3" /> Save
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === "agents" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-950 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-blue-700 shrink-0" />
            <span>
              <strong>Ledger 1 (Student → Agent) is strictly excluded from AMKA &amp; College accounting books.</strong> Mapping below applies ONLY to <strong>Ledger 2 (Agent → AMKA Fixed-Rate Settlements)</strong>.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Agent</th>
                  <th className="px-3 py-2.5">Ledger 2 Settlement A/C</th>
                  <th className="px-3 py-2.5">Preferred Bank/Cash Book</th>
                  <th className="px-3 py-2.5">Cost Centre</th>
                  <th className="px-3 py-2.5 text-right">Ledger 2 Settled</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agents.map((a, idx) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{a.agencyName}</p>
                      <p className="text-[10px] text-slate-500">{a.agentCode} · {a.user?.fullName || a.city || "Partner"}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <Select
                        value={a.mapping.settlementLedgerId || ""}
                        onChange={(e) => {
                          const next = [...agents];
                          next[idx] = { ...a, mapping: { ...a.mapping, settlementLedgerId: e.target.value || null } };
                          setAgents(next);
                        }}
                        className="h-8 text-xs w-52"
                      >
                        <option value="">2030 Default</option>
                        {ledgers.map((l) => (
                          <option key={l.id} value={l.id}>{l.code} — {l.name}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-3 py-2.5">
                      <Select
                        value={a.mapping.cashBankAccountBookId || ""}
                        onChange={(e) => {
                          const next = [...agents];
                          next[idx] = { ...a, mapping: { ...a.mapping, cashBankAccountBookId: e.target.value || null } };
                          setAgents(next);
                        }}
                        className="h-8 text-xs w-44"
                      >
                        <option value="">Any HQ Cash/Bank</option>
                        {accountBooks.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-3 py-2.5">
                      <Select
                        value={a.mapping.costCentreId || ""}
                        onChange={(e) => {
                          const next = [...agents];
                          next[idx] = { ...a, mapping: { ...a.mapping, costCentreId: e.target.value || null } };
                          setAgents(next);
                        }}
                        className="h-8 text-xs w-44"
                      >
                        <option value="">HQ Default</option>
                        {costCentres.map((cc) => (
                          <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span className="font-semibold text-emerald-700">{formatINR(a.ledger2Stats?.totalPaidInr ?? 0)}</span>
                      <span className="block text-[10px] text-slate-500">{a.ledger2Stats?.count ?? 0} txn(s)</span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={savingId === a.id}
                        onClick={() => void autoCreate("AUTO_CREATE_SUB_LEDGER", "AGENT", a.id)}
                      >
                        <Plus className="h-3 w-3" /> Sub-Ledger
                      </Button>
                      <Button
                        size="sm"
                        disabled={savingId === a.id}
                        onClick={() => void saveAgent(a)}
                      >
                        <Save className="h-3 w-3" /> Save
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
