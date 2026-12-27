"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  buildTimetableWhatsAppSummary,
  CLASS_TYPE_META,
  DAY_OPTIONS,
  formatYearLabel,
  getCourseYears,
  ROOM_TYPE_LABELS,
  SUBJECT_TYPE_LABELS,
} from "@/lib/timetable-helpers";
import { cn } from "@/lib/utils";

interface CollegeOpt { id: string; name: string; code: string }
interface SessionOpt { id: string; label: string; isCurrent: boolean; collegeId: string | null }
interface CourseOpt { id: string; name: string; code: string; durationMonths: number }
interface RoomOpt { id: string; roomCode: string; roomName: string; roomType: string; capacity: number }
interface PeriodOpt { id?: string; slotOrder: number; label: string; startTime: string; endTime: string; isBreak: boolean }
interface FacultyOpt {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  department: string;
  weeklyHours: number;
  onLeaveToday: boolean;
}
interface SubjectOpt {
  id: string;
  courseId: string;
  code: string;
  name: string;
  academicYear: number;
  subjectType: string;
  weeklyHoursTarget: number;
  teacherId: string | null;
}
interface SlotRow {
  id: string;
  collegeId: string;
  courseId: string;
  academicSessionId: string | null;
  academicYear: number;
  batchSection: string;
  subjectId: string;
  teacherId: string | null;
  roomId: string | null;
  customLocation: string | null;
  classType: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomNo: string;
  remarks: string | null;
  teacherOnLeaveToday: boolean;
  todaySubstitution: {
    id: string;
    substituteFacultyId: string;
    substituteFacultyName: string;
    reason: string | null;
  } | null;
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string };
  subject: { id: string; name: string; code: string; subjectType: string };
  teacher: { id: string; fullName: string; designation: string } | null;
  room: { id: string; roomCode: string; roomName: string; roomType: string; capacity: number } | null;
}
interface WorkloadRow {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  department: string;
  theoryHours: number;
  practicalHours: number;
  clinicalHours: number;
  totalHours: number;
  slotCount: number;
  freePeriods: number;
  isOverloaded: boolean;
  onLeaveToday: boolean;
}
interface SubstitutionRow {
  id: string;
  substitutionDate: string;
  reason: string | null;
  slot: {
    id: string;
    startTime: string;
    endTime: string;
    course: { name: string; code: string };
    subject: { name: string; code: string };
    room: { roomCode: string } | null;
  };
  originalFaculty: { fullName: string } | null;
  substituteFaculty: { fullName: string };
}

type TabId = "grid" | "subjects" | "rooms" | "bells" | "workload";

