"use client";

import * as React from "react";
import { Plus, BedDouble, Bus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatINR } from "@/lib/utils";

interface HostelRow {
  id: string;
  name: string;
  type: string;
  college: { code: string };
  rooms: Array<{
    id: string;
    roomNo: string;
    capacity: number;
    monthlyFee: string;
    allocations: Array<{ id: string; bedNo: number; student: { fullName: string; enrollmentNo: string } }>;
  }>;
}

interface RouteRow {
  id: string;
  routeName: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  stops: Array<{ id: string; stopName: string; monthlyFee: string }>;
  allocations: Array<{ id: string; student: { fullName: string }; stop: { stopName: string } }>;
}

export function HostelTransportClient({ canManage }: { canManage: boolean }) {
  const [tab, setTab] = React.useState<"hostel" | "transport">("hostel");
  const [hostels, setHostels] = React.useState<HostelRow[]>([]);
  const [routes, setRoutes] = React.useState<RouteRow[]>([]);
  const [students, setStudents] = React.useState<Array<{ id: string; fullName: string; enrollmentNo: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [allocRoom, setAllocRoom] = React.useState<{ roomId: string; label: string } | null>(null);
  const [allocRoute, setAllocRoute] = React.useState<RouteRow | null>(null);
  const [studentId, setStudentId] = React.useState("");
  const [stopId, setStopId] = React.useState("");
  const [months, setMonths] = React.useState("6");
  const [submitting, setSubmitting] = React.useState(false);

  const [hostelModal, setHostelModal] = React.useState(false);
  const [routeModal, setRouteModal] = React.useState(false);
  const [hForm, setHForm] = React.useState({ name: "", type: "BOYS", address: "" });
  const [rForm, setRForm] = React.useState({ routeName: "", vehicleNo: "", driverName: "", driverPhone: "", stopName: "", monthlyFee: "1500" });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, tRes] = await Promise.all([fetch("/api/hostel"), fetch("/api/transport")]);
      const hJson = await hRes.json();
      if (!hRes.ok) throw new Error(hJson.error || "Failed to load hostels");
      setHostels(hJson.data ?? []);
      const tJson = await tRes.json();
      if (tRes.ok) setRoutes(tJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    load();
    if (canManage) {
      fetch("/api/students?limit=100").then((r) => r.json()).then((j) => { setStudents(j.data ?? []); setStudentId(j.data?.[0]?.id ?? ""); }).catch(() => undefined);
    }
  }, [load, canManage]);

  async function allocateBed(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRoom) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/hostel/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: allocRoom.roomId, studentId, startDate: new Date().toISOString().slice(0, 10), linkFeeMonths: Number(months) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Allocation failed"); return; }
      toast.success(`Bed allocated! Linked fee ${formatINR(json.linkedFeeAmount)} added to student Fees.`);
      setAllocRoom(null);
      load();
    } finally { setSubmitting(false); }
  }

  async function allocateTransport(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRoute) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/transport/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeId: allocRoute.id, stopId, studentId, startDate: new Date().toISOString().slice(0, 10), linkFeeMonths: Number(months) }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || "Allocation failed"); return; }
      toast.success(`Transport assigned! Linked fee ${formatINR(json.linkedFeeAmount)} added to student Fees.`);
      setAllocRoute(null);
      load();
    } finally { setSubmitting(false); }
  }

  async function createHostel(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/hostel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(hForm) });
    if (res.ok) { toast.success("Hostel created"); setHostelModal(false); load(); }
  }

  async function createRoute(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/transport", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...rForm, monthlyFee: Number(rForm.monthlyFee) }) });
    if (res.ok) { toast.success("Transport route created"); setRouteModal(false); load(); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Hostel &amp; Transport</h1>
          <p className="mt-1 text-sm text-slate-500">
            Rooms, bed capacity enforcement, bus routes &amp; stops — automatically linked to student fee dues.
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setHostelModal(true)}><Plus className="h-4 w-4" /> Hostel</Button>
            <Button onClick={() => setRouteModal(true)}><Plus className="h-4 w-4" /> Route</Button>
          </div>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <Button variant={tab === "hostel" ? "default" : "ghost"} size="sm" onClick={() => setTab("hostel")}><BedDouble className="h-4 w-4" /> Hostels ({hostels.length})</Button>
        <Button variant={tab === "transport" ? "default" : "ghost"} size="sm" onClick={() => setTab("transport")}><Bus className="h-4 w-4" /> Transport ({routes.length})</Button>
      </div>

      {loading ? (
        <Card><TableSkeleton rows={3} cols={4} /></Card>
      ) : tab === "hostel" ? (
        hostels.length === 0 ? (
          <Card><EmptyState title="No hostels configured" description="Create a hostel and add rooms to allocate beds." /></Card>
        ) : (
          <div className="space-y-4">
            {hostels.map((h) => (
              <Card key={h.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-slate-900">{h.name}</h2>
                    <Badge variant="info">{h.type}</Badge>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {h.rooms.map((r) => {
                    const isFull = r.allocations.length >= r.capacity;
                    return (
                      <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">Room {r.roomNo}</span>
                          <Badge variant={isFull ? "danger" : "success"}>{r.allocations.length}/{r.capacity} beds</Badge>
                        </div>
                        <p className="text-slate-600">{formatINR(r.monthlyFee)} / month</p>
                        {r.allocations.map((a) => (
                          <p key={a.id} className="text-slate-500">Bed {a.bedNo}: {a.student.fullName}</p>
                        ))}
                        {canManage && !isFull && (
                          <Button size="sm" className="w-full" onClick={() => setAllocRoom({ roomId: r.id, label: `${h.name} — Room ${r.roomNo}` })}>
                            Allocate Bed (+ Link Fee)
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        )
      ) : routes.length === 0 ? (
        <Card><EmptyState title="No transport routes" description="Add a bus route with stops and monthly fee." /></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {routes.map((rt) => (
            <Card key={rt.id} className="p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">{rt.routeName}</h2>
                  <p className="text-slate-500">{rt.vehicleNo} · Driver: {rt.driverName} ({rt.driverPhone})</p>
                </div>
                {canManage && (
                  <Button size="sm" onClick={() => { setAllocRoute(rt); setStopId(rt.stops[0]?.id ?? ""); }}>
                    Assign Student
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {rt.stops.map((st) => (
                  <Badge key={st.id} variant="default">{st.stopName}: {formatINR(st.monthlyFee)}/mo</Badge>
                ))}
              </div>
              {rt.allocations.length > 0 && (
                <div className="pt-2 border-t border-slate-100 text-slate-500">
                  Assigned: {rt.allocations.map((a) => `${a.student.fullName} (${a.stop.stopName})`).join(", ")}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={Boolean(allocRoom)} onClose={() => setAllocRoom(null)} title={`Allocate Bed — ${allocRoom?.label ?? ""}`}>
        <form onSubmit={allocateBed} className="space-y-4">
          <div><Label>Student *</Label><Select value={studentId} onChange={(e) => setStudentId(e.target.value)} required>{students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo})</option>)}</Select></div>
          <div><Label>Link Hostel Fee (Months)</Label><Input type="number" min={1} max={12} value={months} onChange={(e) => setMonths(e.target.value)} required /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setAllocRoom(null)}>Cancel</Button><Button type="submit" disabled={submitting}>Allocate &amp; Bill</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(allocRoute)} onClose={() => setAllocRoute(null)} title={`Assign Transport — ${allocRoute?.routeName ?? ""}`}>
        <form onSubmit={allocateTransport} className="space-y-4">
          <div><Label>Student *</Label><Select value={studentId} onChange={(e) => setStudentId(e.target.value)} required>{students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo})</option>)}</Select></div>
          <div><Label>Pickup Stop *</Label><Select value={stopId} onChange={(e) => setStopId(e.target.value)} required>{(allocRoute?.stops ?? []).map((st) => <option key={st.id} value={st.id}>{st.stopName} ({formatINR(st.monthlyFee)}/mo)</option>)}</Select></div>
          <div><Label>Link Transport Fee (Months)</Label><Input type="number" min={1} max={12} value={months} onChange={(e) => setMonths(e.target.value)} required /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setAllocRoute(null)}>Cancel</Button><Button type="submit" disabled={submitting}>Assign &amp; Bill</Button></div>
        </form>
      </Modal>

      <Modal open={hostelModal} onClose={() => setHostelModal(false)} title="Create Hostel">
        <form onSubmit={createHostel} className="space-y-4">
          <div><Label>Hostel Name *</Label><Input value={hForm.name} onChange={(e) => setHForm({ ...hForm, name: e.target.value })} required /></div>
          <div><Label>Type</Label><Select value={hForm.type} onChange={(e) => setHForm({ ...hForm, type: e.target.value })}><option value="BOYS">Boys</option><option value="GIRLS">Girls</option><option value="COED">Co-Ed</option></Select></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setHostelModal(false)}>Cancel</Button><Button type="submit">Save Hostel</Button></div>
        </form>
      </Modal>

      <Modal open={routeModal} onClose={() => setRouteModal(false)} title="Create Transport Route">
        <form onSubmit={createRoute} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Label>Route Name *</Label><Input value={rForm.routeName} onChange={(e) => setRForm({ ...rForm, routeName: e.target.value })} required /></div>
            <div><Label>Vehicle No *</Label><Input value={rForm.vehicleNo} onChange={(e) => setRForm({ ...rForm, vehicleNo: e.target.value })} required /></div>
            <div><Label>Driver Name *</Label><Input value={rForm.driverName} onChange={(e) => setRForm({ ...rForm, driverName: e.target.value })} required /></div>
            <div><Label>Driver Phone *</Label><Input value={rForm.driverPhone} onChange={(e) => setRForm({ ...rForm, driverPhone: e.target.value })} required /></div>
            <div><Label>First Stop *</Label><Input value={rForm.stopName} onChange={(e) => setRForm({ ...rForm, stopName: e.target.value })} required /></div>
            <div className="col-span-2"><Label>Monthly Fee (INR) *</Label><Input type="number" value={rForm.monthlyFee} onChange={(e) => setRForm({ ...rForm, monthlyFee: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setRouteModal(false)}>Cancel</Button><Button type="submit">Save Route</Button></div>
        </form>
      </Modal>
    </div>
  );
}
