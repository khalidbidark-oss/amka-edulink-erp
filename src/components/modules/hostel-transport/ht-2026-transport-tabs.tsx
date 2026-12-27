"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bus,
  Download,
  FileSpreadsheet,
  Fuel,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { FUEL_LOG_TYPE_LABELS, getComplianceStatus } from "@/lib/hostel-transport-2026";
import { cn, formatDate, formatINR } from "@/lib/utils";
import type {
  HtCollege,
  HtFuelLog,
  HtReportData,
  HtRoute,
  HtStudentOpt,
  HtVehicle,
} from "./ht-2026-types";

export function TransportAndReportsTabs({
  activeTab,
  canManage,
  isSuperAdmin,
  collegeFilter,
  colleges,
  vehicles,
  routes,
  students,
  fuelLogs,
  monthlySummary,
  reportData,
  onReload,
}: {
  activeTab: "fleet" | "bus_allocs" | "reports";
  canManage: boolean;
  isSuperAdmin: boolean;
  collegeFilter: string;
  colleges: HtCollege[];
  vehicles: HtVehicle[];
  routes: HtRoute[];
  students: HtStudentOpt[];
  fuelLogs: HtFuelLog[];
  monthlySummary: Array<{ vehicleNo: string; fuelTotal: number; maintenanceTotal: number; total: number }>;
  reportData: HtReportData | null;
  onReload: () => Promise<void>;
}) {
  const [search, setSearch] = React.useState("");
  const [selectedRouteId, setSelectedRouteId] = React.useState("");

  // Modals
  const [vehicleOpen, setVehicleOpen] = React.useState(false);
  const [editingVehicleId, setEditingVehicleId] = React.useState<string | null>(null);
  const [vForm, setVForm] = React.useState({
    collegeId: "",
    vehicleNo: "",
    vehicleType: "BUS",
    seatingCapacity: 40,
    driverName: "",
    driverPhone: "",
    driverLicenseNo: "",
    insuranceExpiry: "",
    fitnessExpiry: "",
    permitExpiry: "",
    pucExpiry: "",
    gpsTrackerUrl: "",
    status: "ACTIVE",
  });
  const [savingV, setSavingV] = React.useState(false);

  const [routeOpen, setRouteOpen] = React.useState(false);
  const [rForm, setRForm] = React.useState({
    collegeId: "",
    vehicleId: "",
    routeCode: "",
    routeName: "",
    billingCycle: "YEAR",
  });
  const [savingR, setSavingR] = React.useState(false);

  const [stopOpen, setStopOpen] = React.useState(false);
  const [stopRouteId, setStopRouteId] = React.useState("");
  const [sForm, setSForm] = React.useState({
    stopName: "",
    pickupTime: "08:00",
    dropTime: "16:30",
    monthlyFee: 1500,
    annualFee: 15000,
  });
  const [savingS, setSavingS] = React.useState(false);

  const [fuelOpen, setFuelOpen] = React.useState(false);
  const [fForm, setFForm] = React.useState({
    vehicleId: "",
    logDate: new Date().toISOString().slice(0, 10),
    logType: "DIESEL_FUEL",
    odometerKm: "",
    fuelLiters: "",
    amount: "",
    vendorName: "",
    billNo: "",
    remarks: "",
  });
  const [savingF, setSavingF] = React.useState(false);

  const [busAllocOpen, setBusAllocOpen] = React.useState(false);
  const [baForm, setBaForm] = React.useState({
    studentId: "",
    routeId: "",
    stopId: "",
    startDate: new Date().toISOString().slice(0, 10),
    customFeeAmount: "",
    createLinkedFee: true,
    remarks: "",
  });
  const [savingBA, setSavingBA] = React.useState(false);

  const allBusAllocs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return routes.flatMap((rt) =>
      rt.allocations
        .filter((a) => !selectedRouteId || rt.id === selectedRouteId)
        .filter(
          (a) =>
            !q ||
            a.student.fullName.toLowerCase().includes(q) ||
            a.student.enrollmentNo.toLowerCase().includes(q) ||
            rt.routeName.toLowerCase().includes(q) ||
            (a.passNo || "").toLowerCase().includes(q)
        )
        .map((a) => ({ ...a, route: rt }))
    );
  }, [routes, search, selectedRouteId]);

  const activeRouteForAlloc = routes.find((r) => r.id === baForm.routeId) ?? null;

  async function saveVehicle(e: React.FormEvent) {
    e.preventDefault();
    setSavingV(true);
    try {
      const url = editingVehicleId ? `/api/transport/vehicles/${editingVehicleId}` : "/api/transport/vehicles";
      const res = await fetch(url, {
        method: editingVehicleId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...vForm,
          collegeId: vForm.collegeId || null,
          insuranceExpiry: vForm.insuranceExpiry || null,
          fitnessExpiry: vForm.fitnessExpiry || null,
          permitExpiry: vForm.permitExpiry || null,
          pucExpiry: vForm.pucExpiry || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not save vehicle.");
      toast.success(editingVehicleId ? "Vehicle updated!" : "Vehicle added!");
      setVehicleOpen(false);
      await onReload();
    } finally {
      setSavingV(false);
    }
  }

  async function deleteVehicle(id: string, no: string) {
    if (!confirm(`Permanently delete vehicle ${no}?`)) return;
    const res = await fetch(`/api/transport/vehicles/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Delete failed.");
    toast.success("Vehicle deleted.");
    await onReload();
  }

  async function saveRoute(e: React.FormEvent) {
    e.preventDefault();
    setSavingR(true);
    try {
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rForm,
          collegeId: rForm.collegeId || null,
          vehicleId: rForm.vehicleId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not create route.");
      toast.success("Route created!");
      setRouteOpen(false);
      await onReload();
    } finally {
      setSavingR(false);
    }
  }

  async function deleteRoute(id: string, name: string) {
    if (!confirm(`Delete route "${name}"?`)) return;
    const res = await fetch(`/api/transport/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Delete failed.");
    toast.success("Route deleted.");
    await onReload();
  }

  async function saveStop(e: React.FormEvent) {
    e.preventDefault();
    setSavingS(true);
    try {
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "STOP", routeId: stopRouteId, ...sForm }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not add stop.");
      toast.success("Stop added!");
      setStopOpen(false);
      await onReload();
    } finally {
      setSavingS(false);
    }
  }

  async function saveFuel(e: React.FormEvent) {
    e.preventDefault();
    setSavingF(true);
    try {
      const res = await fetch("/api/transport/fuel-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fForm,
          odometerKm: fForm.odometerKm ? Number(fForm.odometerKm) : null,
          fuelLiters: fForm.fuelLiters ? Number(fForm.fuelLiters) : null,
          amount: Number(fForm.amount),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not log expense.");
      toast.success(json.message || "Expense logged!");
      setFuelOpen(false);
      await onReload();
    } finally {
      setSavingF(false);
    }
  }

  async function saveBusAlloc(e: React.FormEvent) {
    e.preventDefault();
    setSavingBA(true);
    try {
      const res = await fetch("/api/transport/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: baForm.studentId,
          routeId: baForm.routeId,
          stopId: baForm.stopId,
          startDate: baForm.startDate,
          customFeeAmount: baForm.customFeeAmount ? Number(baForm.customFeeAmount) : null,
          createLinkedFee: baForm.createLinkedFee,
          remarks: baForm.remarks,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not allocate bus seat.");
      toast.success("Bus pass issued!");
      setBusAllocOpen(false);
      await onReload();
    } finally {
      setSavingBA(false);
    }
  }

  async function stopBusAlloc(id: string, name: string) {
    if (!confirm(`Cancel transport seat for ${name}? Unpaid linked fees can remain or be reviewed in /fee-collection.`)) return;
    const res = await fetch(`/api/transport/allocations/${id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cancelReason: "Cancelled by coordinator" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Failed to stop transport.");
    toast.success("Transport stopped & seat freed.");
    await onReload();
  }

  return (
    <>
      {/* TAB 4: Transport Fleet, Routes, Stops & Compliance */}
      {activeTab === "fleet" && (
        <div className="space-y-6">
          {/* Fleet Cards */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Fleet Vehicles &amp; Compliance Alerts ({vehicles.length})</h2>
              {canManage && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => { setFForm((f) => ({ ...f, vehicleId: vehicles[0]?.id ?? "", amount: "" })); setFuelOpen(true); }}>
                    <Fuel className="h-3.5 w-3.5" /> Log Fuel / Repair
                  </Button>
                  <Button size="sm" onClick={() => { setEditingVehicleId(null); setVForm({ collegeId: collegeFilter, vehicleNo: "", vehicleType: "BUS", seatingCapacity: 40, driverName: "", driverPhone: "", driverLicenseNo: "", insuranceExpiry: "", fitnessExpiry: "", permitExpiry: "", pucExpiry: "", gpsTrackerUrl: "", status: "ACTIVE" }); setVehicleOpen(true); }}>
                    <Plus className="h-3.5 w-3.5" /> Add Vehicle
                  </Button>
                </div>
              )}
            </div>

            {vehicles.length === 0 ? (
              <Card className="p-8 text-center text-xs text-slate-500">No buses/vans added yet.</Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {vehicles.map((v) => {
                  const occ = routes.filter((r) => r.vehicleId === v.id).reduce((s, r) => s + r.allocations.length, 0);
                  const badges: Array<[string, string | null]> = [
                    ["Insurance", v.insuranceExpiry],
                    ["Fitness", v.fitnessExpiry],
                    ["Permit", v.permitExpiry],
                    ["PUC", v.pucExpiry],
                  ];
                  return (
                    <Card key={v.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-slate-900 flex items-center gap-1.5"><Bus className="h-4 w-4 text-blue-900" /> {v.vehicleNo}</p>
                          <p className="text-[11px] text-slate-600">{v.vehicleType} · Driver: {v.driverName} ({v.driverPhone})</p>
                          <p className="text-[11px] text-slate-500">Seats: <strong>{occ} / {v.seatingCapacity}</strong> · {v.college?.name || "Shared (All Colleges)"}</p>
                        </div>
                        {canManage && (
                          <div className="flex gap-1">
                            <button type="button" onClick={() => {
                              setEditingVehicleId(v.id);
                              setVForm({
                                collegeId: v.collegeId || "",
                                vehicleNo: v.vehicleNo,
                                vehicleType: v.vehicleType,
                                seatingCapacity: v.seatingCapacity,
                                driverName: v.driverName,
                                driverPhone: v.driverPhone,
                                driverLicenseNo: v.driverLicenseNo || "",
                                insuranceExpiry: v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : "",
                                fitnessExpiry: v.fitnessExpiry ? v.fitnessExpiry.slice(0, 10) : "",
                                permitExpiry: v.permitExpiry ? v.permitExpiry.slice(0, 10) : "",
                                pucExpiry: v.pucExpiry ? v.pucExpiry.slice(0, 10) : "",
                                gpsTrackerUrl: v.gpsTrackerUrl || "",
                                status: v.status || "ACTIVE",
                              });
                              setVehicleOpen(true);
                            }} className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
                            {isSuperAdmin && (
                              <button type="button" onClick={() => deleteVehicle(v.id, v.vehicleNo)} className="p-1 rounded hover:bg-red-50 text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {badges.map(([lbl, dt]) => {
                          const st = getComplianceStatus(dt);
                          return (
                            <div key={lbl} className={cn("rounded border px-2 py-1 text-[10px]", st.badgeClass)}>
                              <span className="font-bold block">{lbl}</span>
                              <span>{st.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Routes & Stops */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Routes &amp; Ordered Stops ({routes.length})</h2>
              {canManage && (
                <Button size="sm" onClick={() => { setRForm({ collegeId: collegeFilter, vehicleId: vehicles[0]?.id ?? "", routeCode: "", routeName: "", billingCycle: "YEAR" }); setRouteOpen(true); }}>
                  <Plus className="h-3.5 w-3.5" /> Add Route
                </Button>
              )}
            </div>
            <div className="grid gap-3">
              {routes.map((rt) => (
                <Card key={rt.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-slate-900">{rt.routeName} {rt.routeCode ? `(${rt.routeCode})` : ""}</p>
                      <p className="text-xs text-slate-600">Bus: {rt.vehicleNo} · Driver: {rt.driverName} ({rt.driverPhone}) · {rt.allocations.length} riders · {rt.college?.name || "All Colleges (Shared)"}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <a href={`/api/pdf/hostel-transport?type=bus-manifest&routeId=${rt.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50">
                        <Download className="h-3 w-3" /> Manifest PDF
                      </a>
                      {canManage && (
                        <Button size="sm" variant="outline" onClick={() => { setStopRouteId(rt.id); setSForm({ stopName: "", pickupTime: "08:00", dropTime: "16:30", monthlyFee: 1500, annualFee: 15000 }); setStopOpen(true); }}>
                          <MapPin className="h-3 w-3" /> Add Stop
                        </Button>
                      )}
                      {isSuperAdmin && (
                        <button type="button" onClick={() => deleteRoute(rt.id, rt.routeName)} className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                      )}
                    </div>
                  </div>
                  {rt.stops.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                      {rt.stops.map((st) => (
                        <span key={st.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-[11px]">
                          <strong>{st.sequence}. {st.stopName}</strong>
                          {st.pickupTime ? <span className="text-slate-500">{st.pickupTime}</span> : null}
                          <span className="text-emerald-700 font-semibold">{formatINR(st.monthlyFee)}/mo</span>
                        </span>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          </div>

          {/* Fuel & Maintenance Monthly Summary + Recent Logs */}
          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Fuel &amp; Maintenance Expense Summary (This Month)</h3>
            {monthlySummary.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {monthlySummary.map((ms) => (
                  <div key={ms.vehicleNo} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="font-bold text-slate-900">{ms.vehicleNo}</p>
                    <p className="text-slate-600">Fuel: {formatINR(ms.fuelTotal)} · Maint: {formatINR(ms.maintenanceTotal)}</p>
                    <p className="font-bold text-blue-900 mt-0.5">Total: {formatINR(ms.total)}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Vehicle</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Vendor / Bill</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fuelLogs.slice(0, 15).map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2">{formatDate(l.logDate)}</td>
                      <td className="px-3 py-2 font-semibold">{l.vehicle.vehicleNo}</td>
                      <td className="px-3 py-2">{FUEL_LOG_TYPE_LABELS[l.logType] || l.logType}</td>
                      <td className="px-3 py-2 text-slate-600">{l.vendorName || "—"} {l.billNo ? `(#${l.billNo})` : ""}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(l.amount)}</td>
                    </tr>
                  ))}
                  {fuelLogs.length === 0 && (
                    <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No fuel or maintenance logs recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 5: Student Bus Allocations & Printable Bus Passes */}
      {activeTab === "bus_allocs" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 items-center">
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input placeholder="Search student, pass no..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 w-56 text-xs" />
              </div>
              <Select value={selectedRouteId} onChange={(e) => setSelectedRouteId(e.target.value)} className="h-8 text-xs w-52">
                <option value="">All Routes</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.routeName}</option>)}
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/pdf/hostel-transport?type=bus-passes-bulk${selectedRouteId ? `&routeId=${selectedRouteId}` : ""}${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <Download className="h-3.5 w-3.5" /> Bulk Bus Passes PDF
              </a>
              <a href={`/api/exports/transport${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel Export
              </a>
              {canManage && (
                <Button size="sm" onClick={() => { setBaForm({ studentId: "", routeId: routes[0]?.id ?? "", stopId: routes[0]?.stops[0]?.id ?? "", startDate: new Date().toISOString().slice(0, 10), customFeeAmount: "", createLinkedFee: true, remarks: "" }); setBusAllocOpen(true); }}>
                  <Plus className="h-3.5 w-3.5" /> Allocate Bus Seat
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Pass No.</th>
                  <th className="px-3 py-2">Route &amp; Stop</th>
                  <th className="px-3 py-2">Bus &amp; Pickup</th>
                  <th className="px-3 py-2 text-right">Fee / Dues</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allBusAllocs.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                      <p className="text-[10px] text-slate-500">{a.student.enrollmentNo} · {a.student.course.name}</p>
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-blue-900">{a.passNo || "—"}</td>
                    <td className="px-3 py-2">
                      <p className="font-semibold">{a.route.routeName}</p>
                      <p className="text-[10px] text-slate-500">{a.stop.stopName}</p>
                    </td>
                    <td className="px-3 py-2">{a.route.vehicleNo}<span className="block text-[10px] text-slate-500">{a.stop.pickupTime || "—"}</span></td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className="font-semibold">{formatINR(a.feeAmount)}</span>
                      {a.linkedFee && a.linkedFee.pendingAmount > 0 && (
                        <span className="block text-[10px] font-bold text-amber-700">Due {formatINR(a.linkedFee.pendingAmount)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                      <a href={`/api/pdf/bus-pass/${a.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50">
                        <Download className="h-3 w-3" /> Bus Pass PDF
                      </a>
                      {canManage && (
                        <button type="button" onClick={() => stopBusAlloc(a.id, a.student.fullName)} className="inline-flex items-center gap-1 rounded bg-red-50 border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer">
                          <UserX className="h-3 w-3" /> Stop
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {allBusAllocs.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No active bus seat allocations found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 6: Consolidated Fee Summary & Reports */}
      {activeTab === "reports" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 justify-end">
            <a href={`/api/pdf/hostel-transport?type=hostel-roster${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">
              <Download className="h-3.5 w-3.5" /> Hostel Roster PDF
            </a>
            <a href={`/api/exports/hostel${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Hostel Excel
            </a>
            <a href={`/api/exports/transport${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Transport Excel
            </a>
            <Link href="/fee-collection" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
              Open Fee Collection Counter →
            </Link>
          </div>

          <Card className="p-5 overflow-x-auto">
            <h3 className="text-sm font-bold text-slate-900 mb-3">College-Wise Hostel &amp; Transport Revenue Summary</h3>
            {!reportData ? (
              <p className="text-xs text-slate-500 py-6 text-center">Loading financial summary...</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">College</th>
                    <th className="px-3 py-2 text-center">Hostel Riders</th>
                    <th className="px-3 py-2 text-right">Hostel Billed</th>
                    <th className="px-3 py-2 text-right">Hostel Paid</th>
                    <th className="px-3 py-2 text-right">Hostel Due</th>
                    <th className="px-3 py-2 text-center">Bus Riders</th>
                    <th className="px-3 py-2 text-right">Bus Billed</th>
                    <th className="px-3 py-2 text-right">Bus Paid</th>
                    <th className="px-3 py-2 text-right">Bus Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.byCollege.map((c) => (
                    <tr key={c.collegeId}>
                      <td className="px-3 py-2 font-semibold">{c.collegeName} ({c.collegeCode})</td>
                      <td className="px-3 py-2 text-center">{c.hostelStudents}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(c.hostelBilled)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-semibold">{formatINR(c.hostelPaid)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-amber-700 font-semibold">{formatINR(c.hostelPending)}</td>
                      <td className="px-3 py-2 text-center">{c.busStudents}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(c.transportBilled)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-semibold">{formatINR(c.transportPaid)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-amber-700 font-semibold">{formatINR(c.transportPending)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-bold">
                    <td className="px-3 py-2">TOTAL</td>
                    <td className="px-3 py-2 text-center">{reportData.totals.hostelStudents}</td>
                    <td className="px-3 py-2 text-right">{formatINR(reportData.totals.hostelBilled)}</td>
                    <td className="px-3 py-2 text-right text-emerald-800">{formatINR(reportData.totals.hostelPaid)}</td>
                    <td className="px-3 py-2 text-right text-amber-800">{formatINR(reportData.totals.hostelPending)}</td>
                    <td className="px-3 py-2 text-center">{reportData.totals.busStudents}</td>
                    <td className="px-3 py-2 text-right">{formatINR(reportData.totals.transportBilled)}</td>
                    <td className="px-3 py-2 text-right text-emerald-800">{formatINR(reportData.totals.transportPaid)}</td>
                    <td className="px-3 py-2 text-right text-amber-800">{formatINR(reportData.totals.transportPending)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {/* Modal: Vehicle */}
      <Modal open={vehicleOpen} onClose={() => setVehicleOpen(false)} title={editingVehicleId ? "Edit Vehicle" : "Add Transport Vehicle"} size="lg">
        <form onSubmit={saveVehicle} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label>Reg. No. / Bus No. *</Label><Input required placeholder="KA-38-F-1234" value={vForm.vehicleNo} onChange={(e) => setVForm((f) => ({ ...f, vehicleNo: e.target.value }))} className="mt-1" /></div>
            <div><Label>Vehicle Type</Label><Select value={vForm.vehicleType} onChange={(e) => setVForm((f) => ({ ...f, vehicleType: e.target.value }))} className="mt-1"><option value="BUS">Bus</option><option value="MINI_BUS">Mini Bus</option><option value="VAN">Van</option><option value="TEMPO">Tempo</option></Select></div>
            <div><Label>Seating Capacity *</Label><Input type="number" required min={1} value={vForm.seatingCapacity} onChange={(e) => setVForm((f) => ({ ...f, seatingCapacity: Number(e.target.value) }))} className="mt-1" /></div>
            {isSuperAdmin && <div><Label>College Scope</Label><Select value={vForm.collegeId} onChange={(e) => setVForm((f) => ({ ...f, collegeId: e.target.value }))} className="mt-1"><option value="">All Colleges / Shared</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>}
            <div><Label>Driver Name *</Label><Input required value={vForm.driverName} onChange={(e) => setVForm((f) => ({ ...f, driverName: e.target.value }))} className="mt-1" /></div>
            <div><Label>Driver Phone *</Label><Input required value={vForm.driverPhone} onChange={(e) => setVForm((f) => ({ ...f, driverPhone: e.target.value }))} className="mt-1" /></div>
            <div><Label>Insurance Expiry</Label><Input type="date" value={vForm.insuranceExpiry} onChange={(e) => setVForm((f) => ({ ...f, insuranceExpiry: e.target.value }))} className="mt-1" /></div>
            <div><Label>Fitness Expiry</Label><Input type="date" value={vForm.fitnessExpiry} onChange={(e) => setVForm((f) => ({ ...f, fitnessExpiry: e.target.value }))} className="mt-1" /></div>
            <div><Label>Permit Expiry</Label><Input type="date" value={vForm.permitExpiry} onChange={(e) => setVForm((f) => ({ ...f, permitExpiry: e.target.value }))} className="mt-1" /></div>
            <div><Label>Pollution (PUC) Expiry</Label><Input type="date" value={vForm.pucExpiry} onChange={(e) => setVForm((f) => ({ ...f, pucExpiry: e.target.value }))} className="mt-1" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setVehicleOpen(false)}>Cancel</Button><Button type="submit" disabled={savingV}>{savingV ? "Saving..." : "Save Vehicle"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Route */}
      <Modal open={routeOpen} onClose={() => setRouteOpen(false)} title="Create Transport Route" size="md">
        <form onSubmit={saveRoute} className="space-y-3 text-xs">
          <div><Label>Route Name *</Label><Input required placeholder="Bidar Bus Stand — Ring Road — Campus" value={rForm.routeName} onChange={(e) => setRForm((f) => ({ ...f, routeName: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Route Code</Label><Input placeholder="R-01" value={rForm.routeCode} onChange={(e) => setRForm((f) => ({ ...f, routeCode: e.target.value }))} className="mt-1" /></div>
            <div><Label>Billing Cycle</Label><Select value={rForm.billingCycle} onChange={(e) => setRForm((f) => ({ ...f, billingCycle: e.target.value }))} className="mt-1"><option value="YEAR">Per Year</option><option value="MONTH">Per Month</option><option value="SEMESTER">Per Semester</option></Select></div>
          </div>
          <div><Label>Assigned Vehicle *</Label><Select required value={rForm.vehicleId} onChange={(e) => setRForm((f) => ({ ...f, vehicleId: e.target.value }))} className="mt-1"><option value="">Select vehicle...</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNo} — {v.driverName}</option>)}</Select></div>
          {isSuperAdmin && <div><Label>College Scope</Label><Select value={rForm.collegeId} onChange={(e) => setRForm((f) => ({ ...f, collegeId: e.target.value }))} className="mt-1"><option value="">All Colleges / Shared</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>}
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setRouteOpen(false)}>Cancel</Button><Button type="submit" disabled={savingR}>{savingR ? "Saving..." : "Save Route"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Stop */}
      <Modal open={stopOpen} onClose={() => setStopOpen(false)} title="Add Route Stop" size="md">
        <form onSubmit={saveStop} className="space-y-3 text-xs">
          <div><Label>Stop Name *</Label><Input required placeholder="e.g., Ambedkar Circle" value={sForm.stopName} onChange={(e) => setSForm((f) => ({ ...f, stopName: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Pickup Time</Label><Input type="time" value={sForm.pickupTime} onChange={(e) => setSForm((f) => ({ ...f, pickupTime: e.target.value }))} className="mt-1" /></div>
            <div><Label>Drop Time</Label><Input type="time" value={sForm.dropTime} onChange={(e) => setSForm((f) => ({ ...f, dropTime: e.target.value }))} className="mt-1" /></div>
            <div><Label>Stop Fee (INR) *</Label><Input type="number" required min={0} value={sForm.monthlyFee} onChange={(e) => setSForm((f) => ({ ...f, monthlyFee: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Annual Fee (Optional)</Label><Input type="number" min={0} value={sForm.annualFee} onChange={(e) => setSForm((f) => ({ ...f, annualFee: Number(e.target.value) }))} className="mt-1" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setStopOpen(false)}>Cancel</Button><Button type="submit" disabled={savingS}>{savingS ? "Adding..." : "Add Stop"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Fuel / Maintenance */}
      <Modal open={fuelOpen} onClose={() => setFuelOpen(false)} title="Log Fuel / Maintenance Expense" size="md">
        <form onSubmit={saveFuel} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Vehicle *</Label><Select required value={fForm.vehicleId} onChange={(e) => setFForm((f) => ({ ...f, vehicleId: e.target.value }))} className="mt-1"><option value="">Select...</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNo}</option>)}</Select></div>
            <div><Label>Date *</Label><Input type="date" required value={fForm.logDate} onChange={(e) => setFForm((f) => ({ ...f, logDate: e.target.value }))} className="mt-1" /></div>
            <div><Label>Type</Label><Select value={fForm.logType} onChange={(e) => setFForm((f) => ({ ...f, logType: e.target.value }))} className="mt-1">{Object.entries(FUEL_LOG_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
            <div><Label>Amount (INR) *</Label><Input type="number" required min={1} value={fForm.amount} onChange={(e) => setFForm((f) => ({ ...f, amount: e.target.value }))} className="mt-1" /></div>
            <div><Label>Odometer (km)</Label><Input type="number" value={fForm.odometerKm} onChange={(e) => setFForm((f) => ({ ...f, odometerKm: e.target.value }))} className="mt-1" /></div>
            <div><Label>Fuel Liters</Label><Input type="number" step="0.1" value={fForm.fuelLiters} onChange={(e) => setFForm((f) => ({ ...f, fuelLiters: e.target.value }))} className="mt-1" /></div>
            <div><Label>Vendor</Label><Input value={fForm.vendorName} onChange={(e) => setFForm((f) => ({ ...f, vendorName: e.target.value }))} className="mt-1" /></div>
            <div><Label>Bill No.</Label><Input value={fForm.billNo} onChange={(e) => setFForm((f) => ({ ...f, billNo: e.target.value }))} className="mt-1" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setFuelOpen(false)}>Cancel</Button><Button type="submit" disabled={savingF}>{savingF ? "Saving..." : "Save Log"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Allocate Bus Seat */}
      <Modal open={busAllocOpen} onClose={() => setBusAllocOpen(false)} title="Allocate Bus Seat & Issue Bus Pass" size="md">
        <form onSubmit={saveBusAlloc} className="space-y-3 text-xs">
          <div>
            <Label>Active Student *</Label>
            <Select required value={baForm.studentId} onChange={(e) => setBaForm((f) => ({ ...f, studentId: e.target.value }))} className="mt-1">
              <option value="">Select student...</option>
              {students.filter((s) => s.transportAllocations.length === 0).map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo}) — {s.college.code}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Route *</Label>
            <Select required value={baForm.routeId} onChange={(e) => {
              const r = routes.find((x) => x.id === e.target.value);
              setBaForm((f) => ({ ...f, routeId: e.target.value, stopId: r?.stops[0]?.id ?? "", customFeeAmount: r?.stops[0] ? String(Number(r.stops[0].monthlyFee)) : "" }));
            }} className="mt-1">
              <option value="">Select route...</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.routeName} ({r.vehicleNo})</option>)}
            </Select>
          </div>
          <div>
            <Label>Pickup Stop *</Label>
            <Select required value={baForm.stopId} onChange={(e) => {
              const st = activeRouteForAlloc?.stops.find((x) => x.id === e.target.value);
              setBaForm((f) => ({ ...f, stopId: e.target.value, customFeeAmount: st ? String(Number(st.monthlyFee)) : "" }));
            }} className="mt-1">
              <option value="">Select stop...</option>
              {(activeRouteForAlloc?.stops ?? []).map((st) => <option key={st.id} value={st.id}>{st.stopName} ({formatINR(st.monthlyFee)})</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Start Date *</Label><Input type="date" required value={baForm.startDate} onChange={(e) => setBaForm((f) => ({ ...f, startDate: e.target.value }))} className="mt-1" /></div>
            <div><Label>Bus Fee (INR)</Label><Input type="number" min={0} value={baForm.customFeeAmount} onChange={(e) => setBaForm((f) => ({ ...f, customFeeAmount: e.target.value }))} className="mt-1" /></div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={baForm.createLinkedFee} onChange={(e) => setBaForm((f) => ({ ...f, createLinkedFee: e.target.checked }))} className="h-4 w-4 rounded" />
            Auto-add Transport Fee to Student Fee Ledger (/fee-collection)
          </label>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setBusAllocOpen(false)}>Cancel</Button><Button type="submit" disabled={savingBA}>{savingBA ? "Issuing..." : "Allocate & Issue Pass"}</Button></div>
        </form>
      </Modal>
    </>
  );
}