export function TimetableClient({
  userRole,
  isSuperAdmin,
  canWrite,
  userCollegeId,
}: {
  userRole: string;
  isSuperAdmin: boolean;
  canWrite: boolean;
  userCollegeId: string | null;
}) {
  const isStudent = userRole === "STUDENT";
  const isFaculty = userRole === "TEACHER_STAFF";

  const [tab, setTab] = React.useState<TabId>("grid");
  const [viewMode, setViewMode] = React.useState<"CLASS" | "FACULTY" | "ROOM">(
    isFaculty ? "FACULTY" : "CLASS"
  );

  // Meta state
  const [colleges, setColleges] = React.useState<CollegeOpt[]>([]);
  const [collegeId, setCollegeId] = React.useState(userCollegeId ?? "");
  const [sessions, setSessions] = React.useState<SessionOpt[]>([]);
  const [sessionId, setSessionId] = React.useState("");
  const [courses, setCourses] = React.useState<CourseOpt[]>([]);
  const [courseId, setCourseId] = React.useState("");
  const [academicYear, setAcademicYear] = React.useState(1);
  const [batchSection, setBatchSection] = React.useState("ALL");
  const [selectedFacultyId, setSelectedFacultyId] = React.useState("");
  const [selectedRoomId, setSelectedRoomId] = React.useState("");

  const [rooms, setRooms] = React.useState<RoomOpt[]>([]);
  const [templates, setTemplates] = React.useState<PeriodOpt[]>([]);
  const [faculty, setFaculty] = React.useState<FacultyOpt[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOpt[]>([]);
  const [todayDate, setTodayDate] = React.useState("");
  const [kpis, setKpis] = React.useState({
    scheduledWeeklyClasses: 0,
    activeSubjects: 0,
    facultyCount: 0,
    avgWeeklyLoad: 0,
    roomsCount: 0,
  });

  const [slots, setSlots] = React.useState<SlotRow[]>([]);
  const [workload, setWorkload] = React.useState<WorkloadRow[]>([]);
  const [substitutions, setSubstitutions] = React.useState<SubstitutionRow[]>([]);
  const [loadingMeta, setLoadingMeta] = React.useState(true);
  const [loadingSlots, setLoadingSlots] = React.useState(false);

  // Schedule / Edit Slot Modal
  const [slotModalOpen, setSlotModalOpen] = React.useState(false);
  const [editingSlot, setEditingSlot] = React.useState<SlotRow | null>(null);
  const [slotError, setSlotError] = React.useState<string | null>(null);
  const [savingSlot, setSavingSlot] = React.useState(false);
  const [slotForm, setSlotForm] = React.useState({
    courseId: "",
    academicSessionId: "",
    academicYear: 1,
    batchSection: "ALL",
    classType: "THEORY",
    subjectId: "",
    teacherId: "",
    roomId: "",
    customLocation: "",
    daysOfWeek: [1] as number[],
    startTime: "09:00",
    endTime: "10:00",
    remarks: "",
  });

  // Inline / Tab Subject Modal
  const [subjectModalOpen, setSubjectModalOpen] = React.useState(false);
  const [editingSubject, setEditingSubject] = React.useState<SubjectOpt | null>(null);
  const [savingSubject, setSavingSubject] = React.useState(false);
  const [subFilterCourse, setSubFilterCourse] = React.useState("");
  const [subFilterYear, setSubFilterYear] = React.useState("");
  const [subjectForm, setSubjectForm] = React.useState({
    courseId: "",
    academicYear: 1,
    code: "",
    name: "",
    subjectType: "THEORY",
    weeklyHoursTarget: 4,
    teacherId: "",
  });

  // Room Modal
  const [roomModalOpen, setRoomModalOpen] = React.useState(false);
  const [editingRoom, setEditingRoom] = React.useState<RoomOpt | null>(null);
  const [savingRoom, setSavingRoom] = React.useState(false);
  const [roomForm, setRoomForm] = React.useState({
    roomCode: "",
    roomName: "",
    roomType: "CLASSROOM",
    capacity: 60,
  });

  // Bell Template editor
  const [bellDraft, setBellDraft] = React.useState<PeriodOpt[]>([]);
  const [savingBell, setSavingBell] = React.useState(false);

  // Copy Timetable Modal
  const [copyOpen, setCopyOpen] = React.useState(false);
  const [copyMode, setCopyMode] = React.useState<"DAY" | "SESSION">("DAY");
  const [copyFromDay, setCopyFromDay] = React.useState(1);
  const [copyToDay, setCopyToDay] = React.useState(2);
  const [copyFromSession, setCopyFromSession] = React.useState("");
  const [copyToSession, setCopyToSession] = React.useState("");
  const [copying, setCopying] = React.useState(false);

  // Substitute Modal
  const [subTarget, setSubTarget] = React.useState<SlotRow | null>(null);
  const [subDate, setSubDate] = React.useState("");
  const [subFacultyId, setSubFacultyId] = React.useState("");
  const [subReason, setSubReason] = React.useState("");
  const [savingSub, setSavingSub] = React.useState(false);

  const loadMeta = React.useCallback(async (targetCollegeId?: string) => {
    setLoadingMeta(true);
    try {
      const qs = targetCollegeId ? `?collegeId=${encodeURIComponent(targetCollegeId)}` : "";
      const res = await fetch(`/api/timetable/meta${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not load timetable setup");
        return;
      }
      setColleges(json.colleges ?? []);
      setCollegeId(json.activeCollegeId || "");
      setSessions(json.sessions ?? []);
      setCourses(json.courses ?? []);
      setRooms(json.rooms ?? []);
      const tpl = json.templates ?? [];
      setTemplates(tpl);
      setBellDraft(tpl);
      setFaculty(json.faculty ?? []);
      setSubjects(json.subjects ?? []);
      setTodayDate(json.todayDate || "");
      setSubDate(json.todayDate || new Date().toISOString().slice(0, 10));
      setKpis(json.kpis ?? { scheduledWeeklyClasses: 0, activeSubjects: 0, facultyCount: 0, avgWeeklyLoad: 0, roomsCount: 0 });

      const defSession =
        (json.sessions ?? []).find((s: SessionOpt) => s.isCurrent)?.id ||
        (json.sessions ?? [])[0]?.id ||
        "";
      setSessionId((prev) =>
        prev && (json.sessions ?? []).some((s: SessionOpt) => s.id === prev) ? prev : defSession
      );

      if (json.selfStudent) {
        setCourseId(json.selfStudent.courseId);
        setAcademicYear(json.selfStudent.currentYear || 1);
      } else {
        setCourseId((prev) =>
          prev && (json.courses ?? []).some((c: CourseOpt) => c.id === prev)
            ? prev
            : (json.courses ?? [])[0]?.id || ""
        );
      }

      if (json.selfStaffId && isFaculty) {
        setSelectedFacultyId(json.selfStaffId);
      } else {
        setSelectedFacultyId((prev) =>
          prev && (json.faculty ?? []).some((f: FacultyOpt) => f.id === prev)
            ? prev
            : (json.faculty ?? [])[0]?.id || ""
        );
      }

      setSelectedRoomId((prev) =>
        prev && (json.rooms ?? []).some((r: RoomOpt) => r.id === prev)
          ? prev
          : (json.rooms ?? [])[0]?.id || ""
      );
    } catch {
      toast.error("Network error loading timetable data.");
    } finally {
      setLoadingMeta(false);
    }
  }, [isFaculty]);

  React.useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const loadSlots = React.useCallback(async () => {
    if (!collegeId && !isStudent && !isFaculty) return;
    setLoadingSlots(true);
    try {
      const qs = new URLSearchParams({ viewMode });
      if (collegeId) qs.set("collegeId", collegeId);
      if (sessionId) qs.set("sessionId", sessionId);
      if (viewMode === "CLASS") {
        if (courseId) qs.set("courseId", courseId);
        qs.set("academicYear", String(academicYear));
        if (batchSection !== "ALL") qs.set("batchSection", batchSection);
      } else if (viewMode === "FACULTY" && selectedFacultyId) {
        qs.set("facultyId", selectedFacultyId);
      } else if (viewMode === "ROOM" && selectedRoomId) {
        qs.set("roomId", selectedRoomId);
      }
      const res = await fetch(`/api/timetable?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not load timetable slots");
        return;
      }
      setSlots(json.data ?? []);
    } catch {
      toast.error("Network error loading weekly schedule.");
    } finally {
      setLoadingSlots(false);
    }
  }, [collegeId, sessionId, courseId, academicYear, batchSection, viewMode, selectedFacultyId, selectedRoomId, isStudent, isFaculty]);

  React.useEffect(() => {
    if (!loadingMeta) void loadSlots();
  }, [loadingMeta, loadSlots]);

  const loadWorkload = React.useCallback(async () => {
    if (!collegeId) return;
    try {
      const qs = new URLSearchParams({ collegeId });
      if (sessionId) qs.set("sessionId", sessionId);
      const [wRes, sRes] = await Promise.all([
        fetch(`/api/timetable/workload?${qs}`, { cache: "no-store" }),
        fetch(`/api/timetable/substitutions?collegeId=${encodeURIComponent(collegeId)}`, { cache: "no-store" }),
      ]);
      if (wRes.ok) {
        const wJson = await wRes.json();
        setWorkload(wJson.data ?? []);
      }
      if (sRes.ok) {
        const sJson = await sRes.json();
        setSubstitutions(sJson.data ?? []);
      }
    } catch {
      // non-fatal
    }
  }, [collegeId, sessionId]);

  React.useEffect(() => {
    if (tab === "workload") void loadWorkload();
  }, [tab, loadWorkload]);

  const activeCollege = colleges.find((c) => c.id === collegeId) ?? null;
  const activeSession = sessions.find((s) => s.id === sessionId) ?? null;
  const activeCourse = courses.find((c) => c.id === courseId) ?? null;
  const availableYears = getCourseYears(activeCourse?.durationMonths);

  const modalSubjects = React.useMemo(
    () =>
      subjects.filter(
        (s) =>
          (!slotForm.courseId || s.courseId === slotForm.courseId) &&
          Number(s.academicYear) === Number(slotForm.academicYear)
      ),
    [subjects, slotForm.courseId, slotForm.academicYear]
  );

  const filteredSubjects = React.useMemo(
    () =>
      subjects.filter((s) => {
        if (subFilterCourse && s.courseId !== subFilterCourse) return false;
        if (subFilterYear && String(s.academicYear) !== subFilterYear) return false;
        return true;
      }),
    [subjects, subFilterCourse, subFilterYear]
  );

  function openNewSlot(prefill?: { day?: number; startTime?: string; endTime?: string }) {
    setEditingSlot(null);
    setSlotError(null);
    const firstSub = subjects.find((s) => s.courseId === courseId && s.academicYear === academicYear);
    setSlotForm({
      courseId: courseId || courses[0]?.id || "",
      academicSessionId: sessionId || "",
      academicYear,
      batchSection: batchSection || "ALL",
      classType: "THEORY",
      subjectId: firstSub?.id || "",
      teacherId: firstSub?.teacherId || "",
      roomId: rooms[0]?.id || "",
      customLocation: "",
      daysOfWeek: prefill?.day ? [prefill.day] : [1],
      startTime: prefill?.startTime || templates.find((t) => !t.isBreak)?.startTime || "09:00",
      endTime: prefill?.endTime || templates.find((t) => !t.isBreak)?.endTime || "10:00",
      remarks: "",
    });
    setSlotModalOpen(true);
  }

  function openEditSlot(s: SlotRow) {
    setEditingSlot(s);
    setSlotError(null);
    setSlotForm({
      courseId: s.courseId,
      academicSessionId: s.academicSessionId || sessionId || "",
      academicYear: s.academicYear,
      batchSection: s.batchSection || "ALL",
      classType: s.classType,
      subjectId: s.subjectId,
      teacherId: s.teacherId || "",
      roomId: s.roomId || "",
      customLocation: s.customLocation || "",
      daysOfWeek: [s.dayOfWeek],
      startTime: s.startTime,
      endTime: s.endTime,
      remarks: s.remarks || "",
    });
    setSlotModalOpen(true);
  }

  async function handleSaveSlot(e: React.FormEvent) {
    e.preventDefault();
    setSlotError(null);
    if (!slotForm.subjectId) {
      setSlotError("Please select a Subject (or click + Quick Add Subject).");
      return;
    }
    if (!editingSlot && slotForm.daysOfWeek.length === 0) {
      setSlotError("Select at least one day (Mon–Sat).");
      return;
    }
    setSavingSlot(true);
    try {
      const url = editingSlot ? `/api/timetable/${editingSlot.id}` : "/api/timetable";
      const method = editingSlot ? "PATCH" : "POST";
      const payload = editingSlot
        ? {
            courseId: slotForm.courseId,
            academicSessionId: slotForm.academicSessionId || null,
            academicYear: slotForm.academicYear,
            batchSection: slotForm.batchSection,
            classType: slotForm.classType,
            subjectId: slotForm.subjectId,
            teacherId: slotForm.teacherId || null,
            roomId: slotForm.roomId || null,
            customLocation: slotForm.customLocation || null,
            dayOfWeek: slotForm.daysOfWeek[0] ?? 1,
            startTime: slotForm.startTime,
            endTime: slotForm.endTime,
            remarks: slotForm.remarks || null,
          }
        : {
            collegeId,
            ...slotForm,
            academicSessionId: slotForm.academicSessionId || null,
            teacherId: slotForm.teacherId || null,
            roomId: slotForm.roomId || null,
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSlotError(json.error || "Could not schedule class slot.");
        toast.error(json.error || "Clash or validation error.");
        return;
      }
      toast.success(json.message || (editingSlot ? "Slot updated!" : "Class scheduled!"));
      setSlotModalOpen(false);
      await Promise.all([loadSlots(), loadMeta(collegeId)]);
    } catch {
      setSlotError("Network error while saving class slot.");
    } finally {
      setSavingSlot(false);
    }
  }

  async function handleDeleteSlot(slot: SlotRow) {
    if (!confirm(`Permanently delete ${slot.subject.name} (${slot.startTime}–${slot.endTime})?`)) return;
    const res = await fetch(`/api/timetable/${slot.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Delete failed");
      return;
    }
    toast.success("Class slot deleted.");
    await Promise.all([loadSlots(), loadMeta(collegeId)]);
  }

  function openNewSubject(prefillCourseId?: string, prefillYear?: number) {
    setEditingSubject(null);
    setSubjectForm({
      courseId: prefillCourseId || courseId || courses[0]?.id || "",
      academicYear: prefillYear || academicYear || 1,
      code: "",
      name: "",
      subjectType: "THEORY",
      weeklyHoursTarget: 4,
      teacherId: "",
    });
    setSubjectModalOpen(true);
  }

  async function handleSaveSubject(e: React.FormEvent) {
    e.preventDefault();
    setSavingSubject(true);
    try {
      const url = editingSubject
        ? `/api/academics/subjects/${editingSubject.id}`
        : "/api/academics/subjects";
      const method = editingSubject ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          ...subjectForm,
          teacherId: subjectForm.teacherId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save subject");
        return;
      }
      toast.success(editingSubject ? "Subject updated!" : "Subject added cleanly!");
      setSubjectModalOpen(false);
      await loadMeta(collegeId);
      if (!editingSubject && slotModalOpen && json.data?.id) {
        setSlotForm((prev) => ({
          ...prev,
          subjectId: json.data.id,
          teacherId: prev.teacherId || json.data.teacherId || "",
        }));
      }
    } finally {
      setSavingSubject(false);
    }
  }

  async function handleDeleteSubject(id: string, name: string) {
    if (!confirm(`Delete subject "${name}"?`)) return;
    const res = await fetch(`/api/academics/subjects/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(json.error || "Delete failed"); return; }
    toast.success("Subject deleted.");
    await loadMeta(collegeId);
  }

  async function handleSaveRoom(e: React.FormEvent) {
    e.preventDefault();
    setSavingRoom(true);
    try {
      const url = editingRoom ? `/api/timetable/rooms/${editingRoom.id}` : "/api/timetable/rooms";
      const method = editingRoom ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collegeId, ...roomForm }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Could not save room"); return; }
      toast.success(editingRoom ? "Room updated!" : "Room / Lab added!");
      setRoomModalOpen(false);
      await loadMeta(collegeId);
    } finally {
      setSavingRoom(false);
    }
  }

  async function handleDeleteRoom(id: string, name: string) {
    if (!confirm(`Delete room "${name}"?`)) return;
    const res = await fetch(`/api/timetable/rooms/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(json.error || "Delete failed"); return; }
    toast.success("Room deleted.");
    await loadMeta(collegeId);
  }

  async function handleSaveBellSchedule() {
    setSavingBell(true);
    try {
      const res = await fetch("/api/timetable/templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          slots: bellDraft.map((b, i) => ({
            slotOrder: i + 1,
            label: b.label,
            startTime: b.startTime,
            endTime: b.endTime,
            isBreak: b.isBreak,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Could not save bell timings"); return; }
      toast.success(json.message || "College bell timings saved!");
      await loadMeta(collegeId);
    } finally {
      setSavingBell(false);
    }
  }

  async function handleCopyTimetable(e: React.FormEvent) {
    e.preventDefault();
    setCopying(true);
    try {
      const payload =
        copyMode === "DAY"
          ? {
              mode: "DAY",
              collegeId,
              courseId,
              academicSessionId: sessionId || null,
              academicYear,
              fromDay: copyFromDay,
              toDay: copyToDay,
            }
          : {
              mode: "SESSION",
              collegeId,
              courseId,
              fromSessionId: copyFromSession,
              toSessionId: copyToSession,
            };
      const res = await fetch("/api/timetable/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Copy failed"); return; }
      toast.success(json.message || "Timetable copied!");
      setCopyOpen(false);
      await loadSlots();
    } finally {
      setCopying(false);
    }
  }

  async function handleSaveSubstitute(e: React.FormEvent) {
    e.preventDefault();
    if (!subTarget) return;
    setSavingSub(true);
    try {
      const res = await fetch("/api/timetable/substitutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slotId: subTarget.id,
          substitutionDate: subDate,
          substituteFacultyId: subFacultyId,
          reason: subReason,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error || "Could not assign substitute"); return; }
      toast.success(json.message || "Substitute assigned!");
      setSubTarget(null);
      await Promise.all([loadSlots(), loadWorkload()]);
    } finally {
      setSavingSub(false);
    }
  }

  async function copyWhatsAppSummary() {
    const text = buildTimetableWhatsAppSummary({
      collegeName: activeCollege?.name || "AMKA EduLink",
      courseName: activeCourse ? `${activeCourse.name} (${activeCourse.code})` : "All Courses",
      sessionLabel: activeSession?.label || "Current",
      yearLabel: formatYearLabel(academicYear),
      slots: slots.map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        subjectName: s.subject.name,
        teacherName: s.teacher?.fullName ?? null,
        roomNo: s.room?.roomCode || s.roomNo,
        batchSection: s.batchSection,
      })),
    });
    try {
      await navigator.clipboard.writeText(text);
      toast.success("WhatsApp timetable summary copied! Paste directly in your group.");
    } catch {
      toast.error("Clipboard blocked — please allow clipboard permission.");
    }
  }

  const pdfHref = React.useMemo(() => {
    const qs = new URLSearchParams({ mode: viewMode === "FACULTY" ? "FACULTY" : "CLASS" });
    if (collegeId) qs.set("collegeId", collegeId);
    if (sessionId) qs.set("sessionId", sessionId);
    if (courseId) qs.set("courseId", courseId);
    qs.set("academicYear", String(academicYear));
    if (selectedFacultyId) qs.set("facultyId", selectedFacultyId);
    return `/api/pdf/timetable?${qs}`;
  }, [viewMode, collegeId, sessionId, courseId, academicYear, selectedFacultyId]);

  const excelHref = React.useMemo(() => {
    const qs = new URLSearchParams();
    if (collegeId) qs.set("collegeId", collegeId);
    if (sessionId) qs.set("sessionId", sessionId);
    if (courseId) qs.set("courseId", courseId);
    return `/api/exports/timetable?${qs}`;
  }, [collegeId, sessionId, courseId]);

  // Live pre-save clash hint check inside the modal
  const liveTeacherBusy = Boolean(
    slotForm.teacherId &&
      slots.some(
        (s) =>
          s.id !== editingSlot?.id &&
          s.teacherId === slotForm.teacherId &&
          slotForm.daysOfWeek.includes(s.dayOfWeek) &&
          slotForm.startTime < s.endTime &&
          s.startTime < slotForm.endTime
      )
  );
  const liveRoomBusy = Boolean(
    slotForm.roomId &&
      slots.some(
        (s) =>
          s.id !== editingSlot?.id &&
          s.roomId === slotForm.roomId &&
          s.room?.roomType !== "CLINICAL_WARD" &&
          slotForm.daysOfWeek.includes(s.dayOfWeek) &&
          slotForm.startTime < s.endTime &&
          s.startTime < slotForm.endTime
      )
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Academic Class Timetable
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            College-wise Mon–Sat weekly schedule with 3-way clash detection, parallel labs, bell timings, faculty workload, substitutions &amp; A4 Landscape PDF exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={pdfHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
          >
            <Download className="h-3.5 w-3.5" /> Download PDF (A4)
          </a>
          <a
            href={excelHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
          </a>
          {canWrite && (
            <Button onClick={() => openNewSlot()}>
              <Plus className="h-4 w-4" /> Schedule Class
            </Button>
          )}
        </div>
      </div>

      {/* 4 Live KPI Bento Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: "Scheduled Weekly Classes", value: kpis.scheduledWeeklyClasses, icon: CalendarClock, tone: "bg-blue-50 text-blue-700" },
          { label: "Active Subjects", value: kpis.activeSubjects, icon: BookOpen, tone: "bg-purple-50 text-purple-700" },
          { label: "Faculty & Avg Load", value: `${kpis.facultyCount} · ${kpis.avgWeeklyLoad}h/wk`, icon: Users, tone: "bg-emerald-50 text-emerald-700" },
          { label: "Rooms / Labs Configured", value: kpis.roomsCount, icon: Building2, tone: "bg-amber-50 text-amber-700" },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
                <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{k.value}</p>
              </div>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${k.tone}`}>
                <Icon className="h-5 w-5" />
              </div>
            </Card>
          );
        })}
      </div>

      {/* 5 Clean Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {(
          [
            { id: "grid", label: "Weekly Timetable Grid", icon: CalendarClock, show: true },
            { id: "subjects", label: "Subjects Master", icon: BookOpen, show: !isStudent },
            { id: "rooms", label: "Rooms & Labs", icon: Building2, show: !isStudent },
            { id: "bells", label: "Bell Timings", icon: Clock, show: canWrite },
            { id: "workload", label: "Workload & Substitutions", icon: UserCheck, show: !isStudent },
          ] as const
        )
          .filter((t) => t.show)
          .map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer transition-colors",
                  tab === t.id
                    ? "bg-blue-900 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                )}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
      </div>

      {/* TAB 1: WEEKLY TIMETABLE GRID */}
      {tab === "grid" && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            {/* View Mode Switcher + Productivity Tools */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                {(
                  [
                    { id: "CLASS", label: "Class / Batch View" },
                    { id: "FACULTY", label: isFaculty ? "My Weekly Timetable" : "Faculty-Wise View" },
                    { id: "ROOM", label: "Room / Lab View" },
                  ] as const
                )
                  .filter((v) => !isStudent || v.id === "CLASS")
                  .map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setViewMode(v.id)}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors",
                        viewMode === v.id ? "bg-white text-blue-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      {v.label}
                    </button>
                  ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={copyWhatsAppSummary}>
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> WhatsApp Share
                </Button>
                {canWrite && viewMode === "CLASS" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCopyFromSession(sessions[1]?.id || sessions[0]?.id || "");
                      setCopyToSession(sessionId || sessions[0]?.id || "");
                      setCopyOpen(true);
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Timetable
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => void loadSlots()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Smart Cascading Filter Bar */}
            {!isStudent && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <Label htmlFor="tt-college">College</Label>
                  <Select
                    id="tt-college"
                    value={collegeId}
                    onChange={(e) => {
                      setCollegeId(e.target.value);
                      void loadMeta(e.target.value);
                    }}
                  >
                    {colleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="tt-session">Academic Session</Label>
                  <Select id="tt-session" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                    <option value="">All Sessions</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} {s.isCurrent ? "(Current)" : ""}
                      </option>
                    ))}
                  </Select>
                </div>

                {viewMode === "CLASS" && (
                  <>
                    <div>
                      <Label htmlFor="tt-course">Course</Label>
                      <Select id="tt-course" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.code})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="tt-year">Academic Year</Label>
                      <Select
                        id="tt-year"
                        value={String(academicYear)}
                        onChange={(e) => setAcademicYear(Number(e.target.value))}
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={String(y)}>
                            {formatYearLabel(y)}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="tt-batch">Batch / Section</Label>
                      <Select id="tt-batch" value={batchSection} onChange={(e) => setBatchSection(e.target.value)}>
                        <option value="ALL">All Batches</option>
                        <option value="Batch A">Batch A</option>
                        <option value="Batch B">Batch B</option>
                      </Select>
                    </div>
                  </>
                )}

                {viewMode === "FACULTY" && (
                  <div className="sm:col-span-3">
                    <Label htmlFor="tt-fac">Select Faculty</Label>
                    <Select
                      id="tt-fac"
                      value={selectedFacultyId}
                      onChange={(e) => setSelectedFacultyId(e.target.value)}
                    >
                      {faculty.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.fullName} — {f.designation} ({f.weeklyHours} hrs/wk)
                        </option>
                      ))}
                    </Select>
                  </div>
                )}

                {viewMode === "ROOM" && (
                  <div className="sm:col-span-3">
                    <Label htmlFor="tt-room">Select Room / Lab / Ward</Label>
                    <Select
                      id="tt-room"
                      value={selectedRoomId}
                      onChange={(e) => setSelectedRoomId(e.target.value)}
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.roomCode} — {r.roomName} ({ROOM_TYPE_LABELS[r.roomType] ?? r.roomType}, cap {r.capacity})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            )}

            {/* Color Legend */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              {Object.entries(CLASS_TYPE_META).map(([key, meta]) => (
                <span key={key} className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold", meta.badgeClass)}>
                  {meta.label}
                </span>
              ))}
            </div>
          </Card>

          {/* Interactive Mon–Sat Matrix Grid */}
          <Card className="overflow-hidden">
            {loadingMeta || loadingSlots ? (
              <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading timetable grid...
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="w-28 border border-slate-700 px-3 py-3 text-left font-bold uppercase tracking-wide text-[11px]">
                        Period / Time
                      </th>
                      {DAY_OPTIONS.map((d) => (
                        <th key={d.value} className="border border-slate-700 px-3 py-3 text-center font-bold uppercase tracking-wide text-[11px]">
                          {d.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {templates.map((p) => {
                      if (p.isBreak) {
                        return (
                          <tr key={`${p.slotOrder}-brk`} className="bg-slate-100/90">
                            <td colSpan={7} className="border border-slate-200 px-4 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              {p.label} ({p.startTime} – {p.endTime})
                            </td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={`${p.slotOrder}-${p.startTime}`} className="align-top">
                          <td className="border border-slate-200 bg-slate-50 px-3 py-3 whitespace-nowrap">
                            <p className="font-bold text-slate-900">{p.label}</p>
                            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                              {p.startTime}–{p.endTime}
                            </p>
                          </td>
                          {DAY_OPTIONS.map((d) => {
                            const cellSlots = slots.filter(
                              (s) =>
                                s.dayOfWeek === d.value &&
                                s.startTime < p.endTime &&
                                p.startTime < s.endTime
                            );
                            return (
                              <td key={d.value} className="border border-slate-200 p-1.5 w-[14.5%] min-h-[96px]">
                                <div className="space-y-1.5 min-h-[82px]">
                                  {cellSlots.map((s) => {
                                    const meta = CLASS_TYPE_META[s.classType] ?? CLASS_TYPE_META.THEORY;
                                    const attUrl = `/attendance?collegeId=${encodeURIComponent(s.collegeId)}&courseId=${encodeURIComponent(s.courseId)}&subjectId=${encodeURIComponent(s.subjectId)}`;
                                    return (
                                      <div
                                        key={s.id}
                                        className={cn(
                                          "rounded-lg border p-2 transition-all space-y-1",
                                          meta.cardClass
                                        )}
                                      >
                                        <div className="flex items-start justify-between gap-1">
                                          <span className="font-bold text-[11px] leading-tight line-clamp-2">
                                            {s.subject.name}
                                          </span>
                                          {s.batchSection && s.batchSection !== "ALL" && (
                                            <span className="shrink-0 rounded bg-white/80 px-1 py-0.5 text-[9px] font-bold">
                                              {s.batchSection}
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[10px] opacity-75 font-mono">
                                          {s.subject.code} · {meta.short}
                                        </p>
                                        <p className="text-[10px] font-semibold flex items-center gap-1 truncate">
                                          {s.teacherOnLeaveToday && (
                                            <span className="h-2 w-2 rounded-full bg-red-500 shrink-0" title="Faculty on approved leave today!" />
                                          )}
                                          <span className="truncate">
                                            {s.todaySubstitution
                                              ? `Proxy: ${s.todaySubstitution.substituteFacultyName}`
                                              : s.teacher?.fullName || "Faculty TBA"}
                                          </span>
                                        </p>
                                        <p className="text-[10px] opacity-80 truncate">
                                          {s.room?.roomCode || s.roomNo}
                                          {viewMode !== "CLASS" ? ` · ${s.course.name} Y${s.academicYear}` : ""}
                                        </p>

                                        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-black/10">
                                          {!isStudent && (
                                            <Link
                                              href={attUrl}
                                              title="Mark Attendance"
                                              className="inline-flex items-center gap-0.5 rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-bold hover:bg-white"
                                            >
                                              <ClipboardCheck className="h-2.5 w-2.5" /> Att
                                            </Link>
                                          )}
                                          {canWrite && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={() => openEditSlot(s)}
                                                title="Edit slot"
                                                className="rounded bg-white/80 p-1 hover:bg-white cursor-pointer"
                                              >
                                                <Pencil className="h-2.5 w-2.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setSubTarget(s);
                                                  setSubDate(todayDate || new Date().toISOString().slice(0, 10));
                                                  setSubFacultyId(faculty.find((f) => f.id !== s.teacherId)?.id || "");
                                                  setSubReason(s.teacherOnLeaveToday ? "Faculty on approved leave" : "");
                                                }}
                                                title="Assign Substitute / Proxy"
                                                className="rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-bold hover:bg-white cursor-pointer"
                                              >
                                                Sub
                                              </button>
                                              {isSuperAdmin && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteSlot(s)}
                                                  title="Delete slot (Super Admin)"
                                                  className="rounded bg-white/80 p-1 text-red-600 hover:bg-red-50 cursor-pointer ml-auto"
                                                >
                                                  <Trash2 className="h-2.5 w-2.5" />
                                                </button>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}

                                  {canWrite && cellSlots.length === 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openNewSlot({
                                          day: d.value,
                                          startTime: p.startTime,
                                          endTime: p.endTime,
                                        })
                                      }
                                      className="flex h-[78px] w-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-slate-300 hover:border-blue-400 hover:bg-blue-50/50 hover:text-blue-600 transition-colors cursor-pointer"
                                      title={`Schedule ${d.label} ${p.startTime}–${p.endTime}`}
                                    >
                                      <Plus className="h-4 w-4" />
                                    </button>
                                  )}
                                  {canWrite && cellSlots.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openNewSlot({
                                          day: d.value,
                                          startTime: p.startTime,
                                          endTime: p.endTime,
                                        })
                                      }
                                      className="w-full rounded border border-dashed border-slate-200 py-0.5 text-[9px] font-semibold text-slate-400 hover:border-blue-400 hover:text-blue-600 cursor-pointer"
                                    >
                                      + Add Batch
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: SUBJECTS MASTER */}
      {tab === "subjects" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={subFilterCourse} onChange={(e) => setSubFilterCourse(e.target.value)} className="w-60">
                <option value="">All Courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </Select>
              <Select value={subFilterYear} onChange={(e) => setSubFilterYear(e.target.value)} className="w-36">
                <option value="">All Years</option>
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={String(y)}>{formatYearLabel(y)}</option>
                ))}
              </Select>
            </div>
            {canWrite && (
              <Button onClick={() => openNewSubject(subFilterCourse || courseId, Number(subFilterYear) || academicYear)}>
                <Plus className="h-4 w-4" /> Add Subject
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Subject Name</th>
                  <th className="px-4 py-2.5">Course &amp; Year</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Weekly Hrs</th>
                  <th className="px-4 py-2.5">Default Faculty</th>
                  {canWrite && <th className="px-4 py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubjects.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No subjects added yet. Click &ldquo;+ Add Subject&rdquo; to populate the Timetable dropdown.
                    </td>
                  </tr>
                ) : (
                  filteredSubjects.map((s) => {
                    const c = courses.find((x) => x.id === s.courseId);
                    const f = faculty.find((x) => x.id === s.teacherId);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-slate-800">{s.code}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{s.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {c ? `${c.name}` : "—"} · {formatYearLabel(s.academicYear)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="info">{SUBJECT_TYPE_LABELS[s.subjectType] ?? s.subjectType}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{s.weeklyHoursTarget} hrs/wk</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{f?.fullName || "—"}</td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingSubject(s);
                                setSubjectForm({
                                  courseId: s.courseId,
                                  academicYear: s.academicYear,
                                  code: s.code,
                                  name: s.name,
                                  subjectType: s.subjectType,
                                  weeklyHoursTarget: s.weeklyHoursTarget,
                                  teacherId: s.teacherId || "",
                                });
                                setSubjectModalOpen(true);
                              }}
                            >
                              Edit
                            </Button>
                            {isSuperAdmin && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-red-600 ml-1"
                                onClick={() => handleDeleteSubject(s.id, s.name)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: ROOMS & LABS */}
      {tab === "rooms" && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Rooms, Labs &amp; Clinical Wards — {activeCollege?.name || "College"}
              </h2>
              <p className="text-xs text-slate-500">
                Structured rooms power clash-proof scheduling. Clinical Wards allow shared hospital postings.
              </p>
            </div>
            {canWrite && (
              <Button
                onClick={() => {
                  setEditingRoom(null);
                  setRoomForm({ roomCode: "", roomName: "", roomType: "CLASSROOM", capacity: 60 });
                  setRoomModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Add Room / Lab
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {rooms.length === 0 ? (
              <p className="text-xs text-slate-500 col-span-full py-8 text-center">
                No classrooms, labs, or wards added for this college yet.
              </p>
            ) : (
              rooms.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-blue-800 bg-blue-50 rounded px-2 py-0.5">
                        {r.roomCode}
                      </span>
                      <h3 className="mt-1.5 text-sm font-bold text-slate-900">{r.roomName}</h3>
                    </div>
                    <Badge variant={r.roomType === "CLINICAL_WARD" ? "success" : "muted"}>
                      {r.roomType.replace("_", " ")}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">Capacity: {r.capacity} students</p>
                  {canWrite && (
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingRoom(r);
                          setRoomForm({
                            roomCode: r.roomCode,
                            roomName: r.roomName,
                            roomType: r.roomType,
                            capacity: r.capacity,
                          });
                          setRoomModalOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      {isSuperAdmin && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 ml-auto"
                          onClick={() => handleDeleteRoom(r.id, r.roomName)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {/* TAB 4: BELL TIMINGS */}
      {tab === "bells" && canWrite && (
        <Card className="p-5 space-y-4 max-w-3xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                College Period / Bell Timing Template — {activeCollege?.name}
              </h2>
              <p className="text-xs text-slate-500">
                Configure periods, tea break, and lunch break so the Mon–Sat matrix aligns with your real bell schedule.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setBellDraft((prev) => [
                  ...prev,
                  {
                    slotOrder: prev.length + 1,
                    label: `Period ${prev.length + 1}`,
                    startTime: "16:30",
                    endTime: "17:30",
                    isBreak: false,
                  },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" /> Add Row
            </Button>
          </div>
          <div className="space-y-2">
            {bellDraft.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <Input
                  className="col-span-4 bg-white"
                  value={row.label}
                  onChange={(e) => {
                    const next = [...bellDraft];
                    next[idx] = { ...next[idx], label: e.target.value };
                    setBellDraft(next);
                  }}
                />
                <Input
                  className="col-span-3 bg-white font-mono"
                  type="time"
                  value={row.startTime}
                  onChange={(e) => {
                    const next = [...bellDraft];
                    next[idx] = { ...next[idx], startTime: e.target.value };
                    setBellDraft(next);
                  }}
                />
                <Input
                  className="col-span-3 bg-white font-mono"
                  type="time"
                  value={row.endTime}
                  onChange={(e) => {
                    const next = [...bellDraft];
                    next[idx] = { ...next[idx], endTime: e.target.value };
                    setBellDraft(next);
                  }}
                />
                <div className="col-span-2 flex items-center justify-end gap-1.5">
                  <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.isBreak}
                      onChange={(e) => {
                        const next = [...bellDraft];
                        next[idx] = { ...next[idx], isBreak: e.target.checked };
                        setBellDraft(next);
                      }}
                    />
                    Break
                  </label>
                  <button
                    type="button"
                    onClick={() => setBellDraft((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-500 p-1 hover:bg-red-50 rounded cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <Button onClick={handleSaveBellSchedule} disabled={savingBell}>
              {savingBell ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : <><Save className="h-4 w-4" /> Save Bell Schedule</>}
            </Button>
          </div>
        </Card>
      )}

      {/* TAB 5: FACULTY WORKLOAD & SUBSTITUTIONS */}
      {tab === "workload" && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Faculty Weekly Workload</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Faculty</th>
                    <th className="px-4 py-2.5 text-center">Theory Hrs</th>
                    <th className="px-4 py-2.5 text-center">Practical Hrs</th>
                    <th className="px-4 py-2.5 text-center">Clinical Hrs</th>
                    <th className="px-4 py-2.5 text-center">Total Hrs / Wk</th>
                    <th className="px-4 py-2.5 text-center">Free Periods</th>
                    <th className="px-4 py-2.5 text-right">Status / PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workload.map((w) => (
                    <tr key={w.id} className={w.onLeaveToday ? "bg-red-50/40" : w.isOverloaded ? "bg-amber-50/40" : ""}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{w.fullName}</p>
                        <p className="text-[11px] text-slate-500">{w.designation} · {w.employeeCode}</p>
                      </td>
                      <td className="px-4 py-3 text-center">{w.theoryHours}</td>
                      <td className="px-4 py-3 text-center">{w.practicalHours}</td>
                      <td className="px-4 py-3 text-center">{w.clinicalHours}</td>
                      <td className="px-4 py-3 text-center font-bold text-slate-900">{w.totalHours} hrs</td>
                      <td className="px-4 py-3 text-center text-slate-600">{w.freePeriods}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {w.onLeaveToday && <Badge variant="danger">On Leave Today</Badge>}
                        {w.isOverloaded && <Badge variant="warning">High Load</Badge>}
                        <a
                          href={`/api/pdf/timetable?mode=FACULTY&collegeId=${encodeURIComponent(collegeId)}&sessionId=${encodeURIComponent(sessionId)}&facultyId=${encodeURIComponent(w.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          <Download className="h-3 w-3" /> PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">Recent Daily Substitutions / Proxy Log</h2>
            {substitutions.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No substitutions logged yet. Click &ldquo;Sub&rdquo; on any class card to assign a proxy teacher.</p>
            ) : (
              <div className="space-y-2">
                {substitutions.map((sub) => (
                  <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs">
                    <div>
                      <span className="font-mono font-bold text-blue-800">{sub.substitutionDate.slice(0, 10)}</span>
                      <span className="mx-2 text-slate-400">·</span>
                      <strong>{sub.slot.subject.name}</strong> ({sub.slot.course.name}, {sub.slot.startTime}–{sub.slot.endTime})
                    </div>
                    <div className="text-slate-700">
                      {sub.originalFaculty?.fullName || "TBA"} → <strong>{sub.substituteFaculty.fullName}</strong>
                      {sub.reason ? ` (${sub.reason})` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* SCHEDULE / EDIT CLASS SLOT MODAL */}
      <Modal
        open={slotModalOpen}
        onClose={() => !savingSlot && setSlotModalOpen(false)}
        title={editingSlot ? "Edit Class Slot" : "Schedule Class Slot"}
        description="3-way server clash detection prevents overlapping Teacher, Room/Lab, and Class/Batch conflicts."
        size="lg"
      >
        <form onSubmit={handleSaveSlot} className="space-y-4">
          {slotError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              <span>{slotError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label>Course *</Label>
              <Select
                value={slotForm.courseId}
                onChange={(e) => setSlotForm({ ...slotForm, courseId: e.target.value, subjectId: "" })}
                required
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Academic Year *</Label>
              <Select
                value={String(slotForm.academicYear)}
                onChange={(e) => setSlotForm({ ...slotForm, academicYear: Number(e.target.value), subjectId: "" })}
              >
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={String(y)}>{formatYearLabel(y)}</option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Batch / Section</Label>
              <Select
                value={slotForm.batchSection}
                onChange={(e) => setSlotForm({ ...slotForm, batchSection: e.target.value })}
              >
                <option value="ALL">All Batches</option>
                <option value="Batch A">Batch A (Parallel Lab OK)</option>
                <option value="Batch B">Batch B (Parallel Lab OK)</option>
              </Select>
            </div>
            <div>
              <Label>Class Type *</Label>
              <Select
                value={slotForm.classType}
                onChange={(e) => setSlotForm({ ...slotForm, classType: e.target.value })}
              >
                {Object.entries(CLASS_TYPE_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </Select>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <Label className="mb-0">Subject *</Label>
                <button
                  type="button"
                  onClick={() => openNewSubject(slotForm.courseId, slotForm.academicYear)}
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  + Quick Add Subject
                </button>
              </div>
              <Select
                value={slotForm.subjectId}
                onChange={(e) => {
                  const sub = subjects.find((x) => x.id === e.target.value);
                  setSlotForm({
                    ...slotForm,
                    subjectId: e.target.value,
                    teacherId: slotForm.teacherId || sub?.teacherId || "",
                  });
                }}
                required
              >
                <option value="">Select subject for this course &amp; year...</option>
                {modalSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name} ({SUBJECT_TYPE_LABELS[s.subjectType] ?? s.subjectType})
                  </option>
                ))}
              </Select>
              {modalSubjects.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  No subjects yet for this Course &amp; Year — click &ldquo;+ Quick Add Subject&rdquo; right above!
                </p>
              )}
            </div>

            <div>
              <Label>Faculty</Label>
              <Select
                value={slotForm.teacherId}
                onChange={(e) => setSlotForm({ ...slotForm, teacherId: e.target.value })}
              >
                <option value="">Assign later (TBA)</option>
                {faculty.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.fullName} — {f.designation} ({f.weeklyHours} hrs/wk)
                  </option>
                ))}
              </Select>
              {slotForm.teacherId && (
                <p className={`mt-1 text-[11px] font-semibold flex items-center gap-1 ${liveTeacherBusy ? "text-red-600" : "text-emerald-700"}`}>
                  {liveTeacherBusy ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                  {liveTeacherBusy ? "Teacher appears busy in this view" : "Faculty Free ✓"}
                </p>
              )}
            </div>

            <div>
              <Label>Room / Lab / Ward</Label>
              <Select
                value={slotForm.roomId}
                onChange={(e) => setSlotForm({ ...slotForm, roomId: e.target.value })}
              >
                <option value="">Custom / External Location</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.roomCode} — {r.roomName} (cap {r.capacity})
                  </option>
                ))}
              </Select>
              {slotForm.roomId ? (
                <p className={`mt-1 text-[11px] font-semibold flex items-center gap-1 ${liveRoomBusy ? "text-red-600" : "text-emerald-700"}`}>
                  {liveRoomBusy ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                  {liveRoomBusy ? "Room appears occupied" : "Room Free ✓"}
                </p>
              ) : (
                <Input
                  className="mt-2"
                  placeholder="e.g. Govt Hospital Ward-3"
                  value={slotForm.customLocation}
                  onChange={(e) => setSlotForm({ ...slotForm, customLocation: e.target.value })}
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <Label>{editingSlot ? "Day *" : "Multi-Day Quick Schedule (select 1 or more days) *"}</Label>
              <div className="flex flex-wrap gap-2">
                {DAY_OPTIONS.map((d) => {
                  const checked = slotForm.daysOfWeek.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => {
                        if (editingSlot) {
                          setSlotForm({ ...slotForm, daysOfWeek: [d.value] });
                        } else {
                          setSlotForm({
                            ...slotForm,
                            daysOfWeek: checked
                              ? slotForm.daysOfWeek.filter((x) => x !== d.value)
                              : [...slotForm.daysOfWeek, d.value],
                          });
                        }
                      }}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer",
                        checked
                          ? "border-blue-700 bg-blue-900 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <Label>Start Time *</Label>
              <Input
                type="time"
                value={slotForm.startTime}
                onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>End Time *</Label>
              <Input
                type="time"
                value={slotForm.endTime}
                onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSlotModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingSlot}>
              {savingSlot ? "Saving..." : editingSlot ? "Update Slot" : "Save Schedule"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* SUBJECT MODAL */}
      <Modal
        open={subjectModalOpen}
        onClose={() => !savingSubject && setSubjectModalOpen(false)}
        title={editingSubject ? "Edit Subject" : "Quick Add Subject"}
        size="md"
      >
        <form onSubmit={handleSaveSubject} className="space-y-3.5">
          <div>
            <Label>Course *</Label>
            <Select value={subjectForm.courseId} onChange={(e) => setSubjectForm({ ...subjectForm, courseId: e.target.value })} required>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Academic Year *</Label>
              <Select value={String(subjectForm.academicYear)} onChange={(e) => setSubjectForm({ ...subjectForm, academicYear: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((y) => <option key={y} value={String(y)}>{formatYearLabel(y)}</option>)}
              </Select>
            </div>
            <div>
              <Label>Subject Code *</Label>
              <Input value={subjectForm.code} onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value.toUpperCase() })} placeholder="e.g. ANAT-101" required />
            </div>
          </div>
          <div>
            <Label>Subject Name *</Label>
            <Input value={subjectForm.name} onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })} placeholder="e.g. Anatomy & Physiology" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Subject Type</Label>
              <Select value={subjectForm.subjectType} onChange={(e) => setSubjectForm({ ...subjectForm, subjectType: e.target.value })}>
                {Object.entries(SUBJECT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </div>
            <div>
              <Label>Weekly Hours Target</Label>
              <Input type="number" min={1} max={40} value={subjectForm.weeklyHoursTarget} onChange={(e) => setSubjectForm({ ...subjectForm, weeklyHoursTarget: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Default Faculty (optional)</Label>
            <Select value={subjectForm.teacherId} onChange={(e) => setSubjectForm({ ...subjectForm, teacherId: e.target.value })}>
              <option value="">None</option>
              {faculty.map((f) => <option key={f.id} value={f.id}>{f.fullName} — {f.designation}</option>)}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSubjectModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingSubject}>{savingSubject ? "Saving..." : "Save Subject"}</Button>
          </div>
        </form>
      </Modal>

      {/* ROOM MODAL */}
      <Modal
        open={roomModalOpen}
        onClose={() => !savingRoom && setRoomModalOpen(false)}
        title={editingRoom ? "Edit Room / Lab / Ward" : "Add Room / Lab / Ward"}
        size="md"
      >
        <form onSubmit={handleSaveRoom} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Room Code *</Label>
              <Input value={roomForm.roomCode} onChange={(e) => setRoomForm({ ...roomForm, roomCode: e.target.value.toUpperCase() })} placeholder="e.g. LH-101" required />
            </div>
            <div>
              <Label>Capacity *</Label>
              <Input type="number" min={1} max={2000} value={roomForm.capacity} onChange={(e) => setRoomForm({ ...roomForm, capacity: Number(e.target.value) })} required />
            </div>
          </div>
          <div>
            <Label>Room / Lab Name *</Label>
            <Input value={roomForm.roomName} onChange={(e) => setRoomForm({ ...roomForm, roomName: e.target.value })} placeholder="e.g. Lecture Hall 101" required />
          </div>
          <div>
            <Label>Type *</Label>
            <Select value={roomForm.roomType} onChange={(e) => setRoomForm({ ...roomForm, roomType: e.target.value })}>
              {Object.entries(ROOM_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRoomModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingRoom}>{savingRoom ? "Saving..." : "Save Room"}</Button>
          </div>
        </form>
      </Modal>

      {/* COPY TIMETABLE MODAL */}
      <Modal open={copyOpen} onClose={() => !copying && setCopyOpen(false)} title="Copy Timetable" size="md">
        <form onSubmit={handleCopyTimetable} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setCopyMode("DAY")} className={cn("rounded-lg border p-2.5 text-xs font-bold cursor-pointer", copyMode === "DAY" ? "border-blue-700 bg-blue-50 text-blue-900" : "border-slate-200")}>Copy Day → Day</button>
            <button type="button" onClick={() => setCopyMode("SESSION")} className={cn("rounded-lg border p-2.5 text-xs font-bold cursor-pointer", copyMode === "SESSION" ? "border-blue-700 bg-blue-50 text-blue-900" : "border-slate-200")}>Copy Session → Session</button>
          </div>
          {copyMode === "DAY" ? (
            <div className="grid grid-cols-2 gap-3">
              <div><Label>From Day</Label><Select value={String(copyFromDay)} onChange={(e) => setCopyFromDay(Number(e.target.value))}>{DAY_OPTIONS.map((d) => <option key={d.value} value={String(d.value)}>{d.label}</option>)}</Select></div>
              <div><Label>To Day</Label><Select value={String(copyToDay)} onChange={(e) => setCopyToDay(Number(e.target.value))}>{DAY_OPTIONS.map((d) => <option key={d.value} value={String(d.value)}>{d.label}</option>)}</Select></div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div><Label>From Session</Label><Select value={copyFromSession} onChange={(e) => setCopyFromSession(e.target.value)}>{sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></div>
              <div><Label>To Session</Label><Select value={copyToSession} onChange={(e) => setCopyToSession(e.target.value)}>{sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCopyOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={copying}>{copying ? "Copying..." : "Copy Now"}</Button>
          </div>
        </form>
      </Modal>

      {/* ASSIGN SUBSTITUTE MODAL */}
      <Modal
        open={Boolean(subTarget)}
        onClose={() => !savingSub && setSubTarget(null)}
        title="Assign Substitute / Proxy Faculty"
        description={subTarget ? `${subTarget.subject.name} (${subTarget.startTime}–${subTarget.endTime})` : ""}
        size="md"
      >
        <form onSubmit={handleSaveSubstitute} className="space-y-3.5">
          <div><Label>Date *</Label><Input type="date" value={subDate} onChange={(e) => setSubDate(e.target.value)} required /></div>
          <div>
            <Label>Substitute Faculty *</Label>
            <Select value={subFacultyId} onChange={(e) => setSubFacultyId(e.target.value)} required>
              <option value="">Select substitute...</option>
              {faculty.map((f) => <option key={f.id} value={f.id}>{f.fullName} — {f.designation} {f.onLeaveToday ? "(On Leave)" : ""}</option>)}
            </Select>
          </div>
          <div><Label>Reason</Label><Input value={subReason} onChange={(e) => setSubReason(e.target.value)} placeholder="e.g. Faculty on leave" /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSubTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={savingSub}>{savingSub ? "Assigning..." : "Assign Substitute"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
