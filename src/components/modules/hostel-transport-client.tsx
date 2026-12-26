"use client";

import * as React from "react";
import { Plus, BedDouble, Bus, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorAlert, TableSkeleton } from "@/components/states/states";
import { formatINR } from "@/lib/utils";

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

interface StudentOption {
  id: string;
  fullName: string;
  enrollmentNo: string;
  collegeId: string;
  college?: { code: string };
}

interface HostelRow {
  id: string;
  collegeId: string | null;
  name: string;
  type: string;
  address: string | null;
  college: { id: string; name: string; code: string } | null;
  rooms: Array<{
    id: string;
    roomNo: string;
    capacity: number;
    monthlyFee: string;
    allocations: Array<{
      id: string;
      bedNo: number;
      student: { fullName: string; enrollmentNo: string; college?: { code: string } };
    }>;
  }>;
}

interface RouteRow {
  id: string;
  collegeId: string | null;
  routeName: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  college: { id: string; name: string; code: string } | null;
  stops: Array<{ id: string; stopName: string; monthlyFee: string }>;
  allocations: Array<{
    id: string;
    student: { fullName: string; enrollmentNo?: string; college?: { code: string } };
    stop: { stopName: string };
  }>;
}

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
  const [hostels, setHostels] = React.useState<HostelRow[]>([]);
  const [routes, setRoutes] = React.useState<RouteRow[]>([]);
  const [students, setStudents] = React.useState<StudentOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Allocation modals
  const [allocRoom, setAllocRoom] = React.useState<{
    roomId: string;
    collegeId: string | null;
    label: string;
  } | null>(null);
  const [allocRoute, setAllocRoute] = React.useState<RouteRow | null>(null);
  const [studentId, setStudentId] = React.useState("");
  const [stopId, setStopId] = React.useState("");
  const [months, setMonths] = React.useState("6");
  const [allocSubmitting, setAllocSubmitting] = React.useState(false);
  const [allocError, setAllocError] = React.useState<string | null>(null);

  // Create Hostel modal
  const [hostelModal, setHostelModal] = React.useState(false);
  const [hForm, setHForm] = React.useState({
    collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
    name: "",
    type: "BOYS",
    address: "",
  });
  const [hSaving, setHSaving] = React.useState(false);
  const [hError, setHError] = React.useState<string | null>(null);

  // Add Room modal
  const [roomHostel, setRoomHostel] = React.useState<HostelRow | null>(null);
  const [roomForm, setRoomForm] = React.useState({
    roomNo: "",
    capacity: "2",
    monthlyFee: "4000",
  });
  const [roomSaving, setRoomSaving] = React.useState(false);
  const [roomError, setRoomError] = React.useState<string | null>(null);

  // Create Transport Route modal
  const [routeModal, setRouteModal] = React.useState(false);
  const [rForm, setRForm] = React.useState({
    collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
    routeName: "",
    vehicleNo: "",
    driverName: "",
    driverPhone: "",
    stopName: "",
    monthlyFee: "1500",
  });
  const [rSaving, setRSaving] = React.useState(false);
  const [rError, setRError] = React.useState<string | null>(null);

  // Add Stop modal
  const [stopRoute, setStopRoute] = React.useState<RouteRow | null>(null);
  const [stopForm, setStopForm] = React.useState({ stopName: "", monthlyFee: "1500" });
  const [stopSaving, setStopSaving] = React.useState(false);
  const [stopError, setStopError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, tRes] = await Promise.all([
        fetch("/api/hostel", { cache: "no-store" }),
        fetch("/api/transport", { cache: "no-store" }),
      ]);
      const hJson = await hRes.json();
      if (!hRes.ok) throw new Error(hJson.error || "Failed to load hostels");
      setHostels(hJson.data ?? []);

      const tJson = await tRes.json();
      if (!tRes.ok) throw new Error(tJson.error || "Failed to load transport routes");
      setRoutes(tJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while loading data");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    if (canManage) {
      fetch("/api/students?limit=200", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => {
          const list = (j.data ?? []) as StudentOption[];
          setStudents(list);
          if (list[0]) setStudentId(list[0].id);
        })
        .catch(() => undefined);
    }
  }, [load, canManage]);

  function openHostelModal() {
    setHForm({
      collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
      name: "",
      type: "BOYS",
      address: "",
    });
    setHError(null);
    setHostelModal(true);
  }

  function openRouteModal() {
    setRForm({
      collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
      routeName: "",
      vehicleNo: "",
      driverName: "",
      driverPhone: "",
      stopName: "",
      monthlyFee: "1500",
    });
    setRError(null);
    setRouteModal(true);
  }

  function openAddRoom(h: HostelRow) {
    setRoomHostel(h);
    setRoomForm({ roomNo: "", capacity: "2", monthlyFee: "4000" });
    setRoomError(null);
  }

  function openAddStop(rt: RouteRow) {
    setStopRoute(rt);
    setStopForm({ stopName: "", monthlyFee: "1500" });
    setStopError(null);
  }

  function openAllocRoom(h: HostelRow, room: HostelRow["rooms"][number]) {
    const eligible = h.collegeId
      ? students.filter((s) => s.collegeId === h.collegeId)
      : students;
    setStudentId(eligible[0]?.id ?? "");
    setMonths("6");
    setAllocError(null);
    setAllocRoom({
      roomId: room.id,
      collegeId: h.collegeId,
      label: `${h.name} — Room ${room.roomNo}`,
    });
  }

  function openAllocRoute(rt: RouteRow) {
    const eligible = rt.collegeId
      ? students.filter((s) => s.collegeId === rt.collegeId)
      : students;
    setStudentId(eligible[0]?.id ?? "");
    setStopId(rt.stops[0]?.id ?? "");
    setMonths("6");
    setAllocError(null);
    setAllocRoute(rt);
  }

  async function createHostel(e: React.FormEvent) {
    e.preventDefault();
    setHError(null);
    if (hForm.name.trim().length < 2) {
      const msg = "Please enter a hostel name (at least 2 characters).";
      setHError(msg);
      toast.error(msg);
      return;
    }

    setHSaving(true);
    try {
      const res = await fetch("/api/hostel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: hForm.name.trim(),
          type: hForm.type,
          address: hForm.address.trim(),
          collegeId: hForm.collegeId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || `Failed to save hostel (HTTP ${res.status}).`;
        setHError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Hostel "${json.data?.name ?? hForm.name}" created successfully!`);
      setHostelModal(false);
      setHForm({
        collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
        name: "",
        type: "BOYS",
        address: "",
      });
      setTab("hostel");
      await load();
    } catch {
      const msg = "Network error while saving hostel. Please try again.";
      setHError(msg);
      toast.error(msg);
    } finally {
      setHSaving(false);
    }
  }

  async function createRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomHostel) return;
    setRoomError(null);
    setRoomSaving(true);
    try {
      const res = await fetch("/api/hostel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "ROOM",
          hostelId: roomHostel.id,
          roomNo: roomForm.roomNo.trim(),
          capacity: Number(roomForm.capacity),
          monthlyFee: Number(roomForm.monthlyFee),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || `Failed to add room (HTTP ${res.status}).`;
        setRoomError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Room "${roomForm.roomNo.trim()}" added to ${roomHostel.name}!`);
      setRoomHostel(null);
      await load();
    } catch {
      const msg = "Network error while adding room. Please try again.";
      setRoomError(msg);
      toast.error(msg);
    } finally {
      setRoomSaving(false);
    }
  }

  async function createRoute(e: React.FormEvent) {
    e.preventDefault();
    setRError(null);
    setRSaving(true);
    try {
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeName: rForm.routeName.trim(),
          vehicleNo: rForm.vehicleNo.trim(),
          driverName: rForm.driverName.trim(),
          driverPhone: rForm.driverPhone.trim(),
          stopName: rForm.stopName.trim(),
          monthlyFee: Number(rForm.monthlyFee),
          collegeId: rForm.collegeId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || `Failed to save transport route (HTTP ${res.status}).`;
        setRError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Transport route "${json.data?.routeName ?? rForm.routeName}" created!`);
      setRouteModal(false);
      setRForm({
        collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
        routeName: "",
        vehicleNo: "",
        driverName: "",
        driverPhone: "",
        stopName: "",
        monthlyFee: "1500",
      });
      setTab("transport");
      await load();
    } catch {
      const msg = "Network error while saving transport route. Please try again.";
      setRError(msg);
      toast.error(msg);
    } finally {
      setRSaving(false);
    }
  }

  async function createStop(e: React.FormEvent) {
    e.preventDefault();
    if (!stopRoute) return;
    setStopError(null);
    setStopSaving(true);
    try {
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "STOP",
          routeId: stopRoute.id,
          stopName: stopForm.stopName.trim(),
          monthlyFee: Number(stopForm.monthlyFee),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || `Failed to add stop (HTTP ${res.status}).`;
        setStopError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Stop "${stopForm.stopName.trim()}" added to ${stopRoute.routeName}!`);
      setStopRoute(null);
      await load();
    } catch {
      const msg = "Network error while adding stop. Please try again.";
      setStopError(msg);
      toast.error(msg);
    } finally {
      setStopSaving(false);
    }
  }

  async function allocateBed(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRoom) return;
    setAllocError(null);
    if (!studentId) {
      const msg = "Please select a student.";
      setAllocError(msg);
      toast.error(msg);
      return;
    }
    setAllocSubmitting(true);
    try {
      const res = await fetch("/api/hostel/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: allocRoom.roomId,
          studentId,
          startDate: new Date().toISOString().slice(0, 10),
          linkFeeMonths: Number(months),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Bed allocation failed.";
        setAllocError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        `Bed allocated! Linked fee ${formatINR(json.linkedFeeAmount)} added to student Fees.`
      );
      setAllocRoom(null);
      await load();
    } catch {
      const msg = "Network error while allocating bed.";
      setAllocError(msg);
      toast.error(msg);
    } finally {
      setAllocSubmitting(false);
    }
  }

  async function allocateTransport(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRoute) return;
    setAllocError(null);
    if (!studentId || !stopId) {
      const msg = "Please select both a student and a pickup stop.";
      setAllocError(msg);
      toast.error(msg);
      return;
    }
    setAllocSubmitting(true);
    try {
      const res = await fetch("/api/transport/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: allocRoute.id,
          stopId,
          studentId,
          startDate: new Date().toISOString().slice(0, 10),
          linkFeeMonths: Number(months),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Transport assignment failed.";
        setAllocError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        `Transport assigned! Linked fee ${formatINR(json.linkedFeeAmount)} added to student Fees.`
      );
      setAllocRoute(null);
      await load();
    } catch {
      const msg = "Network error while assigning transport.";
      setAllocError(msg);
      toast.error(msg);
    } finally {
      setAllocSubmitting(false);
    }
  }

  const eligibleRoomStudents = allocRoom?.collegeId
    ? students.filter((s) => s.collegeId === allocRoom.collegeId)
    : students;

  const eligibleRouteStudents = allocRoute?.collegeId
    ? students.filter((s) => s.collegeId === allocRoute.collegeId)
    : students;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Hostel &amp; Transport
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Shared &amp; college-specific hostels, rooms, bed capacity, bus routes &amp; stops — automatically linked to student fee dues.
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={openHostelModal}>
              <Plus className="h-4 w-4" /> Hostel
            </Button>
            <Button onClick={openRouteModal}>
              <Plus className="h-4 w-4" /> Route
            </Button>
          </div>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={load} />}

      <div className="flex gap-2 border-b border-slate-200 pb-2">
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

      {loading ? (
        <Card>
          <TableSkeleton rows={3} cols={4} />
        </Card>
      ) : tab === "hostel" ? (
        hostels.length === 0 ? (
          <Card>
            <EmptyState
              title="No hostels configured"
              description="Click + Hostel to create a shared AMKA EduLink hostel or college-specific hostel."
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {hostels.map((h) => {
              const canEditThisHostel =
                canManage && (h.collegeId !== null || isSuperAdmin);
              return (
                <Card key={h.id} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-slate-900">{h.name}</h2>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="info">{h.type}</Badge>
                        {h.college ? (
                          <Badge variant="default">{h.college.code}</Badge>
                        ) : (
                          <Badge variant="success">All Colleges / Common</Badge>
                        )}
                        <span className="text-xs text-slate-500">
                          {h.rooms.length} {h.rooms.length === 1 ? "room" : "rooms"}
                        </span>
                      </div>
                      {h.address && (
                        <p className="text-xs text-slate-500">{h.address}</p>
                      )}
                    </div>
                    {canEditThisHostel && (
                      <Button size="sm" variant="outline" onClick={() => openAddRoom(h)}>
                        <Plus className="h-3.5 w-3.5" /> Add Room
                      </Button>
                    )}
                  </div>

                  {h.rooms.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-500">
                      No rooms added yet. Click <strong>+ Add Room</strong> to add beds and monthly fees.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {h.rooms.map((r) => {
                        const isFull = r.allocations.length >= r.capacity;
                        return (
                          <div
                            key={r.id}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">
                                Room {r.roomNo}
                              </span>
                              <Badge variant={isFull ? "danger" : "success"}>
                                {r.allocations.length}/{r.capacity} beds
                              </Badge>
                            </div>
                            <p className="text-slate-600">
                              {formatINR(r.monthlyFee)} / month
                            </p>
                            {r.allocations.map((a) => (
                              <p key={a.id} className="text-slate-500">
                                Bed {a.bedNo}: {a.student.fullName}
                                {a.student.college?.code ? ` (${a.student.college.code})` : ""}
                              </p>
                            ))}
                            {canManage && !isFull && (
                              <Button
                                size="sm"
                                className="w-full"
                                onClick={() => openAllocRoom(h, r)}
                              >
                                Allocate Bed (+ Link Fee)
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )
      ) : routes.length === 0 ? (
        <Card>
          <EmptyState
            title="No transport routes"
            description="Click + Route to create a shared AMKA EduLink bus route or college-specific route."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {routes.map((rt) => {
            const canEditThisRoute =
              canManage && (rt.collegeId !== null || isSuperAdmin);
            return (
              <Card key={rt.id} className="p-5 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-slate-900">{rt.routeName}</h2>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {rt.college ? (
                        <Badge variant="default">{rt.college.code}</Badge>
                      ) : (
                        <Badge variant="success">All Colleges / Common</Badge>
                      )}
                    </div>
                    <p className="text-slate-500">
                      {rt.vehicleNo} · Driver: {rt.driverName} ({rt.driverPhone})
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    {canManage && (
                      <Button size="sm" onClick={() => openAllocRoute(rt)}>
                        Assign Student
                      </Button>
                    )}
                    {canEditThisRoute && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openAddStop(rt)}
                      >
                        <Plus className="h-3 w-3" /> Stop
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {rt.stops.map((st) => (
                    <Badge key={st.id} variant="default">
                      {st.stopName}: {formatINR(st.monthlyFee)}/mo
                    </Badge>
                  ))}
                </div>
                {rt.allocations.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 text-slate-500">
                    Assigned:{" "}
                    {rt.allocations
                      .map((a) => `${a.student.fullName} (${a.stop.stopName})`)
                      .join(", ")}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Allocate Bed Modal */}
      <Modal
        open={Boolean(allocRoom)}
        onClose={() => setAllocRoom(null)}
        title={`Allocate Bed — ${allocRoom?.label ?? ""}`}
      >
        <form onSubmit={allocateBed} className="space-y-4">
          {allocError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{allocError}</span>
            </div>
          )}
          <div>
            <Label>Student *</Label>
            <Select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            >
              {eligibleRoomStudents.length === 0 ? (
                <option value="">No eligible students found</option>
              ) : (
                eligibleRoomStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.enrollmentNo}
                    {s.college?.code ? ` · ${s.college.code}` : ""})
                  </option>
                ))
              )}
            </Select>
          </div>
          <div>
            <Label>Link Hostel Fee (Months)</Label>
            <Input
              type="number"
              min={1}
              max={12}
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAllocRoom(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={allocSubmitting}>
              {allocSubmitting ? "Allocating..." : "Allocate & Bill"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Transport Modal */}
      <Modal
        open={Boolean(allocRoute)}
        onClose={() => setAllocRoute(null)}
        title={`Assign Transport — ${allocRoute?.routeName ?? ""}`}
      >
        <form onSubmit={allocateTransport} className="space-y-4">
          {allocError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{allocError}</span>
            </div>
          )}
          <div>
            <Label>Student *</Label>
            <Select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            >
              {eligibleRouteStudents.length === 0 ? (
                <option value="">No eligible students found</option>
              ) : (
                eligibleRouteStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.enrollmentNo}
                    {s.college?.code ? ` · ${s.college.code}` : ""})
                  </option>
                ))
              )}
            </Select>
          </div>
          <div>
            <Label>Pickup Stop *</Label>
            <Select
              value={stopId}
              onChange={(e) => setStopId(e.target.value)}
              required
            >
              {(allocRoute?.stops ?? []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.stopName} ({formatINR(st.monthlyFee)}/mo)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Link Transport Fee (Months)</Label>
            <Input
              type="number"
              min={1}
              max={12}
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAllocRoute(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={allocSubmitting}>
              {allocSubmitting ? "Assigning..." : "Assign & Bill"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Hostel Modal */}
      <Modal
        open={hostelModal}
        onClose={() => !hSaving && setHostelModal(false)}
        title="Create Hostel"
        description="Leave College as 'All Colleges / Common' to share this hostel across every affiliated college."
      >
        <form onSubmit={createHostel} className="space-y-4">
          {hError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{hError}</span>
            </div>
          )}
          {isSuperAdmin && (
            <div>
              <Label htmlFor="hostel-college">College Scope</Label>
              <Select
                id="hostel-college"
                value={hForm.collegeId}
                onChange={(e) => setHForm({ ...hForm, collegeId: e.target.value })}
              >
                <option value="">All Colleges / Common (AMKA EduLink)</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label htmlFor="hostel-name">Hostel Name *</Label>
            <Input
              id="hostel-name"
              placeholder="e.g. AMKA EduLink Boys Hostel"
              value={hForm.name}
              onChange={(e) => setHForm({ ...hForm, name: e.target.value })}
              required
            />
          </div>
          <div>
            <Label htmlFor="hostel-type">Type</Label>
            <Select
              id="hostel-type"
              value={hForm.type}
              onChange={(e) => setHForm({ ...hForm, type: e.target.value })}
            >
              <option value="BOYS">Boys</option>
              <option value="GIRLS">Girls</option>
              <option value="COED">Co-Ed</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="hostel-address">Address (optional)</Label>
            <Input
              id="hostel-address"
              placeholder="Landmark or street address"
              value={hForm.address}
              onChange={(e) => setHForm({ ...hForm, address: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={hSaving}
              onClick={() => setHostelModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={hSaving}>
              {hSaving ? "Saving..." : "Save Hostel"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Room Modal */}
      <Modal
        open={Boolean(roomHostel)}
        onClose={() => !roomSaving && setRoomHostel(null)}
        title={`Add Room — ${roomHostel?.name ?? ""}`}
      >
        <form onSubmit={createRoom} className="space-y-4">
          {roomError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{roomError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="room-no">Room No *</Label>
              <Input
                id="room-no"
                placeholder="e.g. 101"
                value={roomForm.roomNo}
                onChange={(e) => setRoomForm({ ...roomForm, roomNo: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="room-cap">Bed Capacity *</Label>
              <Input
                id="room-cap"
                type="number"
                min={1}
                max={12}
                value={roomForm.capacity}
                onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="room-fee">Monthly Fee (INR) *</Label>
              <Input
                id="room-fee"
                type="number"
                min={1}
                value={roomForm.monthlyFee}
                onChange={(e) => setRoomForm({ ...roomForm, monthlyFee: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={roomSaving}
              onClick={() => setRoomHostel(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={roomSaving}>
              {roomSaving ? "Saving..." : "Save Room"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Transport Route Modal */}
      <Modal
        open={routeModal}
        onClose={() => !rSaving && setRouteModal(false)}
        title="Create Transport Route"
        description="Leave College as 'All Colleges / Common' to share this bus route across every affiliated college."
      >
        <form onSubmit={createRoute} className="space-y-4">
          {rError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{rError}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {isSuperAdmin && (
              <div className="col-span-2">
                <Label htmlFor="route-college">College Scope</Label>
                <Select
                  id="route-college"
                  value={rForm.collegeId}
                  onChange={(e) => setRForm({ ...rForm, collegeId: e.target.value })}
                >
                  <option value="">All Colleges / Common (AMKA EduLink)</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className="col-span-2">
              <Label htmlFor="route-name">Route Name *</Label>
              <Input
                id="route-name"
                placeholder="e.g. City Center Express"
                value={rForm.routeName}
                onChange={(e) => setRForm({ ...rForm, routeName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="route-vehicle">Vehicle No *</Label>
              <Input
                id="route-vehicle"
                placeholder="e.g. KA-38-A-1234"
                value={rForm.vehicleNo}
                onChange={(e) => setRForm({ ...rForm, vehicleNo: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="route-driver">Driver Name *</Label>
              <Input
                id="route-driver"
                value={rForm.driverName}
                onChange={(e) => setRForm({ ...rForm, driverName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="route-phone">Driver Phone *</Label>
              <Input
                id="route-phone"
                placeholder="10-digit phone"
                value={rForm.driverPhone}
                onChange={(e) => setRForm({ ...rForm, driverPhone: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="route-stop">First Stop *</Label>
              <Input
                id="route-stop"
                placeholder="e.g. Bus Stand"
                value={rForm.stopName}
                onChange={(e) => setRForm({ ...rForm, stopName: e.target.value })}
                required
              />
            </div>
            <div className="col-span-2">
              <Label htmlFor="route-fee">Monthly Fee (INR) *</Label>
              <Input
                id="route-fee"
                type="number"
                min={1}
                value={rForm.monthlyFee}
                onChange={(e) => setRForm({ ...rForm, monthlyFee: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={rSaving}
              onClick={() => setRouteModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={rSaving}>
              {rSaving ? "Saving..." : "Save Route"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Stop Modal */}
      <Modal
        open={Boolean(stopRoute)}
        onClose={() => !stopSaving && setStopRoute(null)}
        title={`Add Stop — ${stopRoute?.routeName ?? ""}`}
      >
        <form onSubmit={createStop} className="space-y-4">
          {stopError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{stopError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="stop-name">Stop Name *</Label>
              <Input
                id="stop-name"
                placeholder="e.g. Railway Station"
                value={stopForm.stopName}
                onChange={(e) => setStopForm({ ...stopForm, stopName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="stop-fee">Monthly Fee (INR) *</Label>
              <Input
                id="stop-fee"
                type="number"
                min={1}
                value={stopForm.monthlyFee}
                onChange={(e) => setStopForm({ ...stopForm, monthlyFee: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={stopSaving}
              onClick={() => setStopRoute(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={stopSaving}>
              {stopSaving ? "Saving..." : "Save Stop"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
