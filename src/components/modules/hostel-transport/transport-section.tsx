"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bus,
  Download,
  Pencil,
  Plus,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import {
  BILLING_LABEL,
  BILLING_SHORT,
  getExpiryStatus,
  type BillingCycleValue,
  type CollegeOption,
  type StudentOption,
  type TransportAllocationItem,
  type TransportRouteItem,
  type TransportStopItem,
  type VehicleItem,
  type VehicleTypeValue,
} from "./types";

export function TransportSection({
  routes,
  vehicles,
  students,
  colleges,
  search,
  canManage,
  isSuperAdmin,
  userCollegeId,
  createRouteTrigger,
  onReload,
}: {
  routes: TransportRouteItem[];
  vehicles: VehicleItem[];
  students: StudentOption[];
  colleges: CollegeOption[];
  search: string;
  canManage: boolean;
  isSuperAdmin: boolean;
  userCollegeId: string | null;
  createRouteTrigger: number;
  onReload: () => Promise<void>;
}) {
  const [subTab, setSubTab] = React.useState<"routes" | "vehicles" | "allocations" | "dues">("routes");

  // Route create/edit modal
  const [routeModalOpen, setRouteModalOpen] = React.useState(false);
  const [editingRoute, setEditingRoute] = React.useState<TransportRouteItem | null>(null);
  const [rtSaving, setRtSaving] = React.useState(false);
  const [rtError, setRtError] = React.useState<string | null>(null);
  const [rtForm, setRtForm] = React.useState({
    collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
    vehicleId: "",
    routeCode: "",
    routeName: "",
    vehicleNo: "",
    driverName: "",
    driverPhone: "",
    startPoint: "",
    endPoint: "",
    morningPickupTime: "",
    eveningDropTime: "",
    billingCycle: "YEAR" as BillingCycleValue,
    isActive: true,
    stopName: "",
    monthlyFee: "12000",
    pickupTime: "",
    dropTime: "",
    distanceKm: "",
  });

  // Stop create/edit modal
  const [stopRoute, setStopRoute] = React.useState<TransportRouteItem | null>(null);
  const [editingStop, setEditingStop] = React.useState<TransportStopItem | null>(null);
  const [stSaving, setStSaving] = React.useState(false);
  const [stError, setStError] = React.useState<string | null>(null);
  const [stForm, setStForm] = React.useState({
    stopName: "",
    pickupTime: "",
    dropTime: "",
    distanceKm: "",
    monthlyFee: "12000",
  });

  // Vehicle create/edit modal
  const [vehicleModalOpen, setVehicleModalOpen] = React.useState(false);
  const [editingVehicle, setEditingVehicle] = React.useState<VehicleItem | null>(null);
  const [vSaving, setVSaving] = React.useState(false);
  const [vError, setVError] = React.useState<string | null>(null);
  const [vForm, setVForm] = React.useState({
    collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
    vehicleNo: "",
    vehicleType: "BUS" as VehicleTypeValue,
    seatingCapacity: "40",
    driverName: "",
    driverPhone: "",
    driverLicenseNo: "",
    conductorName: "",
    conductorPhone: "",
    insuranceExpiry: "",
    fitnessExpiry: "",
    isActive: true,
  });

  // Allocate student modal
  const [allocRoute, setAllocRoute] = React.useState<TransportRouteItem | null>(null);
  const [aSaving, setASaving] = React.useState(false);
  const [aError, setAError] = React.useState<string | null>(null);
  const [aForm, setAForm] = React.useState({
    studentId: "",
    stopId: "",
    startDate: new Date().toISOString().slice(0, 10),
    linkFeeUnits: "1",
    customFeeAmount: "",
    remarks: "",
    createLinkedFee: true,
  });

  // Edit/Switch allocation modal
  const [editAlloc, setEditAlloc] = React.useState<{
    alloc: TransportAllocationItem;
    route: TransportRouteItem;
  } | null>(null);
  const [eaSaving, setEaSaving] = React.useState(false);
  const [eaError, setEaError] = React.useState<string | null>(null);
  const [eaForm, setEaForm] = React.useState({
    routeId: "",
    stopId: "",
    startDate: "",
    feeAmount: "0",
    remarks: "",
  });

  // Cancel allocation modal
  const [cancelTarget, setCancelTarget] = React.useState<{
    alloc: TransportAllocationItem;
    routeName: string;
  } | null>(null);
  const [cSaving, setCSaving] = React.useState(false);
  const [cReason, setCReason] = React.useState("");
  const [cCancelFee, setCCancelFee] = React.useState(true);
  const [cPermanent, setCPermanent] = React.useState(false);

  const prevTrigger = React.useRef(createRouteTrigger);
  React.useEffect(() => {
    if (createRouteTrigger !== prevTrigger.current) {
      prevTrigger.current = createRouteTrigger;
      openCreateRoute();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRouteTrigger]);

  const activeByStudent = React.useMemo(() => {
    const map = new Map<string, { alloc: TransportAllocationItem; route: TransportRouteItem }>();
    for (const rt of routes) {
      for (const a of rt.allocations) {
        if (a.isActive) map.set(a.studentId, { alloc: a, route: rt });
      }
    }
    return map;
  }, [routes]);

  const filteredRoutes = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return routes;
    return routes.filter(
      (rt) =>
        rt.routeName.toLowerCase().includes(q) ||
        rt.vehicleNo.toLowerCase().includes(q) ||
        rt.driverName.toLowerCase().includes(q) ||
        rt.stops.some((s) => s.stopName.toLowerCase().includes(q)) ||
        rt.allocations.some((a) =>
          a.student.fullName.toLowerCase().includes(q) ||
          a.student.enrollmentNo.toLowerCase().includes(q)
        )
    );
  }, [routes, search]);

  const flatAllocations = React.useMemo(() => {
    const rows: Array<{ alloc: TransportAllocationItem; route: TransportRouteItem }> = [];
    const q = search.trim().toLowerCase();
    for (const rt of routes) {
      for (const a of rt.allocations) {
        if (
          q &&
          !a.student.fullName.toLowerCase().includes(q) &&
          !a.student.enrollmentNo.toLowerCase().includes(q) &&
          !rt.routeName.toLowerCase().includes(q) &&
          !a.stop.stopName.toLowerCase().includes(q)
        ) continue;
        rows.push({ alloc: a, route: rt });
      }
    }
    return rows;
  }, [routes, search]);

  function openCreateRoute() {
    setEditingRoute(null);
    setRtError(null);
    setRtForm({
      collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
      vehicleId: "",
      routeCode: "",
      routeName: "",
      vehicleNo: "",
      driverName: "",
      driverPhone: "",
      startPoint: "",
      endPoint: "",
      morningPickupTime: "",
      eveningDropTime: "",
      billingCycle: "YEAR",
      isActive: true,
      stopName: "",
      monthlyFee: "12000",
      pickupTime: "",
      dropTime: "",
      distanceKm: "",
    });
    setRouteModalOpen(true);
  }

  function openEditRoute(rt: TransportRouteItem) {
    setEditingRoute(rt);
    setRtError(null);
    setRtForm({
      collegeId: rt.collegeId ?? "",
      vehicleId: rt.vehicleId ?? "",
      routeCode: rt.routeCode ?? "",
      routeName: rt.routeName,
      vehicleNo: rt.vehicleNo,
      driverName: rt.driverName,
      driverPhone: rt.driverPhone,
      startPoint: rt.startPoint ?? "",
      endPoint: rt.endPoint ?? "",
      morningPickupTime: rt.morningPickupTime ?? "",
      eveningDropTime: rt.eveningDropTime ?? "",
      billingCycle: rt.billingCycle ?? "YEAR",
      isActive: rt.isActive,
      stopName: "",
      monthlyFee: "12000",
      pickupTime: "",
      dropTime: "",
      distanceKm: "",
    });
    setRouteModalOpen(true);
  }

  async function saveRoute(e: React.FormEvent) {
    e.preventDefault();
    setRtError(null);
    setRtSaving(true);
    try {
      const url = editingRoute ? `/api/transport/${editingRoute.id}` : "/api/transport";
      const method = editingRoute ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rtForm,
          collegeId: rtForm.collegeId || null,
          vehicleId: rtForm.vehicleId || null,
          monthlyFee: rtForm.monthlyFee !== "" ? Number(rtForm.monthlyFee) : undefined,
          distanceKm: rtForm.distanceKm !== "" ? Number(rtForm.distanceKm) : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRtError(json.error || "Failed to save route.");
        toast.error(json.error || "Failed to save route.");
        return;
      }
      toast.success(editingRoute ? "Route updated!" : "Route created!");
      setRouteModalOpen(false);
      await onReload();
    } catch {
      setRtError("Network error while saving route.");
    } finally {
      setRtSaving(false);
    }
  }

  async function deleteRoute(rt: TransportRouteItem) {
    if (!confirm(`Delete route "${rt.routeName}"?`)) return;
    try {
      const res = await fetch(`/api/transport/${rt.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not delete route.");
        return;
      }
      toast.success("Route deleted.");
      await onReload();
    } catch {
      toast.error("Network error.");
    }
  }

  function openAddStop(rt: TransportRouteItem) {
    setStopRoute(rt);
    setEditingStop(null);
    setStError(null);
    setStForm({ stopName: "", pickupTime: "", dropTime: "", distanceKm: "", monthlyFee: "12000" });
  }

  function openEditStop(rt: TransportRouteItem, st: TransportStopItem) {
    setStopRoute(rt);
    setEditingStop(st);
    setStError(null);
    setStForm({
      stopName: st.stopName,
      pickupTime: st.pickupTime ?? "",
      dropTime: st.dropTime ?? "",
      distanceKm: st.distanceKm ? String(Number(st.distanceKm)) : "",
      monthlyFee: String(Number(st.monthlyFee)),
    });
  }

  async function saveStop(e: React.FormEvent) {
    e.preventDefault();
    if (!stopRoute) return;
    setStError(null);
    setStSaving(true);
    try {
      const url = editingStop ? `/api/transport/stops/${editingStop.id}` : "/api/transport";
      const method = editingStop ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingStop ? {} : { kind: "STOP", routeId: stopRoute.id }),
          stopName: stForm.stopName.trim(),
          pickupTime: stForm.pickupTime.trim(),
          dropTime: stForm.dropTime.trim(),
          distanceKm: stForm.distanceKm !== "" ? Number(stForm.distanceKm) : null,
          monthlyFee: Number(stForm.monthlyFee),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStError(json.error || "Could not save stop.");
        toast.error(json.error || "Could not save stop.");
        return;
      }
      toast.success(editingStop ? "Stop updated!" : "Stop added!");
      setStopRoute(null);
      setEditingStop(null);
      await onReload();
    } catch {
      setStError("Network error while saving stop.");
    } finally {
      setStSaving(false);
    }
  }

  async function reorderStop(stopId: string, direction: "UP" | "DOWN") {
    try {
      const res = await fetch(`/api/transport/stops/${stopId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction }),
      });
      if (!res.ok) {
        toast.error("Could not reorder stop.");
        return;
      }
      await onReload();
    } catch {
      toast.error("Network error.");
    }
  }

  async function deleteStop(st: TransportStopItem) {
    if (!confirm(`Delete stop "${st.stopName}"?`)) return;
    try {
      const res = await fetch(`/api/transport/stops/${st.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not delete stop.");
        return;
      }
      toast.success("Stop deleted.");
      await onReload();
    } catch {
      toast.error("Network error.");
    }
  }

  function openCreateVehicle() {
    setEditingVehicle(null);
    setVError(null);
    setVForm({
      collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
      vehicleNo: "",
      vehicleType: "BUS",
      seatingCapacity: "40",
      driverName: "",
      driverPhone: "",
      driverLicenseNo: "",
      conductorName: "",
      conductorPhone: "",
      insuranceExpiry: "",
      fitnessExpiry: "",
      isActive: true,
    });
    setVehicleModalOpen(true);
  }

  function openEditVehicle(v: VehicleItem) {
    setEditingVehicle(v);
    setVError(null);
    setVForm({
      collegeId: v.collegeId ?? "",
      vehicleNo: v.vehicleNo,
      vehicleType: v.vehicleType,
      seatingCapacity: String(v.seatingCapacity),
      driverName: v.driverName,
      driverPhone: v.driverPhone,
      driverLicenseNo: v.driverLicenseNo ?? "",
      conductorName: v.conductorName ?? "",
      conductorPhone: v.conductorPhone ?? "",
      insuranceExpiry: v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : "",
      fitnessExpiry: v.fitnessExpiry ? v.fitnessExpiry.slice(0, 10) : "",
      isActive: v.isActive,
    });
    setVehicleModalOpen(true);
  }

  async function saveVehicle(e: React.FormEvent) {
    e.preventDefault();
    setVError(null);
    setVSaving(true);
    try {
      const url = editingVehicle
        ? `/api/transport/vehicles/${editingVehicle.id}`
        : "/api/transport/vehicles";
      const method = editingVehicle ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...vForm,
          collegeId: vForm.collegeId || null,
          seatingCapacity: Number(vForm.seatingCapacity),
          insuranceExpiry: vForm.insuranceExpiry || null,
          fitnessExpiry: vForm.fitnessExpiry || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setVError(json.error || "Could not save vehicle.");
        toast.error(json.error || "Could not save vehicle.");
        return;
      }
      toast.success(editingVehicle ? "Vehicle updated!" : "Vehicle added!");
      setVehicleModalOpen(false);
      await onReload();
    } catch {
      setVError("Network error while saving vehicle.");
    } finally {
      setVSaving(false);
    }
  }

  async function deleteVehicle(v: VehicleItem) {
    if (!confirm(`Delete vehicle "${v.vehicleNo}"? Linked routes will stay intact.`)) return;
    try {
      const res = await fetch(`/api/transport/vehicles/${v.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not delete vehicle.");
        return;
      }
      toast.success("Vehicle deleted.");
      await onReload();
    } catch {
      toast.error("Network error.");
    }
  }

  function openAllocRoute(rt: TransportRouteItem) {
    const eligible = rt.collegeId
      ? students.filter((s) => s.collegeId === rt.collegeId)
      : students;
    const firstStop = rt.stops[0];
    setAError(null);
    setAForm({
      studentId: eligible[0]?.id ?? "",
      stopId: firstStop?.id ?? "",
      startDate: new Date().toISOString().slice(0, 10),
      linkFeeUnits: "1",
      customFeeAmount: firstStop ? String(Number(firstStop.monthlyFee)) : "0",
      remarks: "",
      createLinkedFee: true,
    });
    setAllocRoute(rt);
  }

  async function submitAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRoute) return;
    setAError(null);
    setASaving(true);
    try {
      const res = await fetch("/api/transport/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: allocRoute.id,
          stopId: aForm.stopId,
          studentId: aForm.studentId,
          startDate: aForm.startDate,
          linkFeeUnits: Number(aForm.linkFeeUnits || 1),
          customFeeAmount: aForm.customFeeAmount !== "" ? Number(aForm.customFeeAmount) : null,
          remarks: aForm.remarks.trim(),
          createLinkedFee: aForm.createLinkedFee,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAError(json.error || "Allocation failed.");
        toast.error(json.error || "Allocation failed.");
        return;
      }
      toast.success(
        aForm.createLinkedFee && json.linkedFeeAmount > 0
          ? `Bus Pass issued! Flexible fee ${formatINR(json.linkedFeeAmount)} linked to /fees.`
          : "Transport assigned!"
      );
      setAllocRoute(null);
      await onReload();
    } catch {
      setAError("Network error while assigning transport.");
    } finally {
      setASaving(false);
    }
  }

  function openEditAlloc(alloc: TransportAllocationItem, route: TransportRouteItem) {
    setEaError(null);
    setEaForm({
      routeId: route.id,
      stopId: alloc.stopId,
      startDate: alloc.startDate.slice(0, 10),
      feeAmount: String(Number(alloc.feeAmount || alloc.stop.monthlyFee)),
      remarks: alloc.remarks ?? "",
    });
    setEditAlloc({ alloc, route });
  }

  async function submitEditAlloc(e: React.FormEvent) {
    e.preventDefault();
    if (!editAlloc) return;
    setEaError(null);
    setEaSaving(true);
    try {
      const res = await fetch(`/api/transport/allocations/${editAlloc.alloc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: eaForm.routeId,
          stopId: eaForm.stopId,
          startDate: eaForm.startDate,
          feeAmount: Number(eaForm.feeAmount || 0),
          remarks: eaForm.remarks.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEaError(json.error || "Could not update allocation.");
        toast.error(json.error || "Could not update allocation.");
        return;
      }
      toast.success("Transport allocation updated!");
      setEditAlloc(null);
      await onReload();
    } catch {
      setEaError("Network error.");
    } finally {
      setEaSaving(false);
    }
  }

  async function submitCancelAlloc(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCSaving(true);
    try {
      const res = await fetch(`/api/transport/allocations/${cancelTarget.alloc.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancelReason: cReason.trim() || "Cancelled by Super Admin",
          cancelUnpaidFee: cCancelFee,
          permanent: cPermanent,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not cancel allocation.");
        return;
      }
      toast.success(json.feeNote ? `Transport cancelled! ${json.feeNote}` : "Transport cancelled!");
      setCancelTarget(null);
      setCReason("");
      setCPermanent(false);
      await onReload();
    } catch {
      toast.error("Network error.");
    } finally {
      setCSaving(false);
    }
  }

  const editTargetRoute = routes.find((rt) => rt.id === eaForm.routeId);
  const existingForAlloc = aForm.studentId ? activeByStudent.get(aForm.studentId) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "routes", label: `Routes & Stops (${routes.length})` },
              { id: "vehicles", label: `Vehicles & Drivers (${vehicles.length})` },
              { id: "allocations", label: `Student Allocations (${flatAllocations.length})` },
              { id: "dues", label: "Transport Dues" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                subTab === t.id
                  ? "bg-blue-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {canManage && subTab === "vehicles" && (
          <Button size="sm" onClick={openCreateVehicle}>
            <Plus className="h-3.5 w-3.5" /> Add Vehicle
          </Button>
        )}
      </div>

      {/* Sub-Tab: Routes & Stops */}
      {subTab === "routes" ? (
        filteredRoutes.length === 0 ? (
          <Card>
            <EmptyState
              title="No transport routes"
              description="Click + Route to create a bus route with stops, timings, and vehicle details."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredRoutes.map((rt) => {
              const canEdit = canManage && (rt.collegeId !== null || isSuperAdmin);
              const cap = rt.vehicle?.seatingCapacity ?? null;
              return (
                <Card key={rt.id} className="p-5 space-y-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-sm font-bold text-slate-900">
                          {rt.routeName}
                          {rt.routeCode ? ` (${rt.routeCode})` : ""}
                        </h2>
                        {rt.college ? (
                          <Badge variant="default">{rt.college.code}</Badge>
                        ) : (
                          <Badge variant="success">All Colleges / Common</Badge>
                        )}
                        {!rt.isActive && <Badge variant="danger">Inactive</Badge>}
                      </div>
                      <p className="text-slate-600">
                        <Truck className="inline h-3.5 w-3.5 mr-1 text-slate-400" />
                        <strong>{rt.vehicleNo}</strong> · Driver: {rt.driverName} ({rt.driverPhone})
                      </p>
                      <p className="text-slate-500">
                        Billing: <strong>{BILLING_LABEL[rt.billingCycle]}</strong>
                        {cap ? ` · Seats: ${rt.allocations.length}/${cap}` : ` · Riders: ${rt.allocations.length}`}
                        {rt.morningPickupTime || rt.eveningDropTime
                          ? ` · ${rt.morningPickupTime || "—"} / ${rt.eveningDropTime || "—"}`
                          : ""}
                      </p>
                      {(rt.startPoint || rt.endPoint) && (
                        <p className="text-slate-400">
                          {rt.startPoint || "Start"} → {rt.endPoint || "Campus"}
                        </p>
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditRoute(rt)}
                          title="Edit Route"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteRoute(rt)}
                          title="Delete Route"
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Stops List */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700">
                        Stops ({rt.stops.length})
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openAddStop(rt)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Add Stop
                        </button>
                      )}
                    </div>
                    {rt.stops.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">No stops added yet.</p>
                    ) : (
                      <div className="space-y-1">
                        {rt.stops.map((st, idx) => (
                          <div
                            key={st.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-slate-800 truncate">
                                {idx + 1}. {st.stopName}
                                {st.distanceKm ? ` (${Number(st.distanceKm)} km)` : ""}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {formatINR(st.monthlyFee)} / {BILLING_SHORT[rt.billingCycle]}
                                {st.pickupTime ? ` · Pickup ${st.pickupTime}` : ""}
                                {st.dropTime ? ` · Drop ${st.dropTime}` : ""}
                              </p>
                            </div>
                            {canEdit && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => reorderStop(st.id, "UP")}
                                  className="rounded p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                                  title="Move up"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === rt.stops.length - 1}
                                  onClick={() => reorderStop(st.id, "DOWN")}
                                  className="rounded p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                                  title="Move down"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditStop(rt, st)}
                                  className="rounded p-0.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                                  title="Edit stop"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteStop(st)}
                                  className="rounded p-0.5 text-slate-500 hover:text-red-700 cursor-pointer"
                                  title="Delete stop"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {canManage && rt.stops.length > 0 && rt.isActive && (
                    <Button size="sm" className="w-full" onClick={() => openAllocRoute(rt)}>
                      <Bus className="h-3.5 w-3.5" /> Assign Student (+ Bus Pass &amp; Fee)
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>
        )
      ) : subTab === "vehicles" ? (
        <Card>
          {vehicles.length === 0 ? (
            <EmptyState
              title="No vehicles registered"
              description="Add buses, mini-buses, or vans with driver license and insurance/fitness expiry tracking."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Vehicle</th>
                    <th className="px-4 py-3 font-medium">Driver / Conductor</th>
                    <th className="px-4 py-3 font-medium">Insurance Expiry</th>
                    <th className="px-4 py-3 font-medium">Fitness Expiry</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {canManage && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {vehicles.map((v) => {
                    const ins = getExpiryStatus(v.insuranceExpiry);
                    const fit = getExpiryStatus(v.fitnessExpiry);
                    const canEdit = canManage && (v.collegeId !== null || isSuperAdmin);
                    return (
                      <tr key={v.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{v.vehicleNo}</p>
                          <p className="text-slate-500">
                            {v.vehicleType.replace("_", " ")} · {v.seatingCapacity} seats ·{" "}
                            {v.college ? v.college.code : "Common"}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-800">{v.driverName} ({v.driverPhone})</p>
                          {v.driverLicenseNo && <p className="text-slate-500">DL: {v.driverLicenseNo}</p>}
                          {v.conductorName && (
                            <p className="text-slate-400">Cond: {v.conductorName} {v.conductorPhone ?? ""}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              ins.status === "EXPIRED"
                                ? "danger"
                                : ins.status === "SOON"
                                  ? "warning"
                                  : ins.status === "OK"
                                    ? "success"
                                    : "muted"
                            }
                          >
                            {(ins.status === "EXPIRED" || ins.status === "SOON") && (
                              <AlertTriangle className="inline h-3 w-3 mr-1" />
                            )}
                            {ins.label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              fit.status === "EXPIRED"
                                ? "danger"
                                : fit.status === "SOON"
                                  ? "warning"
                                  : fit.status === "OK"
                                    ? "success"
                                    : "muted"
                            }
                          >
                            {(fit.status === "EXPIRED" || fit.status === "SOON") && (
                              <AlertTriangle className="inline h-3 w-3 mr-1" />
                            )}
                            {fit.label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={v.isActive ? "success" : "danger"}>
                            {v.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {canEdit && (
                              <div className="inline-flex gap-1">
                                <Button size="sm" variant="outline" onClick={() => openEditVehicle(v)}>
                                  <Pencil className="h-3 w-3" /> Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-red-700 border-red-200 hover:bg-red-50"
                                  onClick={() => deleteVehicle(v)}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : subTab === "allocations" ? (
        <Card>
          {flatAllocations.length === 0 ? (
            <EmptyState
              title="No transport allocations"
              description="Assign a student from any route under Routes & Stops."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student / Pass</th>
                    <th className="px-4 py-3 font-medium">Route / Stop</th>
                    <th className="px-4 py-3 font-medium">Fee / Balance</th>
                    <th className="px-4 py-3 font-medium">Since</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {flatAllocations.map(({ alloc: a, route: rt }) => (
                    <tr key={a.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                        <p className="text-slate-500">
                          {a.student.enrollmentNo} · {a.student.college.code}
                          {a.passNo ? ` · ${a.passNo}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{rt.routeName} ({rt.vehicleNo})</p>
                        <p className="text-slate-500">Stop: {a.stop.stopName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">
                          {formatINR(a.feeAmount || a.stop.monthlyFee)} / {BILLING_SHORT[rt.billingCycle]}
                        </p>
                        {a.linkedFee && (
                          <p className="text-[11px] text-slate-500">
                            Paid {formatINR(a.linkedFee.paidAmount)} · Due{" "}
                            <span className="font-semibold text-amber-700">{formatINR(a.linkedFee.pendingAmount)}</span>
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                        {formatDate(a.startDate)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <a
                            href={`/api/pdf/bus-pass/${a.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <Download className="h-3 w-3" /> Bus Pass
                          </a>
                          {canManage && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => openEditAlloc(a, rt)}>
                                Edit / Switch
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-red-700 border-red-200 hover:bg-red-50"
                                onClick={() => {
                                  setCReason("");
                                  setCCancelFee(true);
                                  setCPermanent(false);
                                  setCancelTarget({ alloc: a, routeName: rt.routeName });
                                }}
                              >
                                Cancel
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          {flatAllocations.filter((x) => x.alloc.linkedFee).length === 0 ? (
            <EmptyState
              title="No linked transport fees"
              description="Assign a student with fee linking enabled to track dues here and in /fees."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Route / Fee Title</th>
                    <th className="px-4 py-3 font-medium text-right">Net Fee</th>
                    <th className="px-4 py-3 font-medium text-right">Paid</th>
                    <th className="px-4 py-3 font-medium text-right">Pending</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Collect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {flatAllocations
                    .filter((x) => x.alloc.linkedFee)
                    .map(({ alloc: a, route: rt }) => {
                      const fee = a.linkedFee!;
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                            <p className="text-slate-500">{a.student.enrollmentNo}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">{fee.title}</p>
                            <p className="text-slate-500">{rt.routeName} · {a.stop.stopName}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(fee.netAmount)}</td>
                          <td className="px-4 py-3 text-right text-emerald-700 font-semibold tabular-nums">{formatINR(fee.paidAmount)}</td>
                          <td className="px-4 py-3 text-right text-amber-700 font-bold tabular-nums">{formatINR(fee.pendingAmount)}</td>
                          <td className="px-4 py-3">
                            <Badge variant={fee.status === "PAID" ? "success" : fee.status === "PARTIAL" ? "warning" : "danger"}>
                              {fee.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link href="/fee-collection" className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100">
                              Open /fees →
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Route Create / Edit Modal */}
      <Modal
        open={routeModalOpen}
        onClose={() => !rtSaving && setRouteModalOpen(false)}
        title={editingRoute ? `Edit Route — ${editingRoute.routeName}` : "Create Transport Route"}
        size="lg"
      >
        <form onSubmit={saveRoute} className="space-y-4">
          {rtError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{rtError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {isSuperAdmin && (
              <div className="sm:col-span-2">
                <Label>College Scope</Label>
                <Select value={rtForm.collegeId} onChange={(e) => setRtForm({ ...rtForm, collegeId: e.target.value })}>
                  <option value="">All Colleges / Common (AMKA EduLink)</option>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                </Select>
              </div>
            )}
            <div>
              <Label>Route Name *</Label>
              <Input value={rtForm.routeName} onChange={(e) => setRtForm({ ...rtForm, routeName: e.target.value })} required />
            </div>
            <div>
              <Label>Route Code (optional)</Label>
              <Input placeholder="e.g. RT-01" value={rtForm.routeCode} onChange={(e) => setRtForm({ ...rtForm, routeCode: e.target.value })} />
            </div>
            <div>
              <Label>Assign Vehicle from Master</Label>
              <Select
                value={rtForm.vehicleId}
                onChange={(e) => {
                  const vid = e.target.value;
                  const v = vehicles.find((item) => item.id === vid);
                  setRtForm({
                    ...rtForm,
                    vehicleId: vid,
                    vehicleNo: v ? v.vehicleNo : rtForm.vehicleNo,
                    driverName: v ? v.driverName : rtForm.driverName,
                    driverPhone: v ? v.driverPhone : rtForm.driverPhone,
                  });
                }}
              >
                <option value="">Manual entry / None</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.vehicleNo} — {v.driverName} ({v.seatingCapacity} seats)</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Billing Cycle *</Label>
              <Select value={rtForm.billingCycle} onChange={(e) => setRtForm({ ...rtForm, billingCycle: e.target.value as BillingCycleValue })}>
                <option value="YEAR">Per Year (Annual)</option>
                <option value="SEMESTER">Per Semester</option>
                <option value="MONTH">Per Month</option>
              </Select>
            </div>
            <div>
              <Label>Vehicle No *</Label>
              <Input value={rtForm.vehicleNo} onChange={(e) => setRtForm({ ...rtForm, vehicleNo: e.target.value })} required />
            </div>
            <div>
              <Label>Driver Name *</Label>
              <Input value={rtForm.driverName} onChange={(e) => setRtForm({ ...rtForm, driverName: e.target.value })} required />
            </div>
            <div>
              <Label>Driver Phone *</Label>
              <Input value={rtForm.driverPhone} onChange={(e) => setRtForm({ ...rtForm, driverPhone: e.target.value })} required />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={rtForm.isActive ? "ACTIVE" : "INACTIVE"} onChange={(e) => setRtForm({ ...rtForm, isActive: e.target.value === "ACTIVE" })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
            <div>
              <Label>Start Point</Label>
              <Input value={rtForm.startPoint} onChange={(e) => setRtForm({ ...rtForm, startPoint: e.target.value })} />
            </div>
            <div>
              <Label>End Point</Label>
              <Input value={rtForm.endPoint} onChange={(e) => setRtForm({ ...rtForm, endPoint: e.target.value })} />
            </div>
            <div>
              <Label>Morning Pickup Time</Label>
              <Input placeholder="e.g. 07:30 AM" value={rtForm.morningPickupTime} onChange={(e) => setRtForm({ ...rtForm, morningPickupTime: e.target.value })} />
            </div>
            <div>
              <Label>Evening Drop Time</Label>
              <Input placeholder="e.g. 04:45 PM" value={rtForm.eveningDropTime} onChange={(e) => setRtForm({ ...rtForm, eveningDropTime: e.target.value })} />
            </div>
            {!editingRoute && (
              <>
                <div>
                  <Label>First Stop (optional)</Label>
                  <Input placeholder="e.g. Bus Stand" value={rtForm.stopName} onChange={(e) => setRtForm({ ...rtForm, stopName: e.target.value })} />
                </div>
                <div>
                  <Label>First Stop Fee (INR)</Label>
                  <Input type="number" min={0} value={rtForm.monthlyFee} onChange={(e) => setRtForm({ ...rtForm, monthlyFee: e.target.value })} />
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={rtSaving} onClick={() => setRouteModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={rtSaving}>{rtSaving ? "Saving..." : editingRoute ? "Update Route" : "Save Route"}</Button>
          </div>
        </form>
      </Modal>

      {/* Stop Create / Edit Modal */}
      <Modal
        open={Boolean(stopRoute)}
        onClose={() => !stSaving && setStopRoute(null)}
        title={editingStop ? `Edit Stop — ${editingStop.stopName}` : `Add Stop — ${stopRoute?.routeName ?? ""}`}
      >
        <form onSubmit={saveStop} className="space-y-4">
          {stError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{stError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <Label>Stop Name *</Label>
              <Input value={stForm.stopName} onChange={(e) => setStForm({ ...stForm, stopName: e.target.value })} required />
            </div>
            <div>
              <Label>Pickup Time</Label>
              <Input placeholder="e.g. 07:45 AM" value={stForm.pickupTime} onChange={(e) => setStForm({ ...stForm, pickupTime: e.target.value })} />
            </div>
            <div>
              <Label>Drop Time</Label>
              <Input placeholder="e.g. 05:00 PM" value={stForm.dropTime} onChange={(e) => setStForm({ ...stForm, dropTime: e.target.value })} />
            </div>
            <div>
              <Label>Distance (km)</Label>
              <Input type="number" step="0.1" min={0} value={stForm.distanceKm} onChange={(e) => setStForm({ ...stForm, distanceKm: e.target.value })} />
            </div>
            <div>
              <Label>Stop Fee (INR) *</Label>
              <Input type="number" min={0} value={stForm.monthlyFee} onChange={(e) => setStForm({ ...stForm, monthlyFee: e.target.value })} required />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={stSaving} onClick={() => setStopRoute(null)}>Cancel</Button>
            <Button type="submit" disabled={stSaving}>{stSaving ? "Saving..." : editingStop ? "Update Stop" : "Save Stop"}</Button>
          </div>
        </form>
      </Modal>

      {/* Vehicle Create / Edit Modal */}
      <Modal
        open={vehicleModalOpen}
        onClose={() => !vSaving && setVehicleModalOpen(false)}
        title={editingVehicle ? `Edit Vehicle — ${editingVehicle.vehicleNo}` : "Add Vehicle & Driver"}
        size="lg"
      >
        <form onSubmit={saveVehicle} className="space-y-4">
          {vError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{vError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {isSuperAdmin && (
              <div className="sm:col-span-2">
                <Label>College Scope</Label>
                <Select value={vForm.collegeId} onChange={(e) => setVForm({ ...vForm, collegeId: e.target.value })}>
                  <option value="">All Colleges / Common (AMKA EduLink)</option>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                </Select>
              </div>
            )}
            <div>
              <Label>Vehicle / Bus Number *</Label>
              <Input value={vForm.vehicleNo} onChange={(e) => setVForm({ ...vForm, vehicleNo: e.target.value })} required />
            </div>
            <div>
              <Label>Vehicle Type</Label>
              <Select value={vForm.vehicleType} onChange={(e) => setVForm({ ...vForm, vehicleType: e.target.value as VehicleTypeValue })}>
                <option value="BUS">Bus</option>
                <option value="MINI_BUS">Mini Bus</option>
                <option value="VAN">Van</option>
                <option value="TEMPO">Tempo</option>
              </Select>
            </div>
            <div>
              <Label>Seating Capacity *</Label>
              <Input type="number" min={1} max={120} value={vForm.seatingCapacity} onChange={(e) => setVForm({ ...vForm, seatingCapacity: e.target.value })} required />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={vForm.isActive ? "ACTIVE" : "INACTIVE"} onChange={(e) => setVForm({ ...vForm, isActive: e.target.value === "ACTIVE" })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
            <div>
              <Label>Driver Name *</Label>
              <Input value={vForm.driverName} onChange={(e) => setVForm({ ...vForm, driverName: e.target.value })} required />
            </div>
            <div>
              <Label>Driver Phone *</Label>
              <Input value={vForm.driverPhone} onChange={(e) => setVForm({ ...vForm, driverPhone: e.target.value })} required />
            </div>
            <div>
              <Label>Driver License No.</Label>
              <Input value={vForm.driverLicenseNo} onChange={(e) => setVForm({ ...vForm, driverLicenseNo: e.target.value })} />
            </div>
            <div>
              <Label>Conductor Name</Label>
              <Input value={vForm.conductorName} onChange={(e) => setVForm({ ...vForm, conductorName: e.target.value })} />
            </div>
            <div>
              <Label>Conductor Phone</Label>
              <Input value={vForm.conductorPhone} onChange={(e) => setVForm({ ...vForm, conductorPhone: e.target.value })} />
            </div>
            <div>
              <Label>Insurance Expiry Date</Label>
              <Input type="date" value={vForm.insuranceExpiry} onChange={(e) => setVForm({ ...vForm, insuranceExpiry: e.target.value })} />
            </div>
            <div>
              <Label>Fitness / Permit Expiry Date</Label>
              <Input type="date" value={vForm.fitnessExpiry} onChange={(e) => setVForm({ ...vForm, fitnessExpiry: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={vSaving} onClick={() => setVehicleModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={vSaving}>{vSaving ? "Saving..." : editingVehicle ? "Update Vehicle" : "Save Vehicle"}</Button>
          </div>
        </form>
      </Modal>

      {/* Allocate Student Transport Modal */}
      <Modal
        open={Boolean(allocRoute)}
        onClose={() => !aSaving && setAllocRoute(null)}
        title={`Assign Transport — ${allocRoute?.routeName ?? ""}`}
      >
        <form onSubmit={submitAllocate} className="space-y-4">
          {aError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{aError}</span>
            </div>
          )}
          {existingForAlloc && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              Already assigned to <strong>{existingForAlloc.route.routeName} ({existingForAlloc.alloc.stop.stopName})</strong>. Cancel or switch their existing pass first.
            </div>
          )}
          <div>
            <Label>Student *</Label>
            <Select value={aForm.studentId} onChange={(e) => setAForm({ ...aForm, studentId: e.target.value })} required>
              {(allocRoute?.collegeId ? students.filter((s) => s.collegeId === allocRoute.collegeId) : students).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.enrollmentNo}{s.college?.code ? ` · ${s.college.code}` : ""})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Boarding Stop *</Label>
            <Select
              value={aForm.stopId}
              onChange={(e) => {
                const st = allocRoute?.stops.find((x) => x.id === e.target.value);
                setAForm({
                  ...aForm,
                  stopId: e.target.value,
                  customFeeAmount: st ? String(Math.round(Number(st.monthlyFee) * Number(aForm.linkFeeUnits || 1))) : aForm.customFeeAmount,
                });
              }}
              required
            >
              {(allocRoute?.stops ?? []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.stopName} ({formatINR(st.monthlyFee)}/{allocRoute ? BILLING_SHORT[allocRoute.billingCycle] : "year"})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start Date *</Label>
              <Input type="date" value={aForm.startDate} onChange={(e) => setAForm({ ...aForm, startDate: e.target.value })} required />
            </div>
            <div>
              <Label>Fee Amount (INR)</Label>
              <Input type="number" min={0} value={aForm.customFeeAmount} onChange={(e) => setAForm({ ...aForm, customFeeAmount: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={aForm.createLinkedFee} onChange={(e) => setAForm({ ...aForm, createLinkedFee: e.target.checked })} className="h-4 w-4 rounded" />
            <span>Auto-create Flexible Partial Payment fee in <strong>/fees</strong></span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={aSaving} onClick={() => setAllocRoute(null)}>Cancel</Button>
            <Button type="submit" disabled={aSaving || Boolean(existingForAlloc)}>
              {aSaving ? "Assigning..." : "Assign & Issue Pass"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit / Switch Transport Modal */}
      <Modal
        open={Boolean(editAlloc)}
        onClose={() => !eaSaving && setEditAlloc(null)}
        title={`Edit / Switch Transport — ${editAlloc?.alloc.student.fullName ?? ""}`}
      >
        <form onSubmit={submitEditAlloc} className="space-y-4">
          {eaError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{eaError}</span>
            </div>
          )}
          <div>
            <Label>Route *</Label>
            <Select
              value={eaForm.routeId}
              onChange={(e) => {
                const rt = routes.find((r) => r.id === e.target.value);
                setEaForm({ ...eaForm, routeId: e.target.value, stopId: rt?.stops[0]?.id ?? "" });
              }}
              required
            >
              {routes.map((rt) => (
                <option key={rt.id} value={rt.id}>{rt.routeName} ({rt.vehicleNo})</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Stop *</Label>
            <Select value={eaForm.stopId} onChange={(e) => setEaForm({ ...eaForm, stopId: e.target.value })} required>
              {(editTargetRoute?.stops ?? []).map((st) => (
                <option key={st.id} value={st.id}>{st.stopName} ({formatINR(st.monthlyFee)})</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start Date</Label>
              <Input type="date" value={eaForm.startDate} onChange={(e) => setEaForm({ ...eaForm, startDate: e.target.value })} />
            </div>
            <div>
              <Label>Fee Amount (INR)</Label>
              <Input type="number" min={0} value={eaForm.feeAmount} onChange={(e) => setEaForm({ ...eaForm, feeAmount: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Remarks</Label>
            <Input value={eaForm.remarks} onChange={(e) => setEaForm({ ...eaForm, remarks: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={eaSaving} onClick={() => setEditAlloc(null)}>Cancel</Button>
            <Button type="submit" disabled={eaSaving}>{eaSaving ? "Updating..." : "Save Changes"}</Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Transport Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => !cSaving && setCancelTarget(null)}
        title={`Cancel Transport — ${cancelTarget?.alloc.student.fullName ?? ""}`}
        description={`Route: ${cancelTarget?.routeName ?? ""}`}
      >
        <form onSubmit={submitCancelAlloc} className="space-y-4">
          <div>
            <Label>Reason</Label>
            <Input value={cReason} onChange={(e) => setCReason(e.target.value)} placeholder="e.g. Discontinued bus service" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={cCancelFee} onChange={(e) => setCCancelFee(e.target.checked)} className="h-4 w-4 rounded" />
            <span>Remove linked unpaid transport fee from <strong>/fees</strong></span>
          </label>
          {isSuperAdmin && (
            <label className="flex items-center gap-2 text-xs text-red-700 cursor-pointer">
              <input type="checkbox" checked={cPermanent} onChange={(e) => setCPermanent(e.target.checked)} className="h-4 w-4 rounded" />
              <span>Permanently delete allocation record</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={cSaving} onClick={() => setCancelTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={cSaving} className="bg-red-600 hover:bg-red-700 text-white">
              {cSaving ? "Cancelling..." : "Confirm Cancel"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
