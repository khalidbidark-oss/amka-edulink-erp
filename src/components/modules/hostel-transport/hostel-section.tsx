"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  BedDouble,
  LogOut,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/states/states";
import { formatDate, formatINR } from "@/lib/utils";
import {
  BILLING_LABEL,
  BILLING_SHORT,
  MESS_LABEL,
  type BillingCycleValue,
  type CollegeOption,
  type HostelAllocationItem,
  type HostelItem,
  type HostelRoomItem,
  type MessFacilityValue,
  type StudentOption,
} from "./types";

const ROOM_TYPES = ["Single", "2-Sharing", "3-Sharing", "4-Sharing", "Dormitory"];

function checkGenderWarning(gender: string | null | undefined, type: string): string | null {
  if (!gender || type === "COED") return null;
  const g = gender.trim().toLowerCase();
  if (type === "BOYS" && (g === "female" || g === "f" || g === "girl")) {
    return "Gender mismatch: this student is Female, while this hostel is BOYS.";
  }
  if (type === "GIRLS" && (g === "male" || g === "m" || g === "boy")) {
    return "Gender mismatch: this student is Male, while this hostel is GIRLS.";
  }
  return null;
}

export function HostelSection({
  hostels,
  students,
  colleges,
  search,
  canManage,
  isSuperAdmin,
  userCollegeId,
  createTrigger,
  onReload,
}: {
  hostels: HostelItem[];
  students: StudentOption[];
  colleges: CollegeOption[];
  search: string;
  canManage: boolean;
  isSuperAdmin: boolean;
  userCollegeId: string | null;
  createTrigger: number;
  onReload: () => Promise<void>;
}) {
  const [subTab, setSubTab] = React.useState<"rooms" | "allocations" | "dues">("rooms");
  const [showHistory, setShowHistory] = React.useState(false);

  // Hostel Create/Edit modal
  const [hostelModalOpen, setHostelModalOpen] = React.useState(false);
  const [editingHostel, setEditingHostel] = React.useState<HostelItem | null>(null);
  const [hSaving, setHSaving] = React.useState(false);
  const [hError, setHError] = React.useState<string | null>(null);
  const [hForm, setHForm] = React.useState({
    collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
    name: "",
    type: "BOYS" as "BOYS" | "GIRLS" | "COED",
    address: "",
    wardenName: "",
    wardenPhone: "",
    messFacility: "OPTIONAL" as MessFacilityValue,
    defaultHostelFee: "0",
    defaultMessFee: "0",
    securityDeposit: "0",
    billingCycle: "YEAR" as BillingCycleValue,
    isActive: true,
  });

  // Room Create/Edit modal
  const [roomHostel, setRoomHostel] = React.useState<HostelItem | null>(null);
  const [editingRoom, setEditingRoom] = React.useState<HostelRoomItem | null>(null);
  const [rSaving, setRSaving] = React.useState(false);
  const [rError, setRError] = React.useState<string | null>(null);
  const [rForm, setRForm] = React.useState({
    roomNo: "",
    floor: "",
    roomType: "2-Sharing",
    acType: "Non-AC" as "AC" | "Non-AC",
    capacity: "2",
    monthlyFee: "40000",
    billingCycle: "YEAR" as BillingCycleValue,
    isActive: true,
  });

  // Allocate Bed modal
  const [allocTarget, setAllocTarget] = React.useState<{
    hostel: HostelItem;
    room: HostelRoomItem;
  } | null>(null);
  const [aSaving, setASaving] = React.useState(false);
  const [aError, setAError] = React.useState<string | null>(null);
  const [aForm, setAForm] = React.useState({
    studentId: "",
    startDate: new Date().toISOString().slice(0, 10),
    linkFeeUnits: "1",
    customFeeAmount: "",
    messFee: "0",
    guardianPhone: "",
    remarks: "",
    createLinkedFee: true,
    confirmGenderMismatch: false,
  });

  // Edit Allocation modal
  const [editAlloc, setEditAlloc] = React.useState<{
    alloc: HostelAllocationItem;
    hostel: HostelItem;
    room: HostelRoomItem;
  } | null>(null);
  const [eaSaving, setEaSaving] = React.useState(false);
  const [eaError, setEaError] = React.useState<string | null>(null);
  const [eaForm, setEaForm] = React.useState({
    bedNo: "1",
    startDate: "",
    feeAmount: "0",
    messFee: "0",
    guardianPhone: "",
    remarks: "",
  });

  // Shift / Transfer Room modal
  const [shiftAlloc, setShiftAlloc] = React.useState<{
    alloc: HostelAllocationItem;
    fromHostel: HostelItem;
    fromRoom: HostelRoomItem;
  } | null>(null);
  const [shSaving, setShSaving] = React.useState(false);
  const [shError, setShError] = React.useState<string | null>(null);
  const [shTargetRoomId, setShTargetRoomId] = React.useState("");
  const [shRemarks, setShRemarks] = React.useState("");
  const [shConfirmGender, setShConfirmGender] = React.useState(false);

  // Vacate / Remove modal
  const [vacateTarget, setVacateTarget] = React.useState<{
    alloc: HostelAllocationItem;
    hostelName: string;
    roomNo: string;
  } | null>(null);
  const [vSaving, setVSaving] = React.useState(false);
  const [vReason, setVReason] = React.useState("");
  const [vCancelFee, setVCancelFee] = React.useState(true);
  const [vPermanent, setVPermanent] = React.useState(false);

  // Open Create Hostel when parent button clicked
  const prevTrigger = React.useRef(createTrigger);
  React.useEffect(() => {
    if (createTrigger !== prevTrigger.current) {
      prevTrigger.current = createTrigger;
      openCreateHostel();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createTrigger]);

  // Map studentId -> active allocation to flag duplicates instantly in UI
  const activeAllocByStudent = React.useMemo(() => {
    const map = new Map<
      string,
      { alloc: HostelAllocationItem; hostel: HostelItem; room: HostelRoomItem }
    >();
    for (const h of hostels) {
      for (const r of h.rooms) {
        for (const a of r.allocations) {
          if (a.isActive && !map.has(a.studentId)) {
            map.set(a.studentId, { alloc: a, hostel: h, room: r });
          }
        }
      }
    }
    return map;
  }, [hostels]);

  // Flatten allocations for sub-tabs & duplicate detection
  const flatAllocations = React.useMemo(() => {
    const rows: Array<{
      alloc: HostelAllocationItem;
      hostel: HostelItem;
      room: HostelRoomItem;
    }> = [];
    const q = search.trim().toLowerCase();
    for (const h of hostels) {
      for (const r of h.rooms) {
        const list = showHistory
          ? [...r.allocations, ...r.historyAllocations]
          : r.allocations;
        for (const a of list) {
          if (
            q &&
            !a.student.fullName.toLowerCase().includes(q) &&
            !a.student.enrollmentNo.toLowerCase().includes(q) &&
            !h.name.toLowerCase().includes(q) &&
            !r.roomNo.toLowerCase().includes(q)
          ) {
            continue;
          }
          rows.push({ alloc: a, hostel: h, room: r });
        }
      }
    }
    return rows;
  }, [hostels, showHistory, search]);

  const studentActiveCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of hostels) {
      for (const r of h.rooms) {
        for (const a of r.allocations) {
          if (a.isActive) counts.set(a.studentId, (counts.get(a.studentId) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [hostels]);

  const filteredHostels = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hostels;
    return hostels.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        (h.address ?? "").toLowerCase().includes(q) ||
        (h.wardenName ?? "").toLowerCase().includes(q) ||
        h.rooms.some(
          (r) =>
            r.roomNo.toLowerCase().includes(q) ||
            r.allocations.some((a) =>
              a.student.fullName.toLowerCase().includes(q) ||
              a.student.enrollmentNo.toLowerCase().includes(q)
            )
        )
    );
  }, [hostels, search]);

  function openCreateHostel() {
    setEditingHostel(null);
    setHError(null);
    setHForm({
      collegeId: isSuperAdmin ? "" : userCollegeId ?? "",
      name: "",
      type: "BOYS",
      address: "",
      wardenName: "",
      wardenPhone: "",
      messFacility: "OPTIONAL",
      defaultHostelFee: "0",
      defaultMessFee: "0",
      securityDeposit: "0",
      billingCycle: "YEAR",
      isActive: true,
    });
    setHostelModalOpen(true);
  }

  function openEditHostel(h: HostelItem) {
    setEditingHostel(h);
    setHError(null);
    setHForm({
      collegeId: h.collegeId ?? "",
      name: h.name,
      type: h.type,
      address: h.address ?? "",
      wardenName: h.wardenName ?? "",
      wardenPhone: h.wardenPhone ?? "",
      messFacility: h.messFacility ?? "OPTIONAL",
      defaultHostelFee: String(Number(h.defaultHostelFee ?? 0)),
      defaultMessFee: String(Number(h.defaultMessFee ?? 0)),
      securityDeposit: String(Number(h.securityDeposit ?? 0)),
      billingCycle: h.billingCycle ?? "YEAR",
      isActive: h.isActive,
    });
    setHostelModalOpen(true);
  }

  async function saveHostel(e: React.FormEvent) {
    e.preventDefault();
    setHError(null);
    setHSaving(true);
    try {
      const url = editingHostel ? `/api/hostel/${editingHostel.id}` : "/api/hostel";
      const method = editingHostel ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...hForm,
          collegeId: hForm.collegeId || null,
          defaultHostelFee: Number(hForm.defaultHostelFee || 0),
          defaultMessFee: Number(hForm.defaultMessFee || 0),
          securityDeposit: Number(hForm.securityDeposit || 0),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || `Failed to save hostel (HTTP ${res.status}).`;
        setHError(msg);
        toast.error(msg);
        return;
      }
      toast.success(editingHostel ? "Hostel updated!" : "Hostel created!");
      setHostelModalOpen(false);
      await onReload();
    } catch {
      setHError("Network error while saving hostel.");
      toast.error("Network error while saving hostel.");
    } finally {
      setHSaving(false);
    }
  }

  async function deleteHostel(h: HostelItem) {
    if (!confirm(`Delete hostel "${h.name}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/hostel/${h.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not delete hostel.");
        return;
      }
      toast.success(`Hostel "${h.name}" deleted.`);
      await onReload();
    } catch {
      toast.error("Network error while deleting hostel.");
    }
  }

  function openCreateRoom(h: HostelItem) {
    setRoomHostel(h);
    setEditingRoom(null);
    setRError(null);
    setRForm({
      roomNo: "",
      floor: "",
      roomType: "2-Sharing",
      acType: "Non-AC",
      capacity: "2",
      monthlyFee: String(Number(h.defaultHostelFee || 0) || 40000),
      billingCycle: h.billingCycle || "YEAR",
      isActive: true,
    });
  }

  function openEditRoom(h: HostelItem, r: HostelRoomItem) {
    setRoomHostel(h);
    setEditingRoom(r);
    setRError(null);
    setRForm({
      roomNo: r.roomNo,
      floor: r.floor ?? "",
      roomType: r.roomType || "2-Sharing",
      acType: r.acType === "AC" ? "AC" : "Non-AC",
      capacity: String(r.capacity),
      monthlyFee: String(Number(r.monthlyFee)),
      billingCycle: r.billingCycle || "YEAR",
      isActive: r.isActive,
    });
  }

  async function saveRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomHostel) return;
    setRError(null);
    setRSaving(true);
    try {
      const url = editingRoom
        ? `/api/hostel/rooms/${editingRoom.id}`
        : "/api/hostel";
      const method = editingRoom ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingRoom ? {} : { kind: "ROOM", hostelId: roomHostel.id }),
          ...rForm,
          capacity: Number(rForm.capacity),
          monthlyFee: Number(rForm.monthlyFee),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Failed to save room.";
        setRError(msg);
        toast.error(msg);
        return;
      }
      toast.success(editingRoom ? `Room ${rForm.roomNo} updated!` : `Room ${rForm.roomNo} added!`);
      setRoomHostel(null);
      setEditingRoom(null);
      await onReload();
    } catch {
      setRError("Network error while saving room.");
      toast.error("Network error while saving room.");
    } finally {
      setRSaving(false);
    }
  }

  async function deleteRoom(h: HostelItem, r: HostelRoomItem) {
    if (!confirm(`Delete Room ${r.roomNo} from "${h.name}"?`)) return;
    try {
      const res = await fetch(`/api/hostel/rooms/${r.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not delete room.");
        return;
      }
      toast.success(`Room ${r.roomNo} deleted.`);
      await onReload();
    } catch {
      toast.error("Network error while deleting room.");
    }
  }

  function openAllocate(hostel: HostelItem, room: HostelRoomItem) {
    const eligible = hostel.collegeId
      ? students.filter((s) => s.collegeId === hostel.collegeId)
      : students;
    setAError(null);
    setAForm({
      studentId: eligible[0]?.id ?? "",
      startDate: new Date().toISOString().slice(0, 10),
      linkFeeUnits: "1",
      customFeeAmount: String(Number(room.monthlyFee)),
      messFee: String(Number(hostel.defaultMessFee || 0)),
      guardianPhone: "",
      remarks: "",
      createLinkedFee: true,
      confirmGenderMismatch: false,
    });
    setAllocTarget({ hostel, room });
  }

  async function submitAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocTarget) return;
    setAError(null);
    setASaving(true);
    try {
      const res = await fetch("/api/hostel/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: allocTarget.room.id,
          studentId: aForm.studentId,
          startDate: aForm.startDate,
          linkFeeUnits: Number(aForm.linkFeeUnits || 1),
          customFeeAmount: aForm.customFeeAmount !== "" ? Number(aForm.customFeeAmount) : null,
          messFee: Number(aForm.messFee || 0),
          guardianPhone: aForm.guardianPhone.trim(),
          remarks: aForm.remarks.trim(),
          createLinkedFee: aForm.createLinkedFee,
          confirmGenderMismatch: aForm.confirmGenderMismatch,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Could not allocate bed.";
        setAError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        aForm.createLinkedFee && json.linkedFeeAmount > 0
          ? `Bed allocated! Flexible fee ${formatINR(json.linkedFeeAmount)} linked to /fees.`
          : "Bed allocated!"
      );
      setAllocTarget(null);
      await onReload();
    } catch {
      setAError("Network error while allocating bed.");
      toast.error("Network error.");
    } finally {
      setASaving(false);
    }
  }

  function openEditAllocation(
    alloc: HostelAllocationItem,
    hostel: HostelItem,
    room: HostelRoomItem
  ) {
    setEaError(null);
    setEaForm({
      bedNo: String(alloc.bedNo),
      startDate: alloc.startDate.slice(0, 10),
      feeAmount: String(Number(alloc.feeAmount || room.monthlyFee)),
      messFee: String(Number(alloc.messFee || 0)),
      guardianPhone: alloc.guardianPhone ?? "",
      remarks: alloc.remarks ?? "",
    });
    setEditAlloc({ alloc, hostel, room });
  }

  async function submitEditAllocation(e: React.FormEvent) {
    e.preventDefault();
    if (!editAlloc) return;
    setEaError(null);
    setEaSaving(true);
    try {
      const res = await fetch(`/api/hostel/allocations/${editAlloc.alloc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EDIT",
          bedNo: Number(eaForm.bedNo),
          startDate: eaForm.startDate,
          feeAmount: Number(eaForm.feeAmount || 0),
          messFee: Number(eaForm.messFee || 0),
          guardianPhone: eaForm.guardianPhone.trim(),
          remarks: eaForm.remarks.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEaError(json.error || "Update failed.");
        toast.error(json.error || "Update failed.");
        return;
      }
      toast.success("Bed allocation updated!");
      setEditAlloc(null);
      await onReload();
    } catch {
      setEaError("Network error while updating allocation.");
    } finally {
      setEaSaving(false);
    }
  }

  function openShift(
    alloc: HostelAllocationItem,
    fromHostel: HostelItem,
    fromRoom: HostelRoomItem
  ) {
    setShError(null);
    setShTargetRoomId("");
    setShRemarks("");
    setShConfirmGender(false);
    setShiftAlloc({ alloc, fromHostel, fromRoom });
  }

  async function submitShift(e: React.FormEvent) {
    e.preventDefault();
    if (!shiftAlloc || !shTargetRoomId) {
      setShError("Please select a target room.");
      return;
    }
    setShError(null);
    setShSaving(true);
    try {
      const res = await fetch(`/api/hostel/allocations/${shiftAlloc.alloc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SHIFT",
          targetRoomId: shTargetRoomId,
          remarks: shRemarks.trim(),
          confirmGenderMismatch: shConfirmGender,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setShError(json.error || "Transfer failed.");
        toast.error(json.error || "Transfer failed.");
        return;
      }
      toast.success(json.message || "Student shifted to new room!");
      setShiftAlloc(null);
      await onReload();
    } catch {
      setShError("Network error while transferring room.");
    } finally {
      setShSaving(false);
    }
  }

  async function submitVacate(e: React.FormEvent) {
    e.preventDefault();
    if (!vacateTarget) return;
    setVSaving(true);
    try {
      const res = await fetch(`/api/hostel/allocations/${vacateTarget.alloc.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vacateReason: vReason.trim() || "Vacated by Super Admin",
          cancelUnpaidFee: vCancelFee,
          permanent: vPermanent,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not vacate bed.");
        return;
      }
      toast.success(
        json.feeNote
          ? `Bed vacated! ${json.feeNote}`
          : vPermanent
            ? "Allocation removed!"
            : "Bed vacated!"
      );
      setVacateTarget(null);
      setVReason("");
      setVPermanent(false);
      await onReload();
    } catch {
      toast.error("Network error while vacating bed.");
    } finally {
      setVSaving(false);
    }
  }

  const selectedStudentForAlloc = allocTarget
    ? students.find((s) => s.id === aForm.studentId)
    : undefined;
  const existingBedForSelected = aForm.studentId
    ? activeAllocByStudent.get(aForm.studentId)
    : undefined;
  const genderWarningForAlloc =
    allocTarget && selectedStudentForAlloc
      ? checkGenderWarning(selectedStudentForAlloc.gender, allocTarget.hostel.type)
      : null;

  const eligibleShiftRooms = shiftAlloc
    ? hostels.flatMap((h) =>
        h.rooms
          .filter(
            (r) =>
              r.id !== shiftAlloc.fromRoom.id &&
              r.isActive &&
              r.allocations.length < r.capacity &&
              (h.collegeId === null || h.collegeId === shiftAlloc.alloc.collegeId)
          )
          .map((r) => ({ hostel: h, room: r }))
      )
    : [];

  const chosenShiftRoom = eligibleShiftRooms.find((x) => x.room.id === shTargetRoomId);
  const shiftGenderWarning =
    shiftAlloc && chosenShiftRoom
      ? checkGenderWarning(shiftAlloc.alloc.student.gender, chosenShiftRoom.hostel.type)
      : null;

  const duplicateStudentsCount = Array.from(studentActiveCounts.values()).filter((c) => c > 1).length;

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "rooms", label: `Hostels & Rooms (${hostels.length})` },
              { id: "allocations", label: `Student Allocations (${flatAllocations.filter((x) => x.alloc.isActive).length})` },
              { id: "dues", label: "Hostel Dues" },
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

        {subTab === "allocations" && (
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showHistory}
              onChange={(e) => setShowHistory(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            Show vacated / shifted history
          </label>
        )}
      </div>

      {/* Duplicate Bed Warning Banner for existing legacy duplicates */}
      {duplicateStudentsCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              <strong>{duplicateStudentsCount} student(s)</strong> currently hold duplicate active beds from earlier records. Use the <strong>Vacate / Remove</strong> button next to duplicate entries to clean them up (new duplicates are now blocked).
            </span>
          </div>
        </div>
      )}

      {/* Sub-Tab: Hostels & Rooms */}
      {subTab === "rooms" ? (
        filteredHostels.length === 0 ? (
          <Card>
            <EmptyState
              title="No hostels found"
              description="Click + Hostel to create a shared AMKA EduLink hostel or college-specific hostel."
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredHostels.map((h) => {
              const canEdit = canManage && (h.collegeId !== null || isSuperAdmin);
              const totalCap = h.rooms.reduce((s, r) => s + r.capacity, 0);
              const totalOcc = h.rooms.reduce((s, r) => s + r.allocations.length, 0);
              return (
                <Card key={h.id} className="p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900">{h.name}</h2>
                        <Badge variant="info">{h.type}</Badge>
                        {h.college ? (
                          <Badge variant="default">{h.college.code}</Badge>
                        ) : (
                          <Badge variant="success">All Colleges / Common</Badge>
                        )}
                        <Badge variant="muted">{MESS_LABEL[h.messFacility] ?? "Mess Optional"}</Badge>
                        {!h.isActive && <Badge variant="danger">Inactive</Badge>}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>
                          Occupancy: <strong className="text-slate-800">{totalOcc}/{totalCap} beds</strong> ({h.rooms.length} rooms)
                        </span>
                        <span>Default Cycle: <strong className="text-slate-700">{BILLING_LABEL[h.billingCycle]}</strong></span>
                        {Number(h.defaultHostelFee) > 0 && (
                          <span>Default Fee: {formatINR(h.defaultHostelFee)} / {BILLING_SHORT[h.billingCycle]}</span>
                        )}
                        {Number(h.securityDeposit) > 0 && (
                          <span>Deposit: {formatINR(h.securityDeposit)}</span>
                        )}
                        {h.wardenName && <span>Warden: {h.wardenName}{h.wardenPhone ? ` (${h.wardenPhone})` : ""}</span>}
                      </div>
                      {h.address && <p className="text-xs text-slate-400">{h.address}</p>}
                    </div>

                    {canEdit && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => openEditHostel(h)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit Hostel
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => openCreateRoom(h)}>
                          <Plus className="h-3.5 w-3.5" /> Add Room
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-700 border-red-200 hover:bg-red-50"
                          onClick={() => deleteHostel(h)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {h.rooms.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-500">
                      No rooms added yet. Click <strong>+ Add Room</strong> to add rooms, bed capacity, and fees.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                      {h.rooms.map((r) => {
                        const occ = r.allocations.length;
                        const pct = r.capacity > 0 ? Math.min(100, Math.round((occ / r.capacity) * 100)) : 0;
                        const isFull = occ >= r.capacity;
                        return (
                          <div
                            key={r.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs flex flex-col gap-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-bold text-slate-900">
                                    Room {r.roomNo}
                                  </span>
                                  {!r.isActive && <Badge variant="warning">Maintenance</Badge>}
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  {r.roomType} · {r.acType}{r.floor ? ` · Floor ${r.floor}` : ""}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <Badge variant={isFull ? "danger" : "success"}>
                                  {occ}/{r.capacity} beds
                                </Badge>
                                {canEdit && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditRoom(h, r)}
                                      title="Edit Room"
                                      className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-blue-700 cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteRoom(h, r)}
                                      title="Delete Room"
                                      className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-700 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Visual occupancy bar */}
                            <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isFull ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>

                            <p className="font-semibold text-slate-800">
                              {formatINR(r.monthlyFee)} / {BILLING_SHORT[r.billingCycle]}
                            </p>

                            {/* Bed Allocations list with inline Edit / Shift / Vacate */}
                            <div className="space-y-1.5">
                              {r.allocations.map((a) => {
                                const isDup = (studentActiveCounts.get(a.studentId) ?? 0) > 1;
                                return (
                                  <div
                                    key={a.id}
                                    className={`rounded-lg border bg-white px-2.5 py-2 space-y-1 ${
                                      isDup ? "border-amber-300 bg-amber-50/50" : "border-slate-200"
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-1">
                                      <div className="min-w-0">
                                        <p className="font-semibold text-slate-800 truncate">
                                          Bed {a.bedNo}: {a.student.fullName}
                                        </p>
                                        <p className="text-[10px] text-slate-500">
                                          {a.student.enrollmentNo} · {a.student.college.code}
                                          {isDup && (
                                            <span className="ml-1 font-bold text-amber-700">
                                              (Duplicate Bed!)
                                            </span>
                                          )}
                                        </p>
                                      </div>
                                      {a.linkedFee && (
                                        <Badge
                                          variant={
                                            a.linkedFee.status === "PAID"
                                              ? "success"
                                              : a.linkedFee.status === "PARTIAL"
                                                ? "warning"
                                                : "danger"
                                          }
                                        >
                                          {a.linkedFee.status}
                                        </Badge>
                                      )}
                                    </div>
                                    {canManage && (
                                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                        <button
                                          type="button"
                                          onClick={() => openEditAllocation(a, h, r)}
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                                        >
                                          <Pencil className="h-2.5 w-2.5" /> Edit
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => openShift(a, h, r)}
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                                        >
                                          <ArrowRightLeft className="h-2.5 w-2.5" /> Shift
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setVReason("");
                                            setVCancelFee(true);
                                            setVPermanent(false);
                                            setVacateTarget({
                                              alloc: a,
                                              hostelName: h.name,
                                              roomNo: r.roomNo,
                                            });
                                          }}
                                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                                        >
                                          <LogOut className="h-2.5 w-2.5" /> Vacate
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {canManage && !isFull && r.isActive && (
                              <Button
                                size="sm"
                                className="mt-auto w-full"
                                onClick={() => openAllocate(h, r)}
                              >
                                <BedDouble className="h-3.5 w-3.5" /> Allocate Bed (+ Link Fee)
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
      ) : subTab === "allocations" ? (
        <Card>
          {flatAllocations.length === 0 ? (
            <EmptyState
              title="No student allocations"
              description="Allocate a bed from any room under Hostels & Rooms."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Hostel / Room / Bed</th>
                    <th className="px-4 py-3 font-medium">Check-In</th>
                    <th className="px-4 py-3 font-medium">Fee / Balance</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {canManage && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {flatAllocations.map(({ alloc: a, hostel: h, room: r }) => (
                    <tr key={a.id} className="hover:bg-slate-50/60 text-xs">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                        <p className="text-slate-500">
                          {a.student.enrollmentNo} · {a.student.college.code}
                          {a.student.gender ? ` · ${a.student.gender}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{h.name}</p>
                        <p className="text-slate-500">Room {r.roomNo} · Bed {a.bedNo}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {formatDate(a.startDate)}
                        {a.vacatedAt && (
                          <p className="text-[10px] text-slate-400">
                            Out: {formatDate(a.vacatedAt)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">
                          {formatINR(Number(a.feeAmount || r.monthlyFee) + Number(a.messFee || 0))} / {BILLING_SHORT[r.billingCycle]}
                        </p>
                        {a.linkedFee ? (
                          <p className="text-[11px] text-slate-500">
                            Paid {formatINR(a.linkedFee.paidAmount)} · Due{" "}
                            <span className="font-semibold text-amber-700">
                              {formatINR(a.linkedFee.pendingAmount)}
                            </span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-400">No linked fee</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={a.isActive ? "success" : "muted"}>
                          {a.isActive ? "Active" : "Vacated"}
                        </Badge>
                        {a.vacateReason && (
                          <p className="mt-0.5 text-[10px] text-slate-400 max-w-[160px] truncate">
                            {a.vacateReason}
                          </p>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {a.isActive ? (
                            <div className="inline-flex gap-1">
                              <Button size="sm" variant="outline" onClick={() => openEditAllocation(a, h, r)}>
                                Edit
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => openShift(a, h, r)}>
                                Shift
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-red-700 border-red-200 hover:bg-red-50"
                                onClick={() => {
                                  setVReason("");
                                  setVCancelFee(true);
                                  setVPermanent(false);
                                  setVacateTarget({ alloc: a, hostelName: h.name, roomNo: r.roomNo });
                                }}
                              >
                                Vacate
                              </Button>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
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
              title="No linked hostel fees"
              description="Allocate a bed with fee linking enabled to track dues here and in /fees."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Hostel / Fee Title</th>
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
                    .map(({ alloc: a, hostel: h, room: r }) => {
                      const fee = a.linkedFee!;
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                            <p className="text-slate-500">{a.student.enrollmentNo}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">{fee.title}</p>
                            <p className="text-slate-500">{h.name} · Room {r.roomNo}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatINR(fee.netAmount)}
                          </td>
                          <td className="px-4 py-3 text-right text-emerald-700 font-semibold tabular-nums">
                            {formatINR(fee.paidAmount)}
                          </td>
                          <td className="px-4 py-3 text-right text-amber-700 font-bold tabular-nums">
                            {formatINR(fee.pendingAmount)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant={
                                fee.status === "PAID"
                                  ? "success"
                                  : fee.status === "PARTIAL"
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {fee.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              href="/fee-collection"
                              className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                            >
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

      {/* Hostel Create / Edit Modal */}
      <Modal
        open={hostelModalOpen}
        onClose={() => !hSaving && setHostelModalOpen(false)}
        title={editingHostel ? `Edit Hostel — ${editingHostel.name}` : "Create Hostel"}
        description="Use 'All Colleges / Common' to share a hostel across every affiliated college."
        size="lg"
      >
        <form onSubmit={saveHostel} className="space-y-4">
          {hError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{hError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {isSuperAdmin && (
              <div className="sm:col-span-2">
                <Label>College Scope</Label>
                <Select value={hForm.collegeId} onChange={(e) => setHForm({ ...hForm, collegeId: e.target.value })}>
                  <option value="">All Colleges / Common (AMKA EduLink)</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <Label>Hostel Name *</Label>
              <Input value={hForm.name} onChange={(e) => setHForm({ ...hForm, name: e.target.value })} required />
            </div>
            <div>
              <Label>Type *</Label>
              <Select value={hForm.type} onChange={(e) => setHForm({ ...hForm, type: e.target.value as "BOYS" | "GIRLS" | "COED" })}>
                <option value="BOYS">Boys</option>
                <option value="GIRLS">Girls</option>
                <option value="COED">Co-Ed</option>
              </Select>
            </div>
            <div>
              <Label>Warden Name</Label>
              <Input value={hForm.wardenName} onChange={(e) => setHForm({ ...hForm, wardenName: e.target.value })} />
            </div>
            <div>
              <Label>Warden Phone</Label>
              <Input value={hForm.wardenPhone} onChange={(e) => setHForm({ ...hForm, wardenPhone: e.target.value })} />
            </div>
            <div>
              <Label>Mess Facility</Label>
              <Select value={hForm.messFacility} onChange={(e) => setHForm({ ...hForm, messFacility: e.target.value as MessFacilityValue })}>
                <option value="INCLUDED">Included</option>
                <option value="OPTIONAL">Optional</option>
                <option value="NOT_INCLUDED">Not Included</option>
              </Select>
            </div>
            <div>
              <Label>Default Billing Cycle</Label>
              <Select value={hForm.billingCycle} onChange={(e) => setHForm({ ...hForm, billingCycle: e.target.value as BillingCycleValue })}>
                <option value="YEAR">Per Year (Annual)</option>
                <option value="SEMESTER">Per Semester</option>
                <option value="MONTH">Per Month</option>
              </Select>
            </div>
            <div>
              <Label>Default Hostel Fee (INR)</Label>
              <Input type="number" min={0} value={hForm.defaultHostelFee} onChange={(e) => setHForm({ ...hForm, defaultHostelFee: e.target.value })} />
            </div>
            <div>
              <Label>Default Mess Fee (INR)</Label>
              <Input type="number" min={0} value={hForm.defaultMessFee} onChange={(e) => setHForm({ ...hForm, defaultMessFee: e.target.value })} />
            </div>
            <div>
              <Label>Security Deposit (INR)</Label>
              <Input type="number" min={0} value={hForm.securityDeposit} onChange={(e) => setHForm({ ...hForm, securityDeposit: e.target.value })} />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={hForm.isActive ? "ACTIVE" : "INACTIVE"} onChange={(e) => setHForm({ ...hForm, isActive: e.target.value === "ACTIVE" })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Location / Address</Label>
              <Input value={hForm.address} onChange={(e) => setHForm({ ...hForm, address: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={hSaving} onClick={() => setHostelModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={hSaving}>{hSaving ? "Saving..." : editingHostel ? "Update Hostel" : "Save Hostel"}</Button>
          </div>
        </form>
      </Modal>

      {/* Room Create / Edit Modal */}
      <Modal
        open={Boolean(roomHostel)}
        onClose={() => !rSaving && setRoomHostel(null)}
        title={editingRoom ? `Edit Room ${editingRoom.roomNo} — ${roomHostel?.name}` : `Add Room — ${roomHostel?.name ?? ""}`}
        size="lg"
      >
        <form onSubmit={saveRoom} className="space-y-4">
          {rError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{rError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Room Number *</Label>
              <Input value={rForm.roomNo} onChange={(e) => setRForm({ ...rForm, roomNo: e.target.value })} required />
            </div>
            <div>
              <Label>Floor</Label>
              <Input placeholder="e.g. Ground / 1st" value={rForm.floor} onChange={(e) => setRForm({ ...rForm, floor: e.target.value })} />
            </div>
            <div>
              <Label>Room Type</Label>
              <Select value={rForm.roomType} onChange={(e) => setRForm({ ...rForm, roomType: e.target.value })}>
                {ROOM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </div>
            <div>
              <Label>AC / Non-AC</Label>
              <Select value={rForm.acType} onChange={(e) => setRForm({ ...rForm, acType: e.target.value as "AC" | "Non-AC" })}>
                <option value="Non-AC">Non-AC</option>
                <option value="AC">AC</option>
              </Select>
            </div>
            <div>
              <Label>Total Bed Capacity *</Label>
              <Input type="number" min={1} max={30} value={rForm.capacity} onChange={(e) => setRForm({ ...rForm, capacity: e.target.value })} required />
            </div>
            <div>
              <Label>Room Fee (INR) *</Label>
              <Input type="number" min={0} value={rForm.monthlyFee} onChange={(e) => setRForm({ ...rForm, monthlyFee: e.target.value })} required />
            </div>
            <div>
              <Label>Billing Cycle *</Label>
              <Select value={rForm.billingCycle} onChange={(e) => setRForm({ ...rForm, billingCycle: e.target.value as BillingCycleValue })}>
                <option value="YEAR">Per Year (Annual)</option>
                <option value="SEMESTER">Per Semester</option>
                <option value="MONTH">Per Month</option>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={rForm.isActive ? "ACTIVE" : "MAINT"} onChange={(e) => setRForm({ ...rForm, isActive: e.target.value === "ACTIVE" })}>
                <option value="ACTIVE">Active</option>
                <option value="MAINT">Maintenance</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={rSaving} onClick={() => setRoomHostel(null)}>Cancel</Button>
            <Button type="submit" disabled={rSaving}>{rSaving ? "Saving..." : editingRoom ? "Update Room" : "Save Room"}</Button>
          </div>
        </form>
      </Modal>

      {/* Allocate Bed Modal */}
      <Modal
        open={Boolean(allocTarget)}
        onClose={() => !aSaving && setAllocTarget(null)}
        title={`Allocate Bed — ${allocTarget?.hostel.name ?? ""} Room ${allocTarget?.room.roomNo ?? ""}`}
        size="lg"
      >
        <form onSubmit={submitAllocate} className="space-y-4">
          {aError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{aError}</span>
            </div>
          )}

          {existingBedForSelected && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
              <p>
                <strong>Already Allocated:</strong> {existingBedForSelected.alloc.student.fullName} currently holds{" "}
                <strong>{existingBedForSelected.hostel.name} — Room {existingBedForSelected.room.roomNo}, Bed {existingBedForSelected.alloc.bedNo}</strong>.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const target = existingBedForSelected;
                  setAllocTarget(null);
                  openShift(target.alloc, target.hostel, target.room);
                }}
              >
                <ArrowRightLeft className="h-3.5 w-3.5" /> Shift / Transfer Room Instead
              </Button>
            </div>
          )}

          {genderWarningForAlloc && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-2">
              <p className="font-semibold">{genderWarningForAlloc}</p>
              {isSuperAdmin && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aForm.confirmGenderMismatch}
                    onChange={(e) => setAForm({ ...aForm, confirmGenderMismatch: e.target.checked })}
                    className="h-4 w-4 rounded"
                  />
                  <span>Override warning as Super Admin and proceed</span>
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <Label>Student *</Label>
              <Select value={aForm.studentId} onChange={(e) => setAForm({ ...aForm, studentId: e.target.value, confirmGenderMismatch: false })} required>
                {(allocTarget?.hostel.collegeId ? students.filter((s) => s.collegeId === allocTarget.hostel.collegeId) : students).map((s) => {
                  const active = activeAllocByStudent.get(s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.enrollmentNo}{s.college?.code ? ` · ${s.college.code}` : ""})
                      {active ? ` — Already in ${active.hostel.name} R${active.room.roomNo}` : ""}
                    </option>
                  );
                })}
              </Select>
            </div>
            <div>
              <Label>Check-In Date *</Label>
              <Input type="date" value={aForm.startDate} onChange={(e) => setAForm({ ...aForm, startDate: e.target.value })} required />
            </div>
            <div>
              <Label>Billing Units ({allocTarget ? BILLING_LABEL[allocTarget.room.billingCycle] : "Per Year"})</Label>
              <Input
                type="number"
                min={1}
                max={12}
                value={aForm.linkFeeUnits}
                onChange={(e) => {
                  const units = Number(e.target.value || 1);
                  setAForm({
                    ...aForm,
                    linkFeeUnits: e.target.value,
                    customFeeAmount: allocTarget ? String(Math.round(Number(allocTarget.room.monthlyFee) * units)) : aForm.customFeeAmount,
                  });
                }}
              />
            </div>
            <div>
              <Label>Room Fee Total (INR)</Label>
              <Input type="number" min={0} value={aForm.customFeeAmount} onChange={(e) => setAForm({ ...aForm, customFeeAmount: e.target.value })} />
            </div>
            <div>
              <Label>Mess Fee (INR)</Label>
              <Input type="number" min={0} value={aForm.messFee} onChange={(e) => setAForm({ ...aForm, messFee: e.target.value })} />
            </div>
            <div>
              <Label>Guardian Emergency Phone</Label>
              <Input value={aForm.guardianPhone} onChange={(e) => setAForm({ ...aForm, guardianPhone: e.target.value })} />
            </div>
            <div>
              <Label>Remarks</Label>
              <Input value={aForm.remarks} onChange={(e) => setAForm({ ...aForm, remarks: e.target.value })} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={aForm.createLinkedFee} onChange={(e) => setAForm({ ...aForm, createLinkedFee: e.target.checked })} className="h-4 w-4 rounded" />
            <span>Auto-create Flexible Partial Payment fee in <strong>/fees</strong></span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={aSaving} onClick={() => setAllocTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={aSaving || Boolean(existingBedForSelected) || (Boolean(genderWarningForAlloc) && (!isSuperAdmin || !aForm.confirmGenderMismatch))}>
              {aSaving ? "Allocating..." : "Allocate & Link Fee"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Allocation Modal */}
      <Modal
        open={Boolean(editAlloc)}
        onClose={() => !eaSaving && setEditAlloc(null)}
        title={`Edit Allocation — ${editAlloc?.alloc.student.fullName ?? ""}`}
      >
        <form onSubmit={submitEditAllocation} className="space-y-4">
          {eaError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{eaError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Bed No *</Label>
              <Input type="number" min={1} value={eaForm.bedNo} onChange={(e) => setEaForm({ ...eaForm, bedNo: e.target.value })} required />
            </div>
            <div>
              <Label>Check-In Date *</Label>
              <Input type="date" value={eaForm.startDate} onChange={(e) => setEaForm({ ...eaForm, startDate: e.target.value })} required />
            </div>
            <div>
              <Label>Hostel Fee (INR)</Label>
              <Input type="number" min={0} value={eaForm.feeAmount} onChange={(e) => setEaForm({ ...eaForm, feeAmount: e.target.value })} />
            </div>
            <div>
              <Label>Mess Fee (INR)</Label>
              <Input type="number" min={0} value={eaForm.messFee} onChange={(e) => setEaForm({ ...eaForm, messFee: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label>Guardian Emergency Phone</Label>
              <Input value={eaForm.guardianPhone} onChange={(e) => setEaForm({ ...eaForm, guardianPhone: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label>Remarks</Label>
              <Textarea rows={2} value={eaForm.remarks} onChange={(e) => setEaForm({ ...eaForm, remarks: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={eaSaving} onClick={() => setEditAlloc(null)}>Cancel</Button>
            <Button type="submit" disabled={eaSaving}>{eaSaving ? "Updating..." : "Save Changes"}</Button>
          </div>
        </form>
      </Modal>

      {/* Shift / Transfer Room Modal */}
      <Modal
        open={Boolean(shiftAlloc)}
        onClose={() => !shSaving && setShiftAlloc(null)}
        title={`Shift Room — ${shiftAlloc?.alloc.student.fullName ?? ""}`}
        description={
          shiftAlloc
            ? `Currently in ${shiftAlloc.fromHostel.name} — Room ${shiftAlloc.fromRoom.roomNo}, Bed ${shiftAlloc.alloc.bedNo}. Old bed will be freed automatically.`
            : ""
        }
      >
        <form onSubmit={submitShift} className="space-y-4">
          {shError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{shError}</span>
            </div>
          )}
          <div>
            <Label>Target Hostel &amp; Room *</Label>
            <Select value={shTargetRoomId} onChange={(e) => { setShTargetRoomId(e.target.value); setShConfirmGender(false); }} required>
              <option value="">Select available room...</option>
              {eligibleShiftRooms.map(({ hostel, room }) => (
                <option key={room.id} value={room.id}>
                  {hostel.name} ({hostel.type}) — Room {room.roomNo} ({room.allocations.length}/{room.capacity} beds · {formatINR(room.monthlyFee)}/{BILLING_SHORT[room.billingCycle]})
                </option>
              ))}
            </Select>
          </div>
          {shiftGenderWarning && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-2">
              <p className="font-semibold">{shiftGenderWarning}</p>
              {isSuperAdmin && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={shConfirmGender} onChange={(e) => setShConfirmGender(e.target.checked)} className="h-4 w-4 rounded" />
                  <span>Override warning as Super Admin</span>
                </label>
              )}
            </div>
          )}
          <div>
            <Label>Transfer Note (optional)</Label>
            <Input value={shRemarks} onChange={(e) => setShRemarks(e.target.value)} placeholder="e.g. Requested room change" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={shSaving} onClick={() => setShiftAlloc(null)}>Cancel</Button>
            <Button type="submit" disabled={shSaving || (Boolean(shiftGenderWarning) && (!isSuperAdmin || !shConfirmGender))}>
              {shSaving ? "Shifting..." : "Confirm Transfer"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Vacate / Remove Bed Modal */}
      <Modal
        open={Boolean(vacateTarget)}
        onClose={() => !vSaving && setVacateTarget(null)}
        title={`Vacate Bed — ${vacateTarget?.alloc.student.fullName ?? ""}`}
        description={vacateTarget ? `${vacateTarget.hostelName} — Room ${vacateTarget.roomNo}, Bed ${vacateTarget.alloc.bedNo}` : ""}
      >
        <form onSubmit={submitVacate} className="space-y-4">
          <div>
            <Label>Reason for Vacating / Removing</Label>
            <Input value={vReason} onChange={(e) => setVReason(e.target.value)} placeholder="e.g. Duplicate cleanup / Checked out" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={vCancelFee} onChange={(e) => setVCancelFee(e.target.checked)} className="h-4 w-4 rounded" />
            <span>Also remove linked unpaid hostel fee from <strong>/fees</strong> (fees with payments are kept safely)</span>
          </label>
          {isSuperAdmin && (
            <label className="flex items-center gap-2 text-xs text-red-700 cursor-pointer">
              <input type="checkbox" checked={vPermanent} onChange={(e) => setVPermanent(e.target.checked)} className="h-4 w-4 rounded" />
              <span>Permanently delete allocation record (use for duplicate cleanup)</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={vSaving} onClick={() => setVacateTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={vSaving} className="bg-red-600 hover:bg-red-700 text-white">
              {vSaving ? "Processing..." : vPermanent ? "Delete Allocation" : "Vacate Bed"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
