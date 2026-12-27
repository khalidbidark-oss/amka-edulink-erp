"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BedDouble,
  Building2,
  Bus,
  CheckCircle2,
  ClipboardCheck,
  DoorOpen,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  buildGatePassWhatsAppText,
  DEPOSIT_STATUS_LABELS,
  GATE_PASS_STATUS_META,
  GATE_PASS_TYPE_LABELS,
} from "@/lib/hostel-transport-2026";
import { cn, formatDate, formatINR } from "@/lib/utils";
import { TransportAndReportsTabs } from "./hostel-transport/ht-2026-transport-tabs";
import type {
  HtCollege,
  HtFaculty,
  HtFuelLog,
  HtGatePass,
  HtHostel,
  HtHostelAlloc,
  HtKpis,
  HtReportData,
  HtRoom,
  HtRoute,
  HtStudentOpt,
  HtVehicle,
} from "./hostel-transport/ht-2026-types";

type TabId = "matrix" | "allocs" | "gatepass" | "fleet" | "bus_allocs" | "reports";

function waHref(phone: string, text: string) {
  const digits = (phone || "").replace(/\D/g, "");
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`;
}

export function HostelTransportClient({
  userRole,
  isSuperAdmin,
  canManage,
  studentProfileId,
}: {
  userRole: string;
  isSuperAdmin: boolean;
  canManage: boolean;
  studentProfileId: string | null;
}) {
  const isStudent = userRole === "STUDENT";
  const [tab, setTab] = React.useState<TabId>("matrix");
  const [loading, setLoading] = React.useState(true);
  const [collegeFilter, setCollegeFilter] = React.useState("");

  const [colleges, setColleges] = React.useState<HtCollege[]>([]);
  const [faculty, setFaculty] = React.useState<HtFaculty[]>([]);
  const [students, setStudents] = React.useState<HtStudentOpt[]>([]);
  const [hostels, setHostels] = React.useState<HtHostel[]>([]);
  const [gatePasses, setGatePasses] = React.useState<HtGatePass[]>([]);
  const [vehicles, setVehicles] = React.useState<HtVehicle[]>([]);
  const [routes, setRoutes] = React.useState<HtRoute[]>([]);
  const [fuelLogs, setFuelLogs] = React.useState<HtFuelLog[]>([]);
  const [monthlySummary, setMonthlySummary] = React.useState<
    Array<{ vehicleNo: string; fuelTotal: number; maintenanceTotal: number; total: number }>
  >([]);
  const [reportData, setReportData] = React.useState<HtReportData | null>(null);
  const [kpis, setKpis] = React.useState<HtKpis>({
    occupiedBeds: 0,
    totalBeds: 0,
    vacancyPct: 0,
    inHostel: 0,
    currentlyOut: 0,
    overdueCount: 0,
    busAllocated: 0,
    totalBusSeats: 0,
    activeBuses: 0,
    complianceAlerts: 0,
  });

  const [selectedHostelId, setSelectedHostelId] = React.useState("");
  const [allocSearch, setAllocSearch] = React.useState("");

  // Modals: Hostel, Room, Allocate, Transfer, Vacate, GatePass
  const [hostelOpen, setHostelOpen] = React.useState(false);
  const [editingHostelId, setEditingHostelId] = React.useState<string | null>(null);
  const [hForm, setHForm] = React.useState({
    collegeId: "",
    hostelCode: "",
    name: "",
    type: "BOYS",
    wardenFacultyId: "",
    wardenName: "",
    wardenPhone: "",
    address: "",
    totalFloors: 2,
    defaultHostelFee: 40000,
    defaultMessFee: 0,
    securityDeposit: 5000,
    billingCycle: "YEAR",
  });
  const [savingH, setSavingH] = React.useState(false);

  const [roomOpen, setRoomOpen] = React.useState(false);
  const [rForm, setRForm] = React.useState({
    hostelId: "",
    roomNo: "",
    floor: "Ground Floor",
    roomType: "2-Sharing",
    acType: "Non-AC",
    capacity: 2,
    monthlyFee: 40000,
    monthlyMessFee: 0,
    billingCycle: "YEAR",
    status: "ACTIVE",
  });
  const [savingR, setSavingR] = React.useState(false);

  const [allocOpen, setAllocOpen] = React.useState(false);
  const [aForm, setAForm] = React.useState({
    studentId: "",
    roomId: "",
    bedNo: "",
    startDate: new Date().toISOString().slice(0, 10),
    customFeeAmount: "",
    messFee: "0",
    cautionDepositAmount: "0",
    depositStatus: "PENDING",
    emergencyGuardianName: "",
    guardianPhone: "",
    createLinkedFee: true,
    confirmGenderMismatch: false,
  });
  const [savingA, setSavingA] = React.useState(false);

  const [shiftTarget, setShiftTarget] = React.useState<{ alloc: HtHostelAlloc; room: HtRoom; hostel: HtHostel } | null>(null);
  const [shiftRoomId, setShiftRoomId] = React.useState("");
  const [shifting, setShifting] = React.useState(false);

  const [vacateTarget, setVacateTarget] = React.useState<{ alloc: HtHostelAlloc; hostelName: string; roomNo: string } | null>(null);
  const [vacateReason, setVacateReason] = React.useState("Course completed / Left hostel");
  const [vacateDepositStatus, setVacateDepositStatus] = React.useState("REFUNDED");
  const [vacateCancelFee, setVacateCancelFee] = React.useState(false);
  const [vacating, setVacating] = React.useState(false);

  const [gpOpen, setGpOpen] = React.useState(false);
  const [gpForm, setGpForm] = React.useState({
    allocationId: "",
    passType: "LOCAL_OUTING",
    outDatetime: new Date().toISOString().slice(0, 16),
    expectedReturnDatetime: new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 16),
    destination: "",
    reason: "",
    parentConsentVerified: false,
  });
  const [savingGP, setSavingGP] = React.useState(false);

  const loadAll = React.useCallback(async (colId?: string) => {
    setLoading(true);
    try {
      const qs = colId ? `?collegeId=${encodeURIComponent(colId)}` : "";
      const [metaRes, hRes, gpRes, vRes, rRes, fRes, repRes] = await Promise.all([
        fetch(`/api/hostel/meta${qs}`, { cache: "no-store" }),
        fetch(`/api/hostel${qs}`, { cache: "no-store" }),
        fetch(`/api/hostel/gate-passes${qs}`, { cache: "no-store" }),
        fetch(`/api/transport/vehicles${qs}`, { cache: "no-store" }),
        fetch(`/api/transport${qs}`, { cache: "no-store" }),
        fetch(`/api/transport/fuel-logs`, { cache: "no-store" }),
        fetch(`/api/hostel/reports${qs}`, { cache: "no-store" }),
      ]);
      const [meta, h, gp, v, r, f, rep] = await Promise.all([
        metaRes.json().catch(() => ({})),
        hRes.json().catch(() => ({})),
        gpRes.json().catch(() => ({})),
        vRes.json().catch(() => ({})),
        rRes.json().catch(() => ({})),
        fRes.json().catch(() => ({})),
        repRes.json().catch(() => ({})),
      ]);
      if (metaRes.ok) {
        setColleges(meta.colleges || []);
        setFaculty(meta.faculty || []);
        setStudents(meta.students || []);
        if (meta.kpis) setKpis(meta.kpis);
      }
      if (hRes.ok) {
        const list: HtHostel[] = h.data || [];
        setHostels(list);
        setSelectedHostelId((prev) => (prev && list.some((x) => x.id === prev) ? prev : list[0]?.id ?? ""));
      }
      if (gpRes.ok) setGatePasses(gp.data || []);
      if (vRes.ok) setVehicles(v.data || []);
      if (rRes.ok) setRoutes(r.data || []);
      if (fRes.ok) {
        setFuelLogs(f.data || []);
        setMonthlySummary(f.monthlySummary || []);
      }
      if (repRes.ok) setReportData(rep);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAll(collegeFilter);
  }, [loadAll, collegeFilter]);

  const selectedHostel = hostels.find((h) => h.id === selectedHostelId) ?? hostels[0] ?? null;

  const floorsGrouped = React.useMemo(() => {
    if (!selectedHostel) return [];
    const map = new Map<string, HtRoom[]>();
    for (const r of selectedHostel.rooms) {
      const f = r.floor?.trim() || "Ground Floor";
      const arr = map.get(f) ?? [];
      arr.push(r);
      map.set(f, arr);
    }
    return Array.from(map.entries());
  }, [selectedHostel]);

  const allActiveBoarders = React.useMemo(() => {
    const q = allocSearch.trim().toLowerCase();
    return hostels.flatMap((h) =>
      h.rooms.flatMap((r) =>
        r.allocations
          .filter(
            (a) =>
              !q ||
              a.student.fullName.toLowerCase().includes(q) ||
              a.student.enrollmentNo.toLowerCase().includes(q) ||
              h.name.toLowerCase().includes(q) ||
              r.roomNo.toLowerCase().includes(q)
          )
          .map((a) => ({ alloc: a, room: r, hostel: h }))
      )
    );
  }, [hostels, allocSearch]);

  const allRoomsFlat = React.useMemo(
    () => hostels.flatMap((h) => h.rooms.map((r) => ({ room: r, hostel: h }))),
    [hostels]
  );

  function openAllocateWithPreset(room: HtRoom, hostel: HtHostel, bedNo?: number) {
    setAForm({
      studentId: "",
      roomId: room.id,
      bedNo: bedNo ? String(bedNo) : "",
      startDate: new Date().toISOString().slice(0, 10),
      customFeeAmount: String(Number(room.monthlyFee) || Number(hostel.defaultHostelFee) || 0),
      messFee: String(Number(room.monthlyMessFee) || Number(hostel.defaultMessFee) || 0),
      cautionDepositAmount: String(Number(hostel.securityDeposit) || 0),
      depositStatus: "PENDING",
      emergencyGuardianName: "",
      guardianPhone: "",
      createLinkedFee: true,
      confirmGenderMismatch: false,
    });
    setAllocOpen(true);
  }

  async function saveHostel(e: React.FormEvent) {
    e.preventDefault();
    setSavingH(true);
    try {
      const url = editingHostelId ? `/api/hostel/${editingHostelId}` : "/api/hostel";
      const res = await fetch(url, {
        method: editingHostelId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...hForm,
          collegeId: hForm.collegeId || null,
          wardenFacultyId: hForm.wardenFacultyId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not save hostel.");
      toast.success(editingHostelId ? "Hostel updated!" : "Hostel created!");
      setHostelOpen(false);
      await loadAll(collegeFilter);
    } finally {
      setSavingH(false);
    }
  }

  async function deleteHostel(h: HtHostel) {
    if (!confirm(`Permanently delete "${h.name}"?`)) return;
    const res = await fetch(`/api/hostel/${h.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Cannot delete hostel.");
    toast.success("Hostel deleted.");
    await loadAll(collegeFilter);
  }

  async function saveRoom(e: React.FormEvent) {
    e.preventDefault();
    setSavingR(true);
    try {
      const res = await fetch("/api/hostel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "ROOM", ...rForm }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not create room.");
      toast.success("Room & Bed slots created!");
      setRoomOpen(false);
      await loadAll(collegeFilter);
    } finally {
      setSavingR(false);
    }
  }

  async function deleteRoom(room: HtRoom) {
    if (!confirm(`Delete Room ${room.roomNo}?`)) return;
    const res = await fetch(`/api/hostel/rooms/${room.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Cannot delete room.");
    toast.success("Room deleted.");
    await loadAll(collegeFilter);
  }

  async function toggleBedMaintenance(bedId: string, nextStatus: "VACANT" | "MAINTENANCE") {
    const res = await fetch("/api/hostel/beds", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bedId, status: nextStatus }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Could not update bed.");
    toast.success(json.message || "Bed status updated.");
    await loadAll(collegeFilter);
  }

  async function saveAllocation(e: React.FormEvent) {
    e.preventDefault();
    setSavingA(true);
    try {
      const res = await fetch("/api/hostel/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: aForm.roomId,
          studentId: aForm.studentId,
          bedNo: aForm.bedNo ? Number(aForm.bedNo) : undefined,
          startDate: aForm.startDate,
          customFeeAmount: aForm.customFeeAmount ? Number(aForm.customFeeAmount) : null,
          messFee: Number(aForm.messFee || 0),
          cautionDepositAmount: Number(aForm.cautionDepositAmount || 0),
          depositStatus: aForm.depositStatus,
          emergencyGuardianName: aForm.emergencyGuardianName,
          guardianPhone: aForm.guardianPhone,
          createLinkedFee: aForm.createLinkedFee,
          confirmGenderMismatch: aForm.confirmGenderMismatch,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 422 && json.requiresConfirm && isSuperAdmin) {
        if (confirm(`${json.error}\n\nProceed as Super Admin override?`)) {
          const retry = await fetch("/api/hostel/allocate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...aForm,
              bedNo: aForm.bedNo ? Number(aForm.bedNo) : undefined,
              customFeeAmount: aForm.customFeeAmount ? Number(aForm.customFeeAmount) : null,
              messFee: Number(aForm.messFee || 0),
              cautionDepositAmount: Number(aForm.cautionDepositAmount || 0),
              confirmGenderMismatch: true,
            }),
          });
          const rJson = await retry.json().catch(() => ({}));
          if (!retry.ok) return void toast.error(rJson.error || "Allocation failed.");
          toast.success("Bed allocated!");
          setAllocOpen(false);
          await loadAll(collegeFilter);
        }
        return;
      }
      if (!res.ok) return void toast.error(json.error || "Could not allocate bed.");
      toast.success("Hostel bed allocated & synced!");
      setAllocOpen(false);
      await loadAll(collegeFilter);
    } finally {
      setSavingA(false);
    }
  }

  async function submitShift(e: React.FormEvent) {
    e.preventDefault();
    if (!shiftTarget || !shiftRoomId) return;
    setShifting(true);
    try {
      const res = await fetch(`/api/hostel/allocations/${shiftTarget.alloc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SHIFT", targetRoomId: shiftRoomId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Transfer failed.");
      toast.success(json.message || "Student transferred!");
      setShiftTarget(null);
      await loadAll(collegeFilter);
    } finally {
      setShifting(false);
    }
  }

  async function submitVacate(e: React.FormEvent) {
    e.preventDefault();
    if (!vacateTarget) return;
    setVacating(true);
    try {
      const res = await fetch(`/api/hostel/allocations/${vacateTarget.alloc.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vacateReason,
          depositStatus: vacateDepositStatus,
          cancelUnpaidFee: vacateCancelFee,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not vacate bed.");
      toast.success(`Bed vacated! ${json.feeNote || ""}`);
      setVacateTarget(null);
      await loadAll(collegeFilter);
    } finally {
      setVacating(false);
    }
  }

  async function createGatePass(e: React.FormEvent) {
    e.preventDefault();
    setSavingGP(true);
    try {
      const res = await fetch("/api/hostel/gate-passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(gpForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not issue gate pass.");
      toast.success(json.message || "Gate pass issued!");
      setGpOpen(false);
      await loadAll(collegeFilter);
    } finally {
      setSavingGP(false);
    }
  }

  async function updateGatePass(id: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/hostel/gate-passes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Update failed.");
    toast.success(json.message || "Gate pass updated!");
    await loadAll(collegeFilter);
  }

  // Student Self-Service Read-Only Portal
  if (isStudent) {
    const myHostel = allActiveBoarders.find((b) => b.alloc.studentId === studentProfileId);
    const myBus = routes.flatMap((rt) =>
      rt.allocations.filter((a) => a.studentId === studentProfileId).map((a) => ({ route: rt, alloc: a }))
    )[0];
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">My Hostel &amp; Transport</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><BedDouble className="h-4 w-4 text-blue-900" /> Hostel Room</h2>
            {myHostel ? (
              <div className="text-xs space-y-1.5">
                <p className="font-bold text-base">{myHostel.hostel.name}</p>
                <p>Room <strong>{myHostel.room.roomNo}</strong> · Bed <strong>{myHostel.alloc.bedNo}</strong></p>
                <p>Warden: {myHostel.hostel.wardenName || "—"} ({myHostel.hostel.wardenPhone || "—"})</p>
                <a href={`/api/pdf/hostel-transport?type=allotment&id=${myHostel.alloc.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 font-semibold text-white">
                  <Download className="h-3.5 w-3.5" /> Allotment Slip PDF
                </a>
              </div>
            ) : <p className="text-xs text-slate-500">No active hostel allocation.</p>}
          </Card>
          <Card className="p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><Bus className="h-4 w-4 text-emerald-700" /> Bus Pass</h2>
            {myBus ? (
              <div className="text-xs space-y-1.5">
                <p className="font-bold text-base">{myBus.route.routeName}</p>
                <p>Stop: <strong>{myBus.alloc.stop.stopName}</strong> ({myBus.alloc.stop.pickupTime || "—"})</p>
                <p>Bus: {myBus.route.vehicleNo} · Driver: {myBus.route.driverName} ({myBus.route.driverPhone})</p>
                <a href={`/api/pdf/bus-pass/${myBus.alloc.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white">
                  <Download className="h-3.5 w-3.5" /> Download Bus Pass PDF
                </a>
              </div>
            ) : <p className="text-xs text-slate-500">No active transport pass.</p>}
          </Card>
        </div>
        {gatePasses.length > 0 && (
          <Card className="p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-900">My Gate Passes</h2>
            {gatePasses.map((gp) => (
              <div key={gp.id} className="flex items-center justify-between text-xs border-b border-slate-100 py-2">
                <span><strong>{gp.passNo}</strong> — {gp.destination} ({formatDate(gp.outDatetime)})</span>
                <a href={`/api/pdf/hostel-transport?type=gatepass&id=${gp.id}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 font-semibold hover:underline">PDF</a>
              </div>
            ))}
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="h-7 w-7 text-blue-900" /> Campus Hostel &amp; Transport Command Center
          </h1>
          <p className="text-sm text-slate-600">
            Visual bed matrix, gate pass &amp; parent WhatsApp alerts, fleet compliance, bus passes &amp; Fee Collection billing sync.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="h-9 text-xs w-56">
              <option value="">All Affiliated Colleges (Shared)</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={() => loadAll(collegeFilter)} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {/* 4 Live KPI Bento Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Hostel Occupancy</p>
            <p className="text-2xl font-bold text-blue-900 tabular-nums mt-0.5">{kpis.occupiedBeds} / {kpis.totalBeds}</p>
            <p className="text-[11px] text-emerald-700 font-semibold">{kpis.vacancyPct}% Vacant</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-900 flex items-center justify-center"><BedDouble className="h-5 w-5" /></div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Active Boarders &amp; Out-Pass</p>
            <p className="text-2xl font-bold text-indigo-800 tabular-nums mt-0.5">{kpis.inHostel} In</p>
            <p className="text-[11px] text-slate-600">{kpis.currentlyOut} Out · <span className={kpis.overdueCount > 0 ? "text-red-700 font-bold" : ""}>{kpis.overdueCount} Overdue</span></p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-800 flex items-center justify-center"><DoorOpen className="h-5 w-5" /></div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Transport Students &amp; Fleet</p>
            <p className="text-2xl font-bold text-emerald-800 tabular-nums mt-0.5">{kpis.busAllocated} / {kpis.totalBusSeats}</p>
            <p className="text-[11px] text-slate-600">{kpis.activeBuses} Active Buses</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center"><Bus className="h-5 w-5" /></div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Vehicle Compliance Alerts</p>
            <p className={cn("text-2xl font-bold tabular-nums mt-0.5", kpis.complianceAlerts > 0 ? "text-red-700" : "text-emerald-700")}>{kpis.complianceAlerts}</p>
            <p className="text-[11px] text-slate-600">Expiring within 30 days</p>
          </div>
          <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center", kpis.complianceAlerts > 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}><AlertTriangle className="h-5 w-5" /></div>
        </Card>
      </div>

      {/* 6 Clean Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: "matrix", label: "1. Buildings & Visual Bed Matrix", icon: BedDouble },
            { id: "allocs", label: "2. Hostel Allocations & Billing", icon: ClipboardCheck },
            { id: "gatepass", label: "3. Gate Pass & Out-Pass", icon: DoorOpen },
            { id: "fleet", label: "4. Fleet, Routes & Compliance", icon: Bus },
            { id: "bus_allocs", label: "5. Bus Allocations & Passes", icon: CheckCircle2 },
            { id: "reports", label: "6. Fee Summary & Reports", icon: FileBarChart2 },
          ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer",
                tab === t.id ? "bg-blue-900 text-white shadow-sm" : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Hostel Buildings & Visual Bed Matrix */}
      {tab === "matrix" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {hostels.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSelectedHostelId(h.id)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                    selectedHostel?.id === h.id ? "border-blue-700 bg-blue-50 text-blue-900" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  {h.name} ({h.type})
                </button>
              ))}
            </div>
            {canManage && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => { setEditingHostelId(null); setHForm({ collegeId: collegeFilter, hostelCode: "", name: "", type: "BOYS", wardenFacultyId: "", wardenName: "", wardenPhone: "", address: "", totalFloors: 2, defaultHostelFee: 40000, defaultMessFee: 0, securityDeposit: 5000, billingCycle: "YEAR" }); setHostelOpen(true); }}>
                  <Plus className="h-3.5 w-3.5" /> Add Hostel
                </Button>
                {selectedHostel && (
                  <Button size="sm" variant="outline" onClick={() => { setRForm({ hostelId: selectedHostel.id, roomNo: "", floor: "Ground Floor", roomType: "2-Sharing", acType: "Non-AC", capacity: 2, monthlyFee: Number(selectedHostel.defaultHostelFee) || 40000, monthlyMessFee: Number(selectedHostel.defaultMessFee) || 0, billingCycle: selectedHostel.billingCycle, status: "ACTIVE" }); setRoomOpen(true); }}>
                    <Plus className="h-3.5 w-3.5" /> Add Room
                  </Button>
                )}
              </div>
            )}
          </div>

          {!selectedHostel ? (
            <Card className="p-10 text-center text-sm text-slate-500">Create your first Hostel building to manage floors, rooms, and beds.</Card>
          ) : (
            <>
              <Card className="p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                <div className="text-xs">
                  <p className="text-base font-bold text-slate-900">{selectedHostel.name} {selectedHostel.hostelCode ? <span className="font-mono text-xs text-blue-800 ml-1">({selectedHostel.hostelCode})</span> : null}</p>
                  <p className="text-slate-600">{selectedHostel.type} · Warden: {selectedHostel.wardenName || "—"} ({selectedHostel.wardenPhone || "—"}) · Scope: {selectedHostel.college?.name || "All Affiliated Colleges (Shared)"}</p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Vacant (click to allot)</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Occupied</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Maintenance</span>
                  {canManage && (
                    <button type="button" onClick={() => {
                      setEditingHostelId(selectedHostel.id);
                      setHForm({
                        collegeId: selectedHostel.collegeId || "",
                        hostelCode: selectedHostel.hostelCode || "",
                        name: selectedHostel.name,
                        type: selectedHostel.type,
                        wardenFacultyId: selectedHostel.wardenFacultyId || "",
                        wardenName: selectedHostel.wardenName || "",
                        wardenPhone: selectedHostel.wardenPhone || "",
                        address: selectedHostel.address || "",
                        totalFloors: selectedHostel.totalFloors || 1,
                        defaultHostelFee: Number(selectedHostel.defaultHostelFee) || 0,
                        defaultMessFee: Number(selectedHostel.defaultMessFee) || 0,
                        securityDeposit: Number(selectedHostel.securityDeposit) || 0,
                        billingCycle: selectedHostel.billingCycle,
                      });
                      setHostelOpen(true);
                    }} className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
                  )}
                  {isSuperAdmin && (
                    <button type="button" onClick={() => deleteHostel(selectedHostel)} className="p-1.5 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                  )}
                </div>
              </Card>

              {floorsGrouped.length === 0 ? (
                <Card className="p-8 text-center text-xs text-slate-500">No rooms created in {selectedHostel.name} yet.</Card>
              ) : (
                floorsGrouped.map(([floorLabel, floorRooms]) => (
                  <div key={floorLabel} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">{floorLabel} ({floorRooms.length} rooms)</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {floorRooms.map((room) => {
                        const beds = room.beds && room.beds.length > 0
                          ? room.beds
                          : Array.from({ length: room.capacity }, (_, i) => ({
                              id: `${room.id}-b-${i + 1}`,
                              roomId: room.id,
                              bedNumber: i + 1,
                              bedLabel: `Bed ${i + 1}`,
                              status: room.allocations.some((a) => a.bedNo === i + 1) ? ("OCCUPIED" as const) : ("VACANT" as const),
                            }));
                        return (
                          <Card key={room.id} className="p-4 space-y-3">
                            <div className="flex items-start justify-between">
                              <div>
                                <p className="font-bold text-sm text-slate-900">Room {room.roomNo} <span className="text-xs font-normal text-slate-500">({room.roomType} · {room.acType})</span></p>
                                <p className="text-[11px] text-slate-600">{formatINR(room.monthlyFee)} / {room.billingCycle.toLowerCase()}</p>
                              </div>
                              {isSuperAdmin && (
                                <button type="button" onClick={() => deleteRoom(room)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {beds.map((bed) => {
                                const occAlloc = room.allocations.find((a) => a.bedNo === bed.bedNumber);
                                if (occAlloc) {
                                  return (
                                    <div key={bed.id} className="rounded-lg border border-blue-200 bg-blue-50 p-2 text-[11px] space-y-1">
                                      <div className="flex items-center justify-between">
                                        <strong className="text-blue-900">{bed.bedLabel}</strong>
                                        <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white">OCCUPIED</span>
                                      </div>
                                      <p className="font-semibold text-slate-900 truncate">{occAlloc.student.fullName}</p>
                                      <p className="text-[10px] text-slate-600 truncate">{occAlloc.student.course.code} · {occAlloc.student.enrollmentNo}</p>
                                      {canManage && (
                                        <div className="flex gap-1 pt-1">
                                          <button type="button" onClick={() => { setShiftTarget({ alloc: occAlloc, room, hostel: selectedHostel }); setShiftRoomId(""); }} className="text-[10px] font-semibold text-blue-800 hover:underline cursor-pointer">Shift</button>
                                          <span className="text-slate-300">|</span>
                                          <button type="button" onClick={() => { setVacateTarget({ alloc: occAlloc, hostelName: selectedHostel.name, roomNo: room.roomNo }); setVacateCancelFee(false); }} className="text-[10px] font-semibold text-red-700 hover:underline cursor-pointer">Vacate</button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                }
                                if (bed.status === "MAINTENANCE") {
                                  return (
                                    <button key={bed.id} type="button" disabled={!canManage} onClick={() => toggleBedMaintenance(bed.id, "VACANT")} className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-left text-[11px] cursor-pointer hover:bg-amber-100">
                                      <strong className="text-amber-900 block">{bed.bedLabel}</strong>
                                      <span className="text-[10px] text-amber-700 font-semibold">Maintenance (click to open)</span>
                                    </button>
                                  );
                                }
                                return (
                                  <div key={bed.id} className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[11px] flex flex-col justify-between gap-1">
                                    <button type="button" disabled={!canManage} onClick={() => openAllocateWithPreset(room, selectedHostel, bed.bedNumber)} className="text-left cursor-pointer hover:opacity-80">
                                      <strong className="text-emerald-900 block">{bed.bedLabel}</strong>
                                      <span className="text-[10px] text-emerald-700 font-semibold">Vacant · + Allocate</span>
                                    </button>
                                    {canManage && !bed.id.includes("-b-") && (
                                      <button type="button" onClick={() => toggleBedMaintenance(bed.id, "MAINTENANCE")} className="text-[9px] text-amber-700 text-left hover:underline cursor-pointer">Mark maintenance</button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: Hostel Allocations, Transfers & Billing Sync */}
      {tab === "allocs" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input placeholder="Search student, room, hostel..." value={allocSearch} onChange={(e) => setAllocSearch(e.target.value)} className="pl-8 h-8 w-64 text-xs" />
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/pdf/hostel-transport?type=hostel-roster${collegeFilter ? `&collegeId=${collegeFilter}` : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <Download className="h-3.5 w-3.5" /> Roster PDF
              </a>
              <a href={`/api/exports/hostel${collegeFilter ? `?collegeId=${collegeFilter}` : ""}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Roster Excel
              </a>
              {canManage && allRoomsFlat.length > 0 && (
                <Button size="sm" onClick={() => openAllocateWithPreset(allRoomsFlat[0].room, allRoomsFlat[0].hostel)}>
                  <Plus className="h-3.5 w-3.5" /> Allocate Hostel Bed
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Hostel / Room / Bed</th>
                  <th className="px-3 py-2">Check-In</th>
                  <th className="px-3 py-2 text-right">Rent + Mess</th>
                  <th className="px-3 py-2 text-right">Caution Deposit</th>
                  <th className="px-3 py-2 text-right">Hostel Dues</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allActiveBoarders.map(({ alloc, room, hostel }) => (
                  <tr key={alloc.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-slate-900">{alloc.student.fullName}</p>
                      <p className="text-[10px] text-slate-500">{alloc.student.enrollmentNo} · {alloc.student.course.name}</p>
                    </td>
                    <td className="px-3 py-2 font-semibold">{hostel.name}<span className="block text-[10px] font-normal text-slate-500">Room {room.roomNo} / Bed {alloc.bedNo}</span></td>
                    <td className="px-3 py-2">{formatDate(alloc.startDate)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(alloc.feeAmount)} + {formatINR(alloc.messFee)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(alloc.cautionDepositAmount)}<span className="block text-[10px] text-slate-500">{DEPOSIT_STATUS_LABELS[alloc.depositStatus] || alloc.depositStatus}</span></td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {alloc.linkedFee ? (
                        alloc.linkedFee.pendingAmount > 0 ? <strong className="text-amber-700">{formatINR(alloc.linkedFee.pendingAmount)}</strong> : <strong className="text-emerald-700">Paid</strong>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      <a href={`/api/pdf/hostel-transport?type=allotment&id=${alloc.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50">
                        <Download className="h-3 w-3" /> Slip PDF
                      </a>
                      {canManage && (
                        <>
                          <button type="button" onClick={() => { setShiftTarget({ alloc, room, hostel }); setShiftRoomId(""); }} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"><ArrowRightLeft className="h-3 w-3" /> Transfer</button>
                          <button type="button" onClick={() => { setVacateTarget({ alloc, hostelName: hostel.name, roomNo: room.roomNo }); setVacateCancelFee(false); }} className="inline-flex items-center gap-1 rounded bg-red-50 border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer"><LogOut className="h-3 w-3" /> Vacate</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {allActiveBoarders.length === 0 && (
                  <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No active hostel boarders found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: Gate Pass / Out-Pass & Parent WhatsApp */}
      {tab === "gatepass" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Hostel Gate Passes &amp; Out-Pass Control</h2>
              <p className="text-xs text-slate-600">Track student outings, verify parent consent, highlight overdue returns, and alert parents on WhatsApp.</p>
            </div>
            {canManage && allActiveBoarders.length > 0 && (
              <Button size="sm" onClick={() => { setGpForm((f) => ({ ...f, allocationId: allActiveBoarders[0].alloc.id, destination: "", reason: "", parentConsentVerified: false })); setGpOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> Issue Gate Pass
              </Button>
            )}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Pass No.</th>
                  <th className="px-3 py-2">Student &amp; Room</th>
                  <th className="px-3 py-2">Destination / Type</th>
                  <th className="px-3 py-2">Out → Expected Return</th>
                  <th className="px-3 py-2 text-center">Parent Consent</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gatePasses.map((gp) => {
                  const meta = GATE_PASS_STATUS_META[gp.effectiveStatus] ?? GATE_PASS_STATUS_META.PENDING;
                  const waText = buildGatePassWhatsAppText({
                    hostelName: gp.allocation.room.hostel.name,
                    studentName: gp.student.fullName,
                    enrollmentNo: gp.student.enrollmentNo,
                    passNo: gp.passNo,
                    passType: gp.passType,
                    destination: gp.destination,
                    outDatetime: gp.outDatetime,
                    expectedReturnDatetime: gp.expectedReturnDatetime,
                    status: meta.label,
                  });
                  return (
                    <tr key={gp.id} className={gp.effectiveStatus === "OVERDUE" ? "bg-red-50/50" : "hover:bg-slate-50/70"}>
                      <td className="px-3 py-2 font-mono font-bold text-blue-900">{gp.passNo}</td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-slate-900">{gp.student.fullName}</p>
                        <p className="text-[10px] text-slate-500">{gp.allocation.room.hostel.name} · Rm {gp.allocation.room.roomNo}</p>
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-semibold">{gp.destination}</p>
                        <p className="text-[10px] text-slate-500">{GATE_PASS_TYPE_LABELS[gp.passType] || gp.passType} · {gp.reason}</p>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-[11px]">
                        {new Date(gp.outDatetime).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                        <span className="block text-slate-500">→ {new Date(gp.expectedReturnDatetime).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <Badge variant={gp.parentConsentVerified ? "success" : "warning"}>{gp.parentConsentVerified ? "Verified ✓" : "Pending"}</Badge>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", meta.badgeClass)}>{meta.label}</span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        {canManage && gp.status === "PENDING" && (
                          <button type="button" onClick={() => updateGatePass(gp.id, { status: "APPROVED", parentConsentVerified: true })} className="rounded bg-blue-600 px-2 py-1 text-[10px] font-bold text-white cursor-pointer">Approve</button>
                        )}
                        {canManage && gp.status === "APPROVED" && (
                          <button type="button" onClick={() => updateGatePass(gp.id, { status: "OUT" })} className="rounded bg-amber-600 px-2 py-1 text-[10px] font-bold text-white cursor-pointer">Check Out</button>
                        )}
                        {canManage && (gp.status === "OUT" || gp.effectiveStatus === "OVERDUE") && (
                          <button type="button" onClick={() => updateGatePass(gp.id, { status: "RETURNED" })} className="rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white cursor-pointer">Returned</button>
                        )}
                        <a href={`/api/pdf/hostel-transport?type=gatepass&id=${gp.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold text-blue-900"><Download className="h-3 w-3" /> PDF</a>
                        <a href={waHref(gp.allocation.guardianPhone || gp.student.phone, waText)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white"><MessageCircle className="h-3 w-3" /> WA</a>
                      </td>
                    </tr>
                  );
                })}
                {gatePasses.length === 0 && (
                  <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No gate passes issued yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TABS 4, 5, 6 */}
      {(tab === "fleet" || tab === "bus_allocs" || tab === "reports") && (
        <TransportAndReportsTabs
          activeTab={tab}
          canManage={canManage}
          isSuperAdmin={isSuperAdmin}
          collegeFilter={collegeFilter}
          colleges={colleges}
          vehicles={vehicles}
          routes={routes}
          students={students}
          fuelLogs={fuelLogs}
          monthlySummary={monthlySummary}
          reportData={reportData}
          onReload={() => loadAll(collegeFilter)}
        />
      )}

      {/* Modal: Hostel */}
      <Modal open={hostelOpen} onClose={() => setHostelOpen(false)} title={editingHostelId ? "Edit Hostel" : "Create Hostel Building"} size="lg">
        <form onSubmit={saveHostel} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label>Hostel Name *</Label><Input required value={hForm.name} onChange={(e) => setHForm((f) => ({ ...f, name: e.target.value }))} className="mt-1" /></div>
            <div><Label>Hostel Code (Optional)</Label><Input placeholder="HST-001" value={hForm.hostelCode} onChange={(e) => setHForm((f) => ({ ...f, hostelCode: e.target.value }))} className="mt-1" /></div>
            <div><Label>Type *</Label><Select value={hForm.type} onChange={(e) => setHForm((f) => ({ ...f, type: e.target.value }))} className="mt-1"><option value="BOYS">Boys Hostel</option><option value="GIRLS">Girls Hostel</option><option value="COED">Co-Ed (Separate Wings)</option></Select></div>
            {isSuperAdmin && <div><Label>College Scope</Label><Select value={hForm.collegeId} onChange={(e) => setHForm((f) => ({ ...f, collegeId: e.target.value }))} className="mt-1"><option value="">All Colleges / Shared (AMKA EduLink)</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>}
            <div><Label>Warden (from Faculty/Staff)</Label><Select value={hForm.wardenFacultyId} onChange={(e) => {
              const fac = faculty.find((x) => x.id === e.target.value);
              setHForm((f) => ({ ...f, wardenFacultyId: e.target.value, wardenName: fac?.fullName || f.wardenName, wardenPhone: fac?.phone || f.wardenPhone }));
            }} className="mt-1"><option value="">Custom / Manual...</option>{faculty.map((x) => <option key={x.id} value={x.id}>{x.fullName} ({x.designation})</option>)}</Select></div>
            <div><Label>Warden Phone</Label><Input value={hForm.wardenPhone} onChange={(e) => setHForm((f) => ({ ...f, wardenPhone: e.target.value }))} className="mt-1" /></div>
            <div><Label>Warden Name</Label><Input value={hForm.wardenName} onChange={(e) => setHForm((f) => ({ ...f, wardenName: e.target.value }))} className="mt-1" /></div>
            <div><Label>Total Floors</Label><Input type="number" min={1} value={hForm.totalFloors} onChange={(e) => setHForm((f) => ({ ...f, totalFloors: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Default Room Fee (INR)</Label><Input type="number" min={0} value={hForm.defaultHostelFee} onChange={(e) => setHForm((f) => ({ ...f, defaultHostelFee: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Billing Cycle</Label><Select value={hForm.billingCycle} onChange={(e) => setHForm((f) => ({ ...f, billingCycle: e.target.value }))} className="mt-1"><option value="YEAR">Per Year (Annual)</option><option value="SEMESTER">Per Semester</option><option value="MONTH">Per Month</option></Select></div>
            <div><Label>Default Mess Fee</Label><Input type="number" min={0} value={hForm.defaultMessFee} onChange={(e) => setHForm((f) => ({ ...f, defaultMessFee: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Caution Deposit</Label><Input type="number" min={0} value={hForm.securityDeposit} onChange={(e) => setHForm((f) => ({ ...f, securityDeposit: Number(e.target.value) }))} className="mt-1" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setHostelOpen(false)}>Cancel</Button><Button type="submit" disabled={savingH}>{savingH ? "Saving..." : "Save Hostel"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Room */}
      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Add Hostel Room & Auto-Generate Beds" size="md">
        <form onSubmit={saveRoom} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Room Number *</Label><Input required placeholder="101" value={rForm.roomNo} onChange={(e) => setRForm((f) => ({ ...f, roomNo: e.target.value }))} className="mt-1" /></div>
            <div><Label>Floor Label *</Label><Input required placeholder="1st Floor" value={rForm.floor} onChange={(e) => setRForm((f) => ({ ...f, floor: e.target.value }))} className="mt-1" /></div>
            <div><Label>Room Type</Label><Select value={rForm.roomType} onChange={(e) => setRForm((f) => ({ ...f, roomType: e.target.value }))} className="mt-1"><option>Single</option><option>2-Sharing</option><option>3-Sharing</option><option>4-Sharing</option><option>Dormitory</option></Select></div>
            <div><Label>AC / Non-AC</Label><Select value={rForm.acType} onChange={(e) => setRForm((f) => ({ ...f, acType: e.target.value }))} className="mt-1"><option value="Non-AC">Non-AC</option><option value="AC">AC</option></Select></div>
            <div><Label>Bed Capacity *</Label><Input type="number" required min={1} max={30} value={rForm.capacity} onChange={(e) => setRForm((f) => ({ ...f, capacity: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Room Rent (INR) *</Label><Input type="number" required min={0} value={rForm.monthlyFee} onChange={(e) => setRForm((f) => ({ ...f, monthlyFee: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Mess Fee (INR)</Label><Input type="number" min={0} value={rForm.monthlyMessFee} onChange={(e) => setRForm((f) => ({ ...f, monthlyMessFee: Number(e.target.value) }))} className="mt-1" /></div>
            <div><Label>Billing Cycle</Label><Select value={rForm.billingCycle} onChange={(e) => setRForm((f) => ({ ...f, billingCycle: e.target.value }))} className="mt-1"><option value="YEAR">Per Year</option><option value="SEMESTER">Per Semester</option><option value="MONTH">Per Month</option></Select></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setRoomOpen(false)}>Cancel</Button><Button type="submit" disabled={savingR}>{savingR ? "Creating..." : "Create Room & Beds"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Allocate Hostel Bed */}
      <Modal open={allocOpen} onClose={() => setAllocOpen(false)} title="Allocate Hostel Bed" size="lg">
        <form onSubmit={saveAllocation} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Label>Select Active Student (without existing bed) *</Label>
              <Select required value={aForm.studentId} onChange={(e) => setAForm((f) => ({ ...f, studentId: e.target.value }))} className="mt-1">
                <option value="">Choose student...</option>
                {students.filter((s) => s.hostelAllocations.length === 0).map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNo}) — {s.gender || "?"} · {s.college.code}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Hostel Room *</Label>
              <Select required value={aForm.roomId} onChange={(e) => setAForm((f) => ({ ...f, roomId: e.target.value }))} className="mt-1">
                {allRoomsFlat.map(({ room, hostel }) => (
                  <option key={room.id} value={room.id}>{hostel.name} — Room {room.roomNo} ({room.capacity - room.allocations.length} free)</option>
                ))}
              </Select>
            </div>
            <div><Label>Bed No. (Optional)</Label><Input type="number" min={1} placeholder="Auto-pick vacant" value={aForm.bedNo} onChange={(e) => setAForm((f) => ({ ...f, bedNo: e.target.value }))} className="mt-1" /></div>
            <div><Label>Check-In Date *</Label><Input type="date" required value={aForm.startDate} onChange={(e) => setAForm((f) => ({ ...f, startDate: e.target.value }))} className="mt-1" /></div>
            <div><Label>Room Rent Fee (INR)</Label><Input type="number" min={0} value={aForm.customFeeAmount} onChange={(e) => setAForm((f) => ({ ...f, customFeeAmount: e.target.value }))} className="mt-1" /></div>
            <div><Label>Mess Fee (INR)</Label><Input type="number" min={0} value={aForm.messFee} onChange={(e) => setAForm((f) => ({ ...f, messFee: e.target.value }))} className="mt-1" /></div>
            <div><Label>Caution Deposit (INR)</Label><Input type="number" min={0} value={aForm.cautionDepositAmount} onChange={(e) => setAForm((f) => ({ ...f, cautionDepositAmount: e.target.value }))} className="mt-1" /></div>
            <div><Label>Emergency Guardian Name</Label><Input value={aForm.emergencyGuardianName} onChange={(e) => setAForm((f) => ({ ...f, emergencyGuardianName: e.target.value }))} className="mt-1" /></div>
            <div><Label>Emergency Guardian Phone</Label><Input value={aForm.guardianPhone} onChange={(e) => setAForm((f) => ({ ...f, guardianPhone: e.target.value }))} className="mt-1" /></div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={aForm.createLinkedFee} onChange={(e) => setAForm((f) => ({ ...f, createLinkedFee: e.target.checked }))} className="h-4 w-4 rounded" />
            Auto-add Hostel &amp; Mess Fee to Student Fee Ledger (/fee-collection)
          </label>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setAllocOpen(false)}>Cancel</Button><Button type="submit" disabled={savingA}>{savingA ? "Allocating..." : "Allocate Bed"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Shift / Transfer Room */}
      <Modal open={Boolean(shiftTarget)} onClose={() => setShiftTarget(null)} title="Transfer Student to Another Room" size="md">
        <form onSubmit={submitShift} className="space-y-3 text-xs">
          <p>Moving <strong>{shiftTarget?.alloc.student.fullName}</strong> from {shiftTarget?.hostel.name} Room {shiftTarget?.room.roomNo} / Bed {shiftTarget?.alloc.bedNo}.</p>
          <div>
            <Label>Target Room *</Label>
            <Select required value={shiftRoomId} onChange={(e) => setShiftRoomId(e.target.value)} className="mt-1">
              <option value="">Choose target room...</option>
              {allRoomsFlat.filter(({ room }) => room.id !== shiftTarget?.room.id && room.allocations.length < room.capacity).map(({ room, hostel }) => (
                <option key={room.id} value={room.id}>{hostel.name} — Room {room.roomNo} ({room.capacity - room.allocations.length} free)</option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setShiftTarget(null)}>Cancel</Button><Button type="submit" disabled={shifting}>{shifting ? "Transferring..." : "Transfer Room"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Vacate */}
      <Modal open={Boolean(vacateTarget)} onClose={() => setVacateTarget(null)} title="Vacate Hostel Bed" size="md">
        <form onSubmit={submitVacate} className="space-y-3 text-xs">
          <p>Check out <strong>{vacateTarget?.alloc.student.fullName}</strong> from {vacateTarget?.hostelName} Room {vacateTarget?.roomNo}?</p>
          <div><Label>Vacate Reason</Label><Input value={vacateReason} onChange={(e) => setVacateReason(e.target.value)} className="mt-1" /></div>
          <div><Label>Caution Deposit Settlement</Label><Select value={vacateDepositStatus} onChange={(e) => setVacateDepositStatus(e.target.value)} className="mt-1"><option value="REFUNDED">Refunded</option><option value="ADJUSTED">Adjusted Against Dues</option><option value="PENDING">Pending Settlement</option></Select></div>
          <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={vacateCancelFee} onChange={(e) => setVacateCancelFee(e.target.checked)} className="h-4 w-4 rounded" /> Also cancel unpaid linked hostel fee (paid fees are always preserved)</label>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setVacateTarget(null)}>Cancel</Button><Button type="submit" variant="destructive" disabled={vacating}>{vacating ? "Vacating..." : "Confirm Check-Out"}</Button></div>
        </form>
      </Modal>

      {/* Modal: Issue Gate Pass */}
      <Modal open={gpOpen} onClose={() => setGpOpen(false)} title="Issue Hostel Gate Pass / Out-Pass" size="md">
        <form onSubmit={createGatePass} className="space-y-3 text-xs">
          <div>
            <Label>Hostel Boarder *</Label>
            <Select required value={gpForm.allocationId} onChange={(e) => setGpForm((f) => ({ ...f, allocationId: e.target.value }))} className="mt-1">
              {allActiveBoarders.map(({ alloc, hostel, room }) => (
                <option key={alloc.id} value={alloc.id}>{alloc.student.fullName} — {hostel.name} Rm {room.roomNo}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Pass Type</Label><Select value={gpForm.passType} onChange={(e) => setGpForm((f) => ({ ...f, passType: e.target.value }))} className="mt-1">{Object.entries(GATE_PASS_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
            <div><Label>Destination *</Label><Input required placeholder="e.g., Bidar Market / Home" value={gpForm.destination} onChange={(e) => setGpForm((f) => ({ ...f, destination: e.target.value }))} className="mt-1" /></div>
            <div><Label>Out Date &amp; Time *</Label><Input type="datetime-local" required value={gpForm.outDatetime} onChange={(e) => setGpForm((f) => ({ ...f, outDatetime: e.target.value }))} className="mt-1" /></div>
            <div><Label>Expected Return *</Label><Input type="datetime-local" required value={gpForm.expectedReturnDatetime} onChange={(e) => setGpForm((f) => ({ ...f, expectedReturnDatetime: e.target.value }))} className="mt-1" /></div>
          </div>
          <div><Label>Reason *</Label><Input required placeholder="Reason for leaving hostel" value={gpForm.reason} onChange={(e) => setGpForm((f) => ({ ...f, reason: e.target.value }))} className="mt-1" /></div>
          <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={gpForm.parentConsentVerified} onChange={(e) => setGpForm((f) => ({ ...f, parentConsentVerified: e.target.checked }))} className="h-4 w-4 rounded" /> Parent Consent Verified (auto-approves pass)</label>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setGpOpen(false)}>Cancel</Button><Button type="submit" disabled={savingGP}>{savingGP ? "Issuing..." : "Issue Gate Pass"}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
