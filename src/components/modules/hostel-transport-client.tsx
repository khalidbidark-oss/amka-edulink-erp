"use client";

import * as React from "react";
import {
  AlertTriangle,
  BedDouble,
  Bus,
  Download,
  IndianRupee,
  Plus,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/inputs";
import { ErrorAlert, StatCard, TableSkeleton } from "@/components/states/states";
import { formatINR } from "@/lib/utils";
import { HostelSection } from "./hostel-transport/hostel-section";
import { TransportSection } from "./hostel-transport/transport-section";
import {
  getExpiryStatus,
  type CollegeOption,
  type HostelItem,
  type StudentOption,
  type TransportRouteItem,
  type VehicleItem,
} from "./hostel-transport/types";

export function HostelTransportClient({
  canManage,
  isSuperAdmin,
  userCollegeId,
  colleges,
}: {
  canManage: boolean;
  isSuperAdmin: boolean;
  userCollegeId: string | null;
  colleges: CollegeOption[];
}) {
  const [tab, setTab] = React.useState<"hostel" | "transport">("hostel");
  const [hostels, setHostels] = React.useState<HostelItem[]>([]);
  const [routes, setRoutes] = React.useState<TransportRouteItem[]>([]);
  const [vehicles, setVehicles] = React.useState<VehicleItem[]>([]);
  const [students, setStudents] = React.useState<StudentOption[]>([]);
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [hostelCreateTrigger, setHostelCreateTrigger] = React.useState(0);
  const [routeCreateTrigger, setRouteCreateTrigger] = React.useState(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = collegeFilter ? `?collegeId=${encodeURIComponent(collegeFilter)}` : "";
      const [hRes, tRes, vRes] = await Promise.all([
        fetch(`/api/hostel${qs}`, { cache: "no-store" }),
        fetch(`/api/transport${qs}`, { cache: "no-store" }),
        fetch(`/api/transport/vehicles${qs}`, { cache: "no-store" }),
      ]);
      const hJson = await hRes.json();
      if (!hRes.ok) throw new Error(hJson.error || "Failed to load hostels");
      setHostels(hJson.data ?? []);

      const tJson = await tRes.json();
      if (!tRes.ok) throw new Error(tJson.error || "Failed to load transport routes");
      setRoutes(tJson.data ?? []);

      const vJson = await vRes.json();
      if (vRes.ok) setVehicles(vJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while loading data");
    } finally {
      setLoading(false);
    }
  }, [collegeFilter]);

  React.useEffect(() => {
    load();
  }, [load]);

  React.useEffect(() => {
    if (!canManage) return;
    fetch("/api/students?limit=500", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setStudents((j.data ?? []) as StudentOption[]))
      .catch(() => undefined);
  }, [canManage]);

  // Top KPI aggregates
  const kpis = React.useMemo(() => {
    let totalBeds = 0;
    let occupiedBeds = 0;
    let hostelDues = 0;
    for (const h of hostels) {
      for (const r of h.rooms) {
        totalBeds += r.capacity;
        occupiedBeds += r.allocations.length;
        for (const a of r.allocations) {
          hostelDues += a.linkedFee?.pendingAmount ?? 0;
        }
      }
    }

    let transportRiders = 0;
    let transportDues = 0;
    for (const rt of routes) {
      transportRiders += rt.allocations.length;
      for (const a of rt.allocations) {
        transportDues += a.linkedFee?.pendingAmount ?? 0;
      }
    }

    let expiringDocs = 0;
    for (const v of vehicles) {
      const ins = getExpiryStatus(v.insuranceExpiry).status;
      const fit = getExpiryStatus(v.fitnessExpiry).status;
      if (ins === "EXPIRED" || ins === "SOON" || fit === "EXPIRED" || fit === "SOON") {
        expiringDocs += 1;
      }
    }

    return { totalBeds, occupiedBeds, hostelDues, transportRiders, transportDues, expiringDocs };
  }, [hostels, routes, vehicles]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Hostel &amp; Transport
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Full management for shared &amp; college-specific hostels, rooms, beds, fleet, routes, stops &amp; flexible fees.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/exports/hostel${collegeFilter ? `?collegeId=${encodeURIComponent(collegeFilter)}` : ""}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Hostel Excel
          </a>
          <a
            href={`/api/exports/transport${collegeFilter ? `?collegeId=${encodeURIComponent(collegeFilter)}` : ""}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Transport Excel
          </a>
          {canManage && (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setTab("hostel");
                  setHostelCreateTrigger((n) => n + 1);
                }}
              >
                <Plus className="h-4 w-4" /> Hostel
              </Button>
              <Button
                onClick={() => {
                  setTab("transport");
                  setRouteCreateTrigger((n) => n + 1);
                }}
              >
                <Plus className="h-4 w-4" /> Route
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Hostel Bed Occupancy"
          value={`${kpis.occupiedBeds} / ${kpis.totalBeds}`}
          hint={`${hostels.length} hostel(s) configured`}
          icon={<BedDouble className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Transport Riders"
          value={String(kpis.transportRiders)}
          hint={`${routes.length} route(s) · ${vehicles.length} vehicle(s)`}
          icon={<Bus className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          label="Pending Hostel + Bus Dues"
          value={formatINR(kpis.hostelDues + kpis.transportDues)}
          hint={`Hostel ${formatINR(kpis.hostelDues)} · Bus ${formatINR(kpis.transportDues)}`}
          icon={<IndianRupee className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Fleet Doc Alerts"
          value={String(kpis.expiringDocs)}
          hint="Insurance / fitness expiring ≤ 30d"
          icon={<AlertTriangle className="h-5 w-5" />}
          accent={kpis.expiringDocs > 0 ? "amber" : "emerald"}
        />
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      {/* Main Tab Bar + Search / College Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <Button
            variant={tab === "hostel" ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab("hostel")}
          >
            <BedDouble className="h-4 w-4" /> Hostels ({hostels.length})
          </Button>
          <Button
            variant={tab === "transport" ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab("transport")}
          >
            <Bus className="h-4 w-4" /> Transport ({routes.length})
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search hostel, room, student, route..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 sm:w-64"
            />
          </div>
          {isSuperAdmin && (
            <Select
              value={collegeFilter}
              onChange={(e) => setCollegeFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="">All Colleges + Common</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      {loading ? (
        <Card>
          <TableSkeleton rows={4} cols={5} />
        </Card>
      ) : tab === "hostel" ? (
        <HostelSection
          hostels={hostels}
          students={students}
          colleges={colleges}
          search={search}
          canManage={canManage}
          isSuperAdmin={isSuperAdmin}
          userCollegeId={userCollegeId}
          createTrigger={hostelCreateTrigger}
          onReload={load}
        />
      ) : (
        <TransportSection
          routes={routes}
          vehicles={vehicles}
          students={students}
          colleges={colleges}
          search={search}
          canManage={canManage}
          isSuperAdmin={isSuperAdmin}
          userCollegeId={userCollegeId}
          createRouteTrigger={routeCreateTrigger}
          onReload={load}
        />
      )}
    </div>
  );
}
