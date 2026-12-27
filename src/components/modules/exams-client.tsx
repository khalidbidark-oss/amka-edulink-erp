"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import {
  buildResultWhatsAppText,
  computeSubjectMarkOutcome,
  ELIGIBILITY_META,
  EXAM_STATUS_META,
  EXAM_TYPE_LABELS,
} from "@/lib/exam-helpers";
import { formatYearLabel, getCourseYears } from "@/lib/timetable-helpers";
import { cn, formatDate, formatINR } from "@/lib/utils";

type ExamTab = "cycles" | "halltickets" | "marks" | "results" | "backlogs";

interface CollegeOpt { id: string; name: string; code: string }
interface SessionOpt { id: string; label: string; isCurrent: boolean; collegeId: string | null }
interface CourseOpt { id: string; name: string; code: string; durationMonths: number }
interface RoomOpt { id: string; roomCode: string; roomName: string; roomType: string; capacity: number }
interface FacultyOpt { id: string; employeeCode: string; fullName: string; designation: string; department: string }
interface SubjectOpt { id: string; courseId: string; code: string; name: string; academicYear: number; subjectType: string }

interface ExamScheduleRow {
  id: string;
  subjectId: string;
  examDate: string;
  startTime: string;
  endTime: string;
  roomNo: string;
  roomId: string | null;
  invigilatorFacultyId: string | null;
  theoryMaxMarks: string | number;
  theoryPassMarks: string | number;
  internalMaxMarks: string | number;
  internalPassMarks: string | number;
  practicalMaxMarks: string | number;
  practicalPassMarks: string | number;
  maxMarks: string | number;
  passMarks: string | number;
  subject: { id: string; code: string; name: string; subjectType: string };
  room: { id: string; roomCode: string; roomName: string } | null;
  invigilatorFaculty: { id: string; fullName: string; designation: string } | null;
  _count: { marks: number };
}

interface AdmitCardRow {
  id: string;
  studentId: string;
  seatNo: string;
  hallTicketNo: string | null;
  theoryAttendancePct: string | number | null;
  practicalAttendancePct: string | number | null;
  feePendingAmount: string | number;
  eligibilityStatus: string;
  condonationReason: string | null;
  student: { id: string; fullName: string; enrollmentNo: string; phone: string };
}

interface ResultRow {
  id: string;
  studentId: string;
  totalMarks: string | number;
  maxTotal: string | number;
  percentage: string | number;
  overallGrade: string;
  overallDivision: string | null;
  backlogCount: number;
  backlogSubjectsJson: Array<{ code?: string; name?: string; status?: string }> | null;
  classRank: number | null;
  resultStatus: string;
  publishedAt: string;
  student: { id: string; fullName: string; enrollmentNo: string; phone: string };
}

interface ExamCycleRow {
  id: string;
  collegeId: string;
  courseId: string;
  sessionId: string;
  name: string;
  examType: string;
  academicYear: number;
  startDate: string | null;
  endDate: string | null;
  minAttendanceTheoryPct: string | number;
  minAttendancePracticalPct: string | number;
  requireFeeClearance: boolean;
  status: string;
  isPublished: boolean;
  isLocked: boolean;
  publishedAt: string | null;
  college: CollegeOpt;
  course: CourseOpt;
  session: { id: string; label: string };
  schedules: ExamScheduleRow[];
  admitCards: AdmitCardRow[];
  results: ResultRow[];
}

interface MarkEntryRow {
  studentId: string;
  fullName: string;
  enrollmentNo: string;
  hallTicketNo: string | null;
  eligibilityStatus: string;
  theoryMarks: number | null;
  internalMarks: number | null;
  practicalMarks: number | null;
  isAbsent: boolean;
  remarks: string;
}

interface BacklogPayload {
  backlogs: Array<{
    id: string;
    backlogCount: number;
    backlogSubjectsJson: Array<{ code?: string; name?: string; status?: string }> | null;
    resultStatus: string;
    percentage: string | number;
    student: { id: string; fullName: string; enrollmentNo: string; currentYear: number; phone: string };
    exam: {
      id: string;
      name: string;
      academicYear: number;
      collegeId: string;
      courseId: string;
      sessionId: string;
      course: { name: string; code: string };
      college: { name: string; code: string };
    };
  }>;
  divisionCounts: Record<string, number>;
  toppers: Array<{
    id: string;
    percentage: string | number;
    overallDivision: string | null;
    student: { fullName: string; enrollmentNo: string };
    exam: { name: string; academicYear: number; course: { name: string } };
  }>;
  subjectPassRates: Array<{ code: string; name: string; total: number; pass: number; passPct: number }>;
}

const EXAM_TYPES = [
  "INTERNAL_ASSESSMENT",
  "MODEL_PRE_UNIVERSITY",
  "PRACTICAL_CLINICAL",
  "UNIVERSITY_ANNUAL",
  "SUPPLEMENTARY",
];

function waLink(phone: string, text: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function ExamsClient({
  userRole,
  isSuperAdmin,
  canManage,
  canEnterMarks,
  canPublish,
  studentProfileId,
}: {
  userRole: string;
  isSuperAdmin: boolean;
  canManage: boolean;
  canEnterMarks: boolean;
  canPublish: boolean;
  studentProfileId: string | null;
}) {
  const isStudent = userRole === "STUDENT";
  const [tab, setTab] = React.useState<ExamTab>("cycles");
  const [loadingMeta, setLoadingMeta] = React.useState(true);
  const [loadingExams, setLoadingExams] = React.useState(false);

  const [colleges, setColleges] = React.useState<CollegeOpt[]>([]);
  const [sessions, setSessions] = React.useState<SessionOpt[]>([]);
  const [courses, setCourses] = React.useState<CourseOpt[]>([]);
  const [rooms, setRooms] = React.useState<RoomOpt[]>([]);
  const [faculty, setFaculty] = React.useState<FacultyOpt[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOpt[]>([]);

  const [selectedCollegeId, setSelectedCollegeId] = React.useState("");
  const [filterSessionId, setFilterSessionId] = React.useState("");
  const [filterCourseId, setFilterCourseId] = React.useState("");

  const [exams, setExams] = React.useState<ExamCycleRow[]>([]);
  const [kpis, setKpis] = React.useState({
    activeCycles: 0,
    hallTicketsIssued: 0,
    publishedResultsCount: 0,
    overallPassPct: 0,
    activeBacklogs: 0,
  });
  const [selectedExamId, setSelectedExamId] = React.useState("");

  // Modals & forms
  const [cycleModalOpen, setCycleModalOpen] = React.useState(false);
  const [editingCycleId, setEditingCycleId] = React.useState<string | null>(null);
  const [cycleForm, setCycleForm] = React.useState({
    collegeId: "",
    courseId: "",
    sessionId: "",
    name: "",
    examType: "INTERNAL_ASSESSMENT",
    academicYear: 1,
    startDate: "",
    endDate: "",
    minAttendanceTheoryPct: 75,
    minAttendancePracticalPct: 80,
    requireFeeClearance: false,
  });
  const [savingCycle, setSavingCycle] = React.useState(false);

  const [scheduleModalOpen, setScheduleModalOpen] = React.useState(false);
  const [scheduleForm, setScheduleForm] = React.useState({
    subjectId: "",
    examDate: "",
    startTime: "10:00",
    endTime: "13:00",
    roomId: "",
    invigilatorFacultyId: "",
    theoryMaxMarks: 80,
    theoryPassMarks: 40,
    internalMaxMarks: 20,
    internalPassMarks: 10,
    practicalMaxMarks: 0,
    practicalPassMarks: 0,
  });
  const [savingSchedule, setSavingSchedule] = React.useState(false);

  const [quickSubjectOpen, setQuickSubjectOpen] = React.useState(false);
  const [quickSubjectForm, setQuickSubjectForm] = React.useState({
    code: "",
    name: "",
    subjectType: "THEORY",
  });
  const [savingQuickSubject, setSavingQuickSubject] = React.useState(false);

  const [checkingElig, setCheckingElig] = React.useState(false);
  const [condoneTarget, setCondoneTarget] = React.useState<{ examId: string; card: AdmitCardRow } | null>(null);
  const [condoneReason, setCondoneReason] = React.useState("");
  const [savingCondone, setSavingCondone] = React.useState(false);

  // Marks entry state
  const [selectedScheduleId, setSelectedScheduleId] = React.useState("");
  const [marksRows, setMarksRows] = React.useState<MarkEntryRow[]>([]);
  const [activeScheduleMeta, setActiveScheduleMeta] = React.useState<ExamScheduleRow | null>(null);
  const [loadingMarks, setLoadingMarks] = React.useState(false);
  const [savingMarks, setSavingMarks] = React.useState(false);
  const [importingExcel, setImportingExcel] = React.useState(false);
  const importInputRef = React.useRef<HTMLInputElement>(null);

  const [publishing, setPublishing] = React.useState(false);
  const [unlockModalOpen, setUnlockModalOpen] = React.useState(false);
  const [unlockReason, setUnlockReason] = React.useState("");
  const [unlocking, setUnlocking] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<ExamCycleRow | null>(null);
  const [deletingCycle, setDeletingCycle] = React.useState(false);

  const [backlogData, setBacklogData] = React.useState<BacklogPayload | null>(null);
  const [loadingBacklogs, setLoadingBacklogs] = React.useState(false);

  const selectedExam = React.useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null,
    [exams, selectedExamId]
  );

  const loadMeta = React.useCallback(async (collegeId?: string) => {
    setLoadingMeta(true);
    try {
      const qs = collegeId ? `?collegeId=${encodeURIComponent(collegeId)}` : "";
      const res = await fetch(`/api/exams/meta${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to load exam metadata.");
        return;
      }
      setColleges(json.colleges || []);
      setSessions(json.sessions || []);
      setCourses(json.courses || []);
      setRooms(json.rooms || []);
      setFaculty(json.faculty || []);
      setSubjects(json.subjects || []);
      if (json.activeCollegeId && !collegeId) {
        setSelectedCollegeId(json.activeCollegeId);
      }
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  const loadExams = React.useCallback(async () => {
    setLoadingExams(true);
    try {
      const params = new URLSearchParams();
      if (selectedCollegeId) params.set("collegeId", selectedCollegeId);
      if (filterSessionId) params.set("sessionId", filterSessionId);
      if (filterCourseId) params.set("courseId", filterCourseId);
      const res = await fetch(`/api/exams?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to load exams.");
        return;
      }
      const list: ExamCycleRow[] = json.data || [];
      setExams(list);
      if (json.kpis) setKpis(json.kpis);
      setSelectedExamId((prev) => (prev && list.some((x) => x.id === prev) ? prev : list[0]?.id ?? ""));
    } finally {
      setLoadingExams(false);
    }
  }, [selectedCollegeId, filterSessionId, filterCourseId]);

  const loadBacklogs = React.useCallback(async () => {
    setLoadingBacklogs(true);
    try {
      const params = new URLSearchParams();
      if (selectedCollegeId) params.set("collegeId", selectedCollegeId);
      if (filterCourseId) params.set("courseId", filterCourseId);
      const res = await fetch(`/api/exams/backlogs?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setBacklogData(json);
    } finally {
      setLoadingBacklogs(false);
    }
  }, [selectedCollegeId, filterCourseId]);

  const loadMarksSheet = React.useCallback(async (examId: string, scheduleId: string) => {
    if (!examId || !scheduleId) {
      setMarksRows([]);
      setActiveScheduleMeta(null);
      return;
    }
    setLoadingMarks(true);
    try {
      const res = await fetch(`/api/exams/${examId}/marks?scheduleId=${encodeURIComponent(scheduleId)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not load student roster.");
        return;
      }
      setActiveScheduleMeta(json.schedule);
      setMarksRows(
        (json.rows || []).map((r: MarkEntryRow) => ({
          studentId: r.studentId,
          fullName: r.fullName,
          enrollmentNo: r.enrollmentNo,
          hallTicketNo: r.hallTicketNo,
          eligibilityStatus: r.eligibilityStatus,
          theoryMarks: r.theoryMarks,
          internalMarks: r.internalMarks,
          practicalMarks: r.practicalMarks,
          isAbsent: r.isAbsent,
          remarks: r.remarks || "",
        }))
      );
    } finally {
      setLoadingMarks(false);
    }
  }, []);

  React.useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  React.useEffect(() => {
    loadExams();
  }, [loadExams]);

  React.useEffect(() => {
    if (tab === "backlogs" && !isStudent) loadBacklogs();
  }, [tab, isStudent, loadBacklogs]);

  React.useEffect(() => {
    if (!selectedExam) {
      setSelectedScheduleId("");
      return;
    }
    const firstSch = selectedExam.schedules[0]?.id ?? "";
    setSelectedScheduleId((prev) =>
      prev && selectedExam.schedules.some((s) => s.id === prev) ? prev : firstSch
    );
  }, [selectedExam]);

  React.useEffect(() => {
    if (tab === "marks" && selectedExam && selectedScheduleId) {
      loadMarksSheet(selectedExam.id, selectedScheduleId);
    }
  }, [tab, selectedExam, selectedScheduleId, loadMarksSheet]);

  async function handleCollegeChange(nextId: string) {
    setSelectedCollegeId(nextId);
    setFilterCourseId("");
    await loadMeta(nextId);
  }

  function openCreateCycle(prefill?: Partial<typeof cycleForm>) {
    setEditingCycleId(null);
    const defaultSession = sessions.find((s) => s.isCurrent)?.id ?? sessions[0]?.id ?? "";
    const defaultCourse = prefill?.courseId || filterCourseId || courses[0]?.id || "";
    setCycleForm({
      collegeId: prefill?.collegeId || selectedCollegeId || colleges[0]?.id || "",
      courseId: defaultCourse,
      sessionId: prefill?.sessionId || filterSessionId || defaultSession,
      name: prefill?.name || "",
      examType: prefill?.examType || "INTERNAL_ASSESSMENT",
      academicYear: prefill?.academicYear || 1,
      startDate: prefill?.startDate || "",
      endDate: prefill?.endDate || "",
      minAttendanceTheoryPct: prefill?.minAttendanceTheoryPct ?? 75,
      minAttendancePracticalPct: prefill?.minAttendancePracticalPct ?? 80,
      requireFeeClearance: prefill?.requireFeeClearance ?? false,
    });
    setCycleModalOpen(true);
  }

  function openEditCycle(cycle: ExamCycleRow) {
    setEditingCycleId(cycle.id);
    setCycleForm({
      collegeId: cycle.collegeId,
      courseId: cycle.courseId,
      sessionId: cycle.sessionId,
      name: cycle.name,
      examType: cycle.examType,
      academicYear: cycle.academicYear,
      startDate: cycle.startDate ? cycle.startDate.slice(0, 10) : "",
      endDate: cycle.endDate ? cycle.endDate.slice(0, 10) : "",
      minAttendanceTheoryPct: Number(cycle.minAttendanceTheoryPct),
      minAttendancePracticalPct: Number(cycle.minAttendancePracticalPct),
      requireFeeClearance: cycle.requireFeeClearance,
    });
    setCycleModalOpen(true);
  }

  async function handleSaveCycle(e: React.FormEvent) {
    e.preventDefault();
    setSavingCycle(true);
    try {
      const url = editingCycleId ? `/api/exams/${editingCycleId}` : "/api/exams";
      const method = editingCycleId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cycleForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save exam cycle.");
        return;
      }
      toast.success(json.message || "Exam cycle saved!");
      setCycleModalOpen(false);
      await loadExams();
      if (json.data?.id) setSelectedExamId(json.data.id);
    } finally {
      setSavingCycle(false);
    }
  }

  async function handleDeleteCycle() {
    if (!deleteTarget) return;
    setDeletingCycle(true);
    try {
      const res = await fetch(`/api/exams/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to delete exam cycle.");
        return;
      }
      toast.success("Exam cycle deleted.");
      setDeleteTarget(null);
      await loadExams();
    } finally {
      setDeletingCycle(false);
    }
  }

  function openAddSchedule() {
    if (!selectedExam) return;
    const matched = subjects.filter(
      (s) => s.courseId === selectedExam.courseId && s.academicYear === selectedExam.academicYear
    );
    const pool = matched.length > 0 ? matched : subjects.filter((s) => s.courseId === selectedExam.courseId);
    setScheduleForm({
      subjectId: pool[0]?.id ?? "",
      examDate: selectedExam.startDate ? selectedExam.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
      startTime: "10:00",
      endTime: "13:00",
      roomId: rooms[0]?.id ?? "",
      invigilatorFacultyId: "",
      theoryMaxMarks: 80,
      theoryPassMarks: 40,
      internalMaxMarks: 20,
      internalPassMarks: 10,
      practicalMaxMarks: 0,
      practicalPassMarks: 0,
    });
    setScheduleModalOpen(true);
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExam) return;
    setSavingSchedule(true);
    try {
      const res = await fetch(`/api/exams/${selectedExam.id}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...scheduleForm,
          roomId: scheduleForm.roomId || null,
          invigilatorFacultyId: scheduleForm.invigilatorFacultyId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save schedule.");
        return;
      }
      toast.success(json.message || "Subject scheduled!");
      setScheduleModalOpen(false);
      await loadExams();
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleDeleteSchedule(scheduleId: string) {
    if (!selectedExam) return;
    const res = await fetch(`/api/exams/${selectedExam.id}/schedules/${scheduleId}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Failed to delete subject from Date Sheet.");
      return;
    }
    toast.success("Subject removed from Date Sheet.");
    await loadExams();
  }

  async function handleQuickAddSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExam) return;
    setSavingQuickSubject(true);
    try {
      const res = await fetch("/api/academics/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: selectedExam.collegeId,
          courseId: selectedExam.courseId,
          academicYear: selectedExam.academicYear,
          code: quickSubjectForm.code,
          name: quickSubjectForm.name,
          subjectType: quickSubjectForm.subjectType,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not add subject.");
        return;
      }
      toast.success("Subject added to Subjects Master!");
      setQuickSubjectOpen(false);
      setQuickSubjectForm({ code: "", name: "", subjectType: "THEORY" });
      await loadMeta(selectedExam.collegeId);
      if (json.data?.id) {
        setScheduleForm((prev) => ({ ...prev, subjectId: json.data.id }));
      }
    } finally {
      setSavingQuickSubject(false);
    }
  }

  async function handleCheckEligibility() {
    if (!selectedExam) return;
    setCheckingElig(true);
    try {
      const res = await fetch(`/api/exams/${selectedExam.id}/admit-cards`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Eligibility check failed.");
        return;
      }
      toast.success(json.message || "Eligibility checked & Hall Tickets generated!");
      await loadExams();
    } finally {
      setCheckingElig(false);
    }
  }

  async function handleSaveCondonation(e: React.FormEvent) {
    e.preventDefault();
    if (!condoneTarget) return;
    setSavingCondone(true);
    try {
      const res = await fetch(`/api/exams/${condoneTarget.examId}/condone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: condoneTarget.card.studentId, reason: condoneReason }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Condonation failed.");
        return;
      }
      toast.success(json.message || "Condonation granted!");
      setCondoneTarget(null);
      setCondoneReason("");
      await loadExams();
    } finally {
      setSavingCondone(false);
    }
  }

  async function handleSaveMarks() {
    if (!selectedExam || !selectedScheduleId || marksRows.length === 0) return;
    setSavingMarks(true);
    try {
      const res = await fetch(`/api/exams/${selectedExam.id}/marks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduleId: selectedScheduleId,
          entries: marksRows.map((r) => ({
            studentId: r.studentId,
            theoryMarks: r.isAbsent ? 0 : r.theoryMarks,
            internalMarks: r.isAbsent ? 0 : r.internalMarks,
            practicalMarks: r.isAbsent ? 0 : r.practicalMarks,
            isAbsent: r.isAbsent,
            remarks: r.remarks,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not save marks.");
        return;
      }
      toast.success(json.message || "Marks saved!");
      await loadExams();
      await loadMarksSheet(selectedExam.id, selectedScheduleId);
    } finally {
      setSavingMarks(false);
    }
  }

  async function handleImportExcel(file: File | undefined) {
    if (!file || !selectedExam || !selectedScheduleId) return;
    setImportingExcel(true);
    try {
      const fd = new FormData();
      fd.append("scheduleId", selectedScheduleId);
      fd.append("file", file);
      const res = await fetch(`/api/exams/${selectedExam.id}/marks/import`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Excel import failed.");
        return;
      }
      toast.success(json.message || "Marks imported!");
      if (Array.isArray(json.errors) && json.errors.length > 0) {
        toast.warning(`${json.errors.length} row(s) skipped: ${json.errors[0]}`);
      }
      await loadMarksSheet(selectedExam.id, selectedScheduleId);
      await loadExams();
    } finally {
      setImportingExcel(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  async function handlePublishResults() {
    if (!selectedExam) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/exams/${selectedExam.id}/publish`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not publish results.");
        return;
      }
      toast.success(json.message || "Results published & locked!");
      await loadExams();
      setTab("results");
    } finally {
      setPublishing(false);
    }
  }

  async function handleUnlockExam(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExam) return;
    setUnlocking(true);
    try {
      const res = await fetch(`/api/exams/${selectedExam.id}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: unlockReason }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Unlock failed.");
        return;
      }
      toast.success(json.message || "Exam unlocked!");
      setUnlockModalOpen(false);
      setUnlockReason("");
      await loadExams();
    } finally {
      setUnlocking(false);
    }
  }

  const courseYearsForForm = React.useMemo(() => {
    const c = courses.find((x) => x.id === cycleForm.courseId);
    return getCourseYears(c?.durationMonths);
  }, [courses, cycleForm.courseId]);

  const subjectsForScheduleModal = React.useMemo(() => {
    if (!selectedExam) return [];
    const exact = subjects.filter(
      (s) => s.courseId === selectedExam.courseId && s.academicYear === selectedExam.academicYear
    );
    return exact.length > 0 ? exact : subjects.filter((s) => s.courseId === selectedExam.courseId);
  }, [subjects, selectedExam]);

  // Student Self-Service View
  if (isStudent) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My Exams, Hall Tickets &amp; Results</h1>
            <p className="text-sm text-slate-600">Download your official published Hall Tickets and Statements of Marks.</p>
          </div>
          <Button variant="outline" size="sm" onClick={loadExams} disabled={loadingExams}>
            <RefreshCw className={cn("h-4 w-4", loadingExams && "animate-spin")} /> Refresh
          </Button>
        </div>

        {loadingExams ? (
          <Card className="p-10 text-center text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Loading your exams...
          </Card>
        ) : exams.length === 0 ? (
          <Card className="p-10 text-center text-sm text-slate-500">No published exam records yet.</Card>
        ) : (
          <div className="grid gap-4">
            {exams.map((ex) => {
              const myCard = ex.admitCards.find((a) => a.studentId === studentProfileId);
              const myRes = ex.results.find((r) => r.studentId === studentProfileId);
              return (
                <Card key={ex.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-bold text-slate-900">{ex.name}</p>
                      <p className="text-xs text-slate-600">
                        {ex.course.name} ({formatYearLabel(ex.academicYear)}) · {ex.session.label} · {EXAM_TYPE_LABELS[ex.examType] || ex.examType}
                      </p>
                    </div>
                    <Badge variant={myRes?.resultStatus === "PASS" ? "success" : "muted"}>
                      {myRes ? myRes.resultStatus.replace(/_/g, " ") : "Published"}
                    </Badge>
                  </div>
                  {myRes && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs">
                      <div><span className="text-slate-500 block">Marks</span><strong>{Number(myRes.totalMarks)} / {Number(myRes.maxTotal)}</strong></div>
                      <div><span className="text-slate-500 block">Percentage</span><strong>{Number(myRes.percentage).toFixed(2)}%</strong></div>
                      <div><span className="text-slate-500 block">Division</span><strong>{myRes.overallDivision || "—"}</strong></div>
                      <div><span className="text-slate-500 block">Rank / Backlogs</span><strong>{myRes.classRank ? `#${myRes.classRank}` : "—"} / {myRes.backlogCount}</strong></div>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <a href={`/api/pdf/exams?type=datesheet&examId=${ex.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                      <Download className="h-3.5 w-3.5" /> Date Sheet PDF
                    </a>
                    {myCard?.hallTicketNo && (
                      <a href={`/api/pdf/exams?type=hallticket&examId=${ex.id}&studentId=${myCard.studentId}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">
                        <Download className="h-3.5 w-3.5" /> Hall Ticket ({myCard.hallTicketNo})
                      </a>
                    )}
                    {myRes && (
                      <a href={`/api/pdf/exams?type=marksheet&examId=${ex.id}&studentId=${myRes.studentId}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                        <Award className="h-3.5 w-3.5" /> Download Marksheet PDF
                      </a>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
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
            <GraduationCap className="h-7 w-7 text-blue-900" /> Exams &amp; Results Command Center
          </h1>
          <p className="text-sm text-slate-600">
            Multi-college exam cycles, attendance-gated Hall Tickets, fast marks entry, QR Marksheets, TR &amp; backlog analytics.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => { loadExams(); if (tab === "backlogs") loadBacklogs(); }} disabled={loadingExams || loadingMeta}>
            <RefreshCw className={cn("h-4 w-4", (loadingExams || loadingMeta) && "animate-spin")} /> Refresh
          </Button>
          {canManage && (
            <Button size="sm" onClick={() => openCreateCycle()}>
              <Plus className="h-4 w-4" /> Create Exam Cycle
            </Button>
          )}
        </div>
      </div>

      {/* 5 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: "Active Exam Cycles", value: kpis.activeCycles, color: "text-blue-900", bg: "bg-blue-50", icon: CalendarDays },
          { label: "Hall Tickets Issued", value: kpis.hallTicketsIssued, color: "text-indigo-800", bg: "bg-indigo-50", icon: ClipboardCheck },
          { label: "Published Results", value: kpis.publishedResultsCount, color: "text-emerald-800", bg: "bg-emerald-50", icon: Award },
          { label: "Overall Pass %", value: `${kpis.overallPassPct}%`, color: "text-teal-800", bg: "bg-teal-50", icon: CheckCircle2 },
          { label: "Active Backlogs", value: kpis.activeBacklogs, color: "text-red-700", bg: "bg-red-50", icon: AlertTriangle },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} className="p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
                <p className={cn("text-2xl font-bold mt-1 tabular-nums", card.color)}>{card.value}</p>
              </div>
              <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", card.bg, card.color)}>
                <Icon className="h-5 w-5" />
              </div>
            </Card>
          );
        })}
      </div>

      {/* Filter Bar */}
      <Card className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <Label className="text-xs">College</Label>
          <Select value={selectedCollegeId} onChange={(e) => handleCollegeChange(e.target.value)} className="mt-1">
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
            ))}
          </Select>
        </div>
        <div>
          <Label className="text-xs">Academic Session</Label>
          <Select value={filterSessionId} onChange={(e) => setFilterSessionId(e.target.value)} className="mt-1">
            <option value="">All Sessions (Global + College)</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.label}{s.collegeId === null ? " (Global)" : ""}{s.isCurrent ? " • Current" : ""}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label className="text-xs">Course</Label>
          <Select value={filterCourseId} onChange={(e) => setFilterCourseId(e.target.value)} className="mt-1">
            <option value="">All Affiliated Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
            ))}
          </Select>
        </div>
        <div>
          <Label className="text-xs">Active Exam Cycle</Label>
          <Select value={selectedExam?.id ?? ""} onChange={(e) => setSelectedExamId(e.target.value)} className="mt-1">
            {exams.length === 0 ? (
              <option value="">No exams created yet</option>
            ) : (
              exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} — {ex.course.code} ({formatYearLabel(ex.academicYear)})
                </option>
              ))
            )}
          </Select>
        </div>
      </Card>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: "cycles", label: "1. Exam Cycles & Date Sheets", icon: CalendarDays },
            { id: "halltickets", label: "2. Eligibility & Hall Tickets", icon: ClipboardCheck },
            { id: "marks", label: "3. Fast Marks Entry & Import", icon: BookOpen },
            { id: "results", label: "4. Results, TR & Marksheets", icon: Award },
            { id: "backlogs", label: "5. Backlogs & Analytics", icon: BarChart3 },
          ] as Array<{ id: ExamTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                tab === t.id
                  ? "bg-blue-900 text-white shadow-sm"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Exam Cycles & Date Sheets */}
      {tab === "cycles" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-800">Exam Cycles ({exams.length})</h2>
            {loadingExams ? (
              <Card className="p-8 text-center text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin inline mr-1" /> Loading...</Card>
            ) : exams.length === 0 ? (
              <Card className="p-8 text-center text-xs text-slate-500 space-y-2">
                <p>No exam cycles found for the selected filters.</p>
                {canManage && <Button size="sm" onClick={() => openCreateCycle()}><Plus className="h-4 w-4" /> Create First Exam Cycle</Button>}
              </Card>
            ) : (
              exams.map((ex) => {
                const stMeta = EXAM_STATUS_META[ex.status] ?? EXAM_STATUS_META.DRAFT;
                const active = selectedExam?.id === ex.id;
                return (
                  <Card
                    key={ex.id}
                    onClick={() => setSelectedExamId(ex.id)}
                    className={cn(
                      "p-4 cursor-pointer transition-all space-y-2",
                      active ? "border-blue-600 ring-2 ring-blue-100 bg-blue-50/30" : "hover:border-slate-300"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 truncate">{ex.name}</p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {ex.course.name} ({formatYearLabel(ex.academicYear)}) · {ex.session.label}
                        </p>
                      </div>
                      <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold", stMeta.badgeClass)}>
                        {ex.isLocked ? "🔒 Locked" : stMeta.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      <span>{EXAM_TYPE_LABELS[ex.examType] || ex.examType} · {ex.schedules.length} Subject(s) · {ex.admitCards.length} HT</span>
                      {canManage && (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => openEditCycle(ex)} className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer" title="Edit">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {isSuperAdmin && (
                            <button type="button" onClick={() => setDeleteTarget(ex)} className="p-1 rounded hover:bg-red-100 text-red-600 cursor-pointer" title="Delete (Super Admin)">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>

          <div className="xl:col-span-7 space-y-3">
            {!selectedExam ? (
              <Card className="p-10 text-center text-sm text-slate-500">Select or create an exam cycle to manage its Date Sheet.</Card>
            ) : (
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{selectedExam.name} — Date Sheet</h2>
                    <p className="text-xs text-slate-600">
                      Eligibility Rule: Theory ≥ {Number(selectedExam.minAttendanceTheoryPct)}%, Practical ≥ {Number(selectedExam.minAttendancePracticalPct)}%
                      {selectedExam.requireFeeClearance ? " · Fee Clearance Required" : " · Fee Check Optional"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/pdf/exams?type=datesheet&examId=${selectedExam.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Date Sheet PDF
                    </a>
                    {canManage && (!selectedExam.isLocked || isSuperAdmin) && (
                      <Button size="sm" onClick={openAddSchedule}>
                        <Plus className="h-4 w-4" /> Add Subject
                      </Button>
                    )}
                  </div>
                </div>

                {selectedExam.schedules.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg">
                    No subjects scheduled yet. Click &ldquo;Add Subject&rdquo; to build the official Date Sheet.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Date &amp; Time</th>
                          <th className="px-3 py-2 font-semibold">Subject</th>
                          <th className="px-3 py-2 font-semibold">Hall / Invigilator</th>
                          <th className="px-3 py-2 font-semibold text-center">Th / Int / Pr (Max)</th>
                          <th className="px-3 py-2 font-semibold text-center">Marks</th>
                          {isSuperAdmin && <th className="px-3 py-2 font-semibold text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedExam.schedules.map((sch) => (
                          <tr key={sch.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 whitespace-nowrap">
                              <p className="font-semibold text-slate-900">{formatDate(sch.examDate)}</p>
                              <p className="text-[10px] text-slate-500">{sch.startTime}–{sch.endTime}</p>
                            </td>
                            <td className="px-3 py-2">
                              <p className="font-semibold text-blue-900">{sch.subject.code}</p>
                              <p className="text-slate-700">{sch.subject.name}</p>
                            </td>
                            <td className="px-3 py-2">
                              <p className="font-medium text-slate-800">{sch.room?.roomCode || sch.roomNo}</p>
                              <p className="text-[10px] text-slate-500">{sch.invigilatorFaculty?.fullName || "TBA"}</p>
                            </td>
                            <td className="px-3 py-2 text-center font-mono">
                              {Number(sch.theoryMaxMarks)} / {Number(sch.internalMaxMarks)} / {Number(sch.practicalMaxMarks)}
                              <span className="block text-[10px] text-slate-500">Min {Number(sch.passMarks)}/{Number(sch.maxMarks)}</span>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <Badge variant={sch._count.marks > 0 ? "success" : "muted"}>{sch._count.marks} saved</Badge>
                            </td>
                            {isSuperAdmin && (
                              <td className="px-3 py-2 text-right">
                                <button type="button" onClick={() => handleDeleteSchedule(sch.id)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Eligibility & Hall Tickets */}
      {tab === "halltickets" && (
        <Card className="p-5 space-y-4">
          {!selectedExam ? (
            <p className="py-10 text-center text-sm text-slate-500">Select an exam cycle above first.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Eligibility Check &amp; Hall Tickets — {selectedExam.name}</h2>
                  <p className="text-xs text-slate-600">
                    Automatically verifies live Attendance (Theory ≥ {Number(selectedExam.minAttendanceTheoryPct)}%, Practical ≥ {Number(selectedExam.minAttendancePracticalPct)}%)
                    {selectedExam.requireFeeClearance ? " + Fee Clearance" : ""} and issues sequential HT numbers.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canManage && (
                    <Button size="sm" onClick={handleCheckEligibility} disabled={checkingElig}>
                      {checkingElig ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
                      {checkingElig ? "Checking..." : "Check Eligibility & Generate Hall Tickets"}
                    </Button>
                  )}
                  {selectedExam.admitCards.some((c) => c.hallTicketNo) && (
                    <a
                      href={`/api/pdf/exams?type=halltickets-bulk&examId=${selectedExam.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Download All Hall Tickets (PDF)
                    </a>
                  )}
                </div>
              </div>

              {selectedExam.admitCards.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg">
                  Click <strong>&ldquo;Check Eligibility &amp; Generate Hall Tickets&rdquo;</strong> to scan enrolled students.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Student</th>
                        <th className="px-3 py-2 font-semibold">Hall Ticket / Seat</th>
                        <th className="px-3 py-2 font-semibold text-center">Theory %</th>
                        <th className="px-3 py-2 font-semibold text-center">Practical %</th>
                        <th className="px-3 py-2 font-semibold text-right">Fee Dues</th>
                        <th className="px-3 py-2 font-semibold text-center">Status</th>
                        <th className="px-3 py-2 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedExam.admitCards.map((c) => {
                        const meta = ELIGIBILITY_META[c.eligibilityStatus] ?? ELIGIBILITY_META.ELIGIBLE;
                        const canPrint =
                          (c.eligibilityStatus === "ELIGIBLE" || c.eligibilityStatus === "CONDONED_BY_SUPER_ADMIN") &&
                          Boolean(c.hallTicketNo);
                        return (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2">
                              <p className="font-semibold text-slate-900">{c.student.fullName}</p>
                              <p className="font-mono text-[10px] text-slate-500">{c.student.enrollmentNo}</p>
                            </td>
                            <td className="px-3 py-2 font-mono">
                              <p className="font-bold text-blue-900">{c.hallTicketNo || "—"}</p>
                              <p className="text-[10px] text-slate-500">{c.seatNo}</p>
                            </td>
                            <td className="px-3 py-2 text-center font-semibold">
                              {c.theoryAttendancePct !== null ? `${Number(c.theoryAttendancePct).toFixed(1)}%` : "—"}
                            </td>
                            <td className="px-3 py-2 text-center font-semibold">
                              {c.practicalAttendancePct !== null ? `${Number(c.practicalAttendancePct).toFixed(1)}%` : "—"}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {Number(c.feePendingAmount) > 0 ? (
                                <span className="font-semibold text-amber-700">{formatINR(c.feePendingAmount)}</span>
                              ) : (
                                <span className="text-emerald-700 font-semibold">Clear</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", meta.badgeClass)}>
                                {meta.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                              {canPrint && (
                                <a
                                  href={`/api/pdf/exams?type=hallticket&examId=${selectedExam.id}&studentId=${c.studentId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
                                >
                                  <Download className="h-3 w-3" /> PDF
                                </a>
                              )}
                              {isSuperAdmin && !canPrint && (
                                <button
                                  type="button"
                                  onClick={() => { setCondoneTarget({ examId: selectedExam.id, card: c }); setCondoneReason(""); }}
                                  className="inline-flex items-center gap-1 rounded bg-purple-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-purple-800 cursor-pointer"
                                >
                                  <ShieldAlert className="h-3 w-3" /> Grant Condonation
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* TAB 3: Fast Marks Entry & Excel Import */}
      {tab === "marks" && (
        <Card className="p-5 space-y-4">
          {!selectedExam ? (
            <p className="py-10 text-center text-sm text-slate-500">Select an exam cycle above first.</p>
          ) : selectedExam.schedules.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Add at least one subject in Tab 1 (Date Sheet) before entering marks.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="w-full sm:w-80">
                  <Label className="text-xs">Subject Schedule</Label>
                  <Select value={selectedScheduleId} onChange={(e) => setSelectedScheduleId(e.target.value)} className="mt-1">
                    {selectedExam.schedules.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subject.code} — {s.subject.name} (Max {Number(s.maxMarks)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/api/exports/exams?type=template&examId=${selectedExam.id}&scheduleId=${selectedScheduleId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" /> Template (.xlsx)
                  </a>
                  {canEnterMarks && (!selectedExam.isLocked || isSuperAdmin) && (
                    <>
                      <input ref={importInputRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => handleImportExcel(e.target.files?.[0])} />
                      <Button variant="outline" size="sm" disabled={importingExcel} onClick={() => importInputRef.current?.click()}>
                        <Upload className="h-3.5 w-3.5" /> {importingExcel ? "Importing..." : "Bulk Import .xlsx"}
                      </Button>
                      <Button size="sm" onClick={handleSaveMarks} disabled={savingMarks || marksRows.length === 0}>
                        <Save className="h-3.5 w-3.5" /> {savingMarks ? "Saving..." : "Save Marks"}
                      </Button>
                    </>
                  )}
                  {isSuperAdmin && canPublish && !selectedExam.isLocked && (
                    <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800 text-white" onClick={handlePublishResults} disabled={publishing}>
                      <Lock className="h-3.5 w-3.5" /> {publishing ? "Publishing..." : "Compile & Publish"}
                    </Button>
                  )}
                  {isSuperAdmin && selectedExam.isLocked && (
                    <Button size="sm" variant="outline" className="border-amber-400 text-amber-800 hover:bg-amber-50" onClick={() => setUnlockModalOpen(true)}>
                      <Unlock className="h-3.5 w-3.5" /> Unlock Marks
                    </Button>
                  )}
                </div>
              </div>

              {selectedExam.isLocked && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-900">
                  🔒 This exam&rsquo;s results are published and <strong>locked</strong>. {isSuperAdmin ? "As Super Admin, you may unlock to edit and re-publish." : "Contact Super Admin if corrections are needed."}
                </div>
              )}

              {loadingMarks ? (
                <div className="py-10 text-center text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin inline mr-1" /> Loading student roster...</div>
              ) : marksRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">No active students enrolled in this College, Course, Session &amp; Year.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Student</th>
                        <th className="px-2 py-2 font-semibold text-center">AB?</th>
                        {Number(activeScheduleMeta?.theoryMaxMarks ?? 0) > 0 && (
                          <th className="px-2 py-2 font-semibold text-center">Theory (/{Number(activeScheduleMeta?.theoryMaxMarks)})</th>
                        )}
                        {Number(activeScheduleMeta?.internalMaxMarks ?? 0) > 0 && (
                          <th className="px-2 py-2 font-semibold text-center">Internal (/{Number(activeScheduleMeta?.internalMaxMarks)})</th>
                        )}
                        {Number(activeScheduleMeta?.practicalMaxMarks ?? 0) > 0 && (
                          <th className="px-2 py-2 font-semibold text-center">Practical (/{Number(activeScheduleMeta?.practicalMaxMarks)})</th>
                        )}
                        <th className="px-3 py-2 font-semibold text-center">Live Total</th>
                        <th className="px-3 py-2 font-semibold text-center">Grade</th>
                        <th className="px-3 py-2 font-semibold text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {marksRows.map((row, idx) => {
                        const thMax = Number(activeScheduleMeta?.theoryMaxMarks ?? 0);
                        const thPass = Number(activeScheduleMeta?.theoryPassMarks ?? 0);
                        const intMax = Number(activeScheduleMeta?.internalMaxMarks ?? 0);
                        const intPass = Number(activeScheduleMeta?.internalPassMarks ?? 0);
                        const prMax = Number(activeScheduleMeta?.practicalMaxMarks ?? 0);
                        const prPass = Number(activeScheduleMeta?.practicalPassMarks ?? 0);
                        const calc = computeSubjectMarkOutcome({
                          theoryMarks: row.theoryMarks,
                          internalMarks: row.internalMarks,
                          practicalMarks: row.practicalMarks,
                          theoryMax: thMax,
                          theoryPass: thPass,
                          internalMax: intMax,
                          internalPass: intPass,
                          practicalMax: prMax,
                          practicalPass: prPass,
                          isAbsent: row.isAbsent,
                        });
                        const disabled = !canEnterMarks || (selectedExam.isLocked && !isSuperAdmin);
                        return (
                          <tr key={row.studentId} className="hover:bg-slate-50/60">
                            <td className="px-3 py-2">
                              <p className="font-semibold text-slate-900">{row.fullName}</p>
                              <p className="font-mono text-[10px] text-slate-500">{row.enrollmentNo}{row.hallTicketNo ? ` · ${row.hallTicketNo}` : ""}</p>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                disabled={disabled}
                                checked={row.isAbsent}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setMarksRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, isAbsent: checked } : r))
                                  );
                                }}
                                className="h-4 w-4 rounded border-slate-300"
                              />
                            </td>
                            {thMax > 0 && (
                              <td className="px-2 py-2 text-center">
                                <Input
                                  type="number"
                                  min={0}
                                  max={thMax}
                                  step="0.5"
                                  disabled={disabled || row.isAbsent}
                                  value={row.isAbsent ? "" : (row.theoryMarks ?? "")}
                                  onChange={(e) => {
                                    const val = e.target.value === "" ? null : Number(e.target.value);
                                    setMarksRows((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, theoryMarks: val } : r))
                                    );
                                  }}
                                  className="h-8 w-20 mx-auto text-center"
                                />
                              </td>
                            )}
                            {intMax > 0 && (
                              <td className="px-2 py-2 text-center">
                                <Input
                                  type="number"
                                  min={0}
                                  max={intMax}
                                  step="0.5"
                                  disabled={disabled || row.isAbsent}
                                  value={row.isAbsent ? "" : (row.internalMarks ?? "")}
                                  onChange={(e) => {
                                    const val = e.target.value === "" ? null : Number(e.target.value);
                                    setMarksRows((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, internalMarks: val } : r))
                                    );
                                  }}
                                  className="h-8 w-20 mx-auto text-center"
                                />
                              </td>
                            )}
                            {prMax > 0 && (
                              <td className="px-2 py-2 text-center">
                                <Input
                                  type="number"
                                  min={0}
                                  max={prMax}
                                  step="0.5"
                                  disabled={disabled || row.isAbsent}
                                  value={row.isAbsent ? "" : (row.practicalMarks ?? "")}
                                  onChange={(e) => {
                                    const val = e.target.value === "" ? null : Number(e.target.value);
                                    setMarksRows((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, practicalMarks: val } : r))
                                    );
                                  }}
                                  className="h-8 w-20 mx-auto text-center"
                                />
                              </td>
                            )}
                            <td className="px-3 py-2 text-center font-bold tabular-nums">
                              {calc.totalObtained} / {calc.totalMax} ({calc.percentage.toFixed(1)}%)
                            </td>
                            <td className="px-3 py-2 text-center font-bold text-blue-900">{calc.grade}</td>
                            <td className="px-3 py-2 text-center">
                              <Badge variant={calc.resultStatus === "PASS" ? "success" : "danger"}>
                                {calc.resultStatus}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* TAB 4: Results, TR & Marksheets */}
      {tab === "results" && (
        <Card className="p-5 space-y-4">
          {!selectedExam ? (
            <p className="py-10 text-center text-sm text-slate-500">Select an exam cycle above first.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Published Results &amp; Tabulation Register — {selectedExam.name}</h2>
                  <p className="text-xs text-slate-600">{selectedExam.results.length} student result(s) compiled.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedExam.results.length > 0 && (
                    <>
                      <a href={`/api/pdf/exams?type=marksheets-bulk&examId=${selectedExam.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">
                        <Download className="h-3.5 w-3.5" /> Bulk Marksheets PDF
                      </a>
                      <a href={`/api/pdf/exams?type=tr&examId=${selectedExam.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                        <Download className="h-3.5 w-3.5" /> TR PDF (Landscape)
                      </a>
                      <a href={`/api/exports/exams?type=tr&examId=${selectedExam.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                        <FileSpreadsheet className="h-3.5 w-3.5" /> TR Excel (.xlsx)
                      </a>
                    </>
                  )}
                  <Link href="/students/promote" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                    Proceed to Student Promotion <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {selectedExam.results.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg">
                  Results are not published yet. Enter marks in Tab 3 and click <strong>Compile &amp; Publish</strong>.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-semibold text-center">Rank</th>
                        <th className="px-3 py-2 font-semibold">Student</th>
                        <th className="px-3 py-2 font-semibold text-center">Marks</th>
                        <th className="px-3 py-2 font-semibold text-center">%</th>
                        <th className="px-3 py-2 font-semibold text-center">Grade &amp; Division</th>
                        <th className="px-3 py-2 font-semibold text-center">Backlogs</th>
                        <th className="px-3 py-2 font-semibold text-center">Status</th>
                        <th className="px-3 py-2 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedExam.results.map((r) => {
                        const msg = buildResultWhatsAppText({
                          collegeName: selectedExam.college.name,
                          examName: selectedExam.name,
                          studentName: r.student.fullName,
                          enrollmentNo: r.student.enrollmentNo,
                          obtained: Number(r.totalMarks),
                          maxTotal: Number(r.maxTotal),
                          percentage: Number(r.percentage),
                          division: r.overallDivision || "—",
                          resultStatus: r.resultStatus,
                          backlogCount: r.backlogCount,
                        });
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 text-center font-bold text-indigo-800">{r.classRank ? `#${r.classRank}` : "—"}</td>
                            <td className="px-3 py-2">
                              <p className="font-semibold text-slate-900">{r.student.fullName}</p>
                              <p className="font-mono text-[10px] text-slate-500">{r.student.enrollmentNo}</p>
                            </td>
                            <td className="px-3 py-2 text-center font-bold tabular-nums">{Number(r.totalMarks)} / {Number(r.maxTotal)}</td>
                            <td className="px-3 py-2 text-center font-bold">{Number(r.percentage).toFixed(2)}%</td>
                            <td className="px-3 py-2 text-center">{r.overallGrade} · {r.overallDivision || "—"}</td>
                            <td className="px-3 py-2 text-center">
                              {r.backlogCount > 0 ? <Badge variant="danger">{r.backlogCount}</Badge> : <span className="text-emerald-700 font-semibold">0</span>}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <Badge variant={r.backlogCount === 0 && r.resultStatus === "PASS" ? "success" : r.overallDivision === "Pass w/ Backlogs" ? "warning" : "danger"}>
                                {r.backlogCount > 0 && r.overallDivision === "Pass w/ Backlogs"
                                  ? "PASS W/ BACKLOGS"
                                  : r.resultStatus.replace(/_/g, " ")}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                              <a
                                href={`/api/pdf/exams?type=marksheet&examId=${selectedExam.id}&studentId=${r.studentId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
                              >
                                <Download className="h-3 w-3" /> Marksheet
                              </a>
                              <a
                                href={waLink(r.student.phone, msg)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3 w-3" /> WhatsApp
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* TAB 5: Backlogs & Analytics */}
      {tab === "backlogs" && (
        <div className="space-y-4">
          {loadingBacklogs || !backlogData ? (
            <Card className="p-10 text-center text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin inline mr-1" /> Loading analytics...</Card>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Card className="p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-amber-500" /> Top 5 Toppers</h3>
                  {backlogData.toppers.length === 0 ? (
                    <p className="text-xs text-slate-500">No published toppers yet.</p>
                  ) : (
                    backlogData.toppers.map((t, idx) => (
                      <div key={t.id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">#{idx + 1} {t.student.fullName}</p>
                          <p className="text-[10px] text-slate-500 truncate">{t.exam.course.name} · {formatYearLabel(t.exam.academicYear)}</p>
                        </div>
                        <span className="font-bold text-emerald-700 tabular-nums">{Number(t.percentage).toFixed(2)}%</span>
                      </div>
                    ))
                  )}
                </Card>

                <Card className="p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-slate-900">Division Distribution</h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {Object.entries(backlogData.divisionCounts).map(([label, count]) => (
                      <div key={label} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between">
                        <span className="text-slate-600">{label}</span>
                        <strong className="text-slate-900">{count}</strong>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-slate-900">Subject-wise Pass Rate</h3>
                  {backlogData.subjectPassRates.length === 0 ? (
                    <p className="text-xs text-slate-500">Enter marks to see subject performance.</p>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {backlogData.subjectPassRates.map((sp) => (
                        <div key={sp.code} className="text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="font-semibold text-slate-800 truncate">{sp.code} — {sp.name}</span>
                            <span className="font-bold tabular-nums">{sp.passPct}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={cn("h-full rounded-full", sp.passPct >= 75 ? "bg-emerald-600" : sp.passPct >= 50 ? "bg-amber-500" : "bg-red-600")}
                              style={{ width: `${Math.min(100, sp.passPct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <Card className="p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Pending Backlogs ({backlogData.backlogs.length} student record(s))</h3>
                {backlogData.backlogs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-emerald-700 font-semibold">🎉 Zero active backlogs across published exams!</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Student</th>
                          <th className="px-3 py-2 font-semibold">Exam &amp; Course</th>
                          <th className="px-3 py-2 font-semibold">Failed / Absent Subjects</th>
                          <th className="px-3 py-2 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {backlogData.backlogs.map((b) => {
                          const list = Array.isArray(b.backlogSubjectsJson) ? b.backlogSubjectsJson : [];
                          return (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2">
                                <p className="font-semibold text-slate-900">{b.student.fullName}</p>
                                <p className="font-mono text-[10px] text-slate-500">{b.student.enrollmentNo}</p>
                              </td>
                              <td className="px-3 py-2">
                                <p className="font-semibold text-slate-800">{b.exam.name}</p>
                                <p className="text-[10px] text-slate-500">{b.exam.course.name} · {formatYearLabel(b.exam.academicYear)}</p>
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap gap-1">
                                  {list.map((sub, i) => (
                                    <Badge key={i} variant="danger">{sub.code} ({sub.status})</Badge>
                                  ))}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {canManage && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setTab("cycles");
                                      openCreateCycle({
                                        collegeId: b.exam.collegeId,
                                        courseId: b.exam.courseId,
                                        sessionId: b.exam.sessionId,
                                        academicYear: b.exam.academicYear,
                                        examType: "SUPPLEMENTARY",
                                        name: `Supplementary — ${b.exam.name}`,
                                      });
                                    }}
                                  >
                                    <Plus className="h-3.5 w-3.5" /> Create Supplementary Exam
                                  </Button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {/* Modal: Create / Edit Exam Cycle */}
      <Modal
        open={cycleModalOpen}
        onClose={() => setCycleModalOpen(false)}
        title={editingCycleId ? "Edit Exam Cycle" : "Create New Exam Cycle"}
        description="Configure exam eligibility rules (Theory/Practical attendance % and optional fee clearance)."
        size="lg"
      >
        <form onSubmit={handleSaveCycle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Label>Exam Name *</Label>
              <Input
                required
                placeholder="e.g., 1st Internal Assessment — Dec 2026"
                value={cycleForm.name}
                onChange={(e) => setCycleForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Exam Type *</Label>
              <Select value={cycleForm.examType} onChange={(e) => setCycleForm((f) => ({ ...f, examType: e.target.value }))} className="mt-1">
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>{EXAM_TYPE_LABELS[t]}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Academic Session *</Label>
              <Select required value={cycleForm.sessionId} onChange={(e) => setCycleForm((f) => ({ ...f, sessionId: e.target.value }))} className="mt-1">
                <option value="">Select session...</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}{s.collegeId === null ? " (Global)" : ""}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Course *</Label>
              <Select required value={cycleForm.courseId} onChange={(e) => setCycleForm((f) => ({ ...f, courseId: e.target.value }))} className="mt-1" disabled={Boolean(editingCycleId)}>
                <option value="">Select course...</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Academic Year *</Label>
              <Select value={cycleForm.academicYear} onChange={(e) => setCycleForm((f) => ({ ...f, academicYear: Number(e.target.value) }))} className="mt-1">
                {courseYearsForForm.map((y) => (
                  <option key={y} value={y}>{formatYearLabel(y)}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Start Date</Label>
              <Input type="date" value={cycleForm.startDate} onChange={(e) => setCycleForm((f) => ({ ...f, startDate: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>End Date</Label>
              <Input type="date" value={cycleForm.endDate} onChange={(e) => setCycleForm((f) => ({ ...f, endDate: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Min Theory Attendance %</Label>
              <Input type="number" min={0} max={100} value={cycleForm.minAttendanceTheoryPct} onChange={(e) => setCycleForm((f) => ({ ...f, minAttendanceTheoryPct: Number(e.target.value) }))} className="mt-1" />
            </div>
            <div>
              <Label>Min Practical Attendance %</Label>
              <Input type="number" min={0} max={100} value={cycleForm.minAttendancePracticalPct} onChange={(e) => setCycleForm((f) => ({ ...f, minAttendancePracticalPct: Number(e.target.value) }))} className="mt-1" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={cycleForm.requireFeeClearance}
              onChange={(e) => setCycleForm((f) => ({ ...f, requireFeeClearance: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300"
            />
            Require full fee clearance before Hall Ticket is issued (hold students with pending dues)
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setCycleModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingCycle}>{savingCycle ? "Saving..." : editingCycleId ? "Update Cycle" : "Create Exam Cycle"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Subject to Date Sheet */}
      <Modal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Schedule Subject on Date Sheet"
        description={selectedExam ? `${selectedExam.name} — ${selectedExam.course.name} (${formatYearLabel(selectedExam.academicYear)})` : ""}
        size="lg"
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label>Subject *</Label>
              <Select required value={scheduleForm.subjectId} onChange={(e) => setScheduleForm((f) => ({ ...f, subjectId: e.target.value }))} className="mt-1">
                <option value="">Select subject...</option>
                {subjectsForScheduleModal.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name} ({s.subjectType})</option>
                ))}
              </Select>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setQuickSubjectOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Quick Add Subject
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Exam Date *</Label>
              <Input type="date" required value={scheduleForm.examDate} onChange={(e) => setScheduleForm((f) => ({ ...f, examDate: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Start Time *</Label>
              <Input type="time" required value={scheduleForm.startTime} onChange={(e) => setScheduleForm((f) => ({ ...f, startTime: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>End Time *</Label>
              <Input type="time" required value={scheduleForm.endTime} onChange={(e) => setScheduleForm((f) => ({ ...f, endTime: e.target.value }))} className="mt-1" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Exam Hall / Room</Label>
              <Select value={scheduleForm.roomId} onChange={(e) => setScheduleForm((f) => ({ ...f, roomId: e.target.value }))} className="mt-1">
                <option value="">Default (HALL-1)</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.roomCode} — {r.roomName} ({r.capacity} seats)</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Invigilator (Faculty)</Label>
              <Select value={scheduleForm.invigilatorFacultyId} onChange={(e) => setScheduleForm((f) => ({ ...f, invigilatorFacultyId: e.target.value }))} className="mt-1">
                <option value="">TBA / Assign Later</option>
                {faculty.map((f) => (
                  <option key={f.id} value={f.id}>{f.fullName} ({f.designation})</option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div><Label className="text-[11px]">Theory Max</Label><Input type="number" min={0} value={scheduleForm.theoryMaxMarks} onChange={(e) => setScheduleForm((f) => ({ ...f, theoryMaxMarks: Number(e.target.value) }))} className="mt-1 h-8" /></div>
            <div><Label className="text-[11px]">Internal Max</Label><Input type="number" min={0} value={scheduleForm.internalMaxMarks} onChange={(e) => setScheduleForm((f) => ({ ...f, internalMaxMarks: Number(e.target.value) }))} className="mt-1 h-8" /></div>
            <div><Label className="text-[11px]">Practical Max</Label><Input type="number" min={0} value={scheduleForm.practicalMaxMarks} onChange={(e) => setScheduleForm((f) => ({ ...f, practicalMaxMarks: Number(e.target.value) }))} className="mt-1 h-8" /></div>
            <div><Label className="text-[11px]">Theory Pass</Label><Input type="number" min={0} value={scheduleForm.theoryPassMarks} onChange={(e) => setScheduleForm((f) => ({ ...f, theoryPassMarks: Number(e.target.value) }))} className="mt-1 h-8" /></div>
            <div><Label className="text-[11px]">Internal Pass</Label><Input type="number" min={0} value={scheduleForm.internalPassMarks} onChange={(e) => setScheduleForm((f) => ({ ...f, internalPassMarks: Number(e.target.value) }))} className="mt-1 h-8" /></div>
            <div><Label className="text-[11px]">Practical Pass</Label><Input type="number" min={0} value={scheduleForm.practicalPassMarks} onChange={(e) => setScheduleForm((f) => ({ ...f, practicalPassMarks: Number(e.target.value) }))} className="mt-1 h-8" /></div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setScheduleModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingSchedule}>{savingSchedule ? "Saving..." : "Save to Date Sheet"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Quick Add Subject */}
      <Modal open={quickSubjectOpen} onClose={() => setQuickSubjectOpen(false)} title="Quick Add Subject" size="md">
        <form onSubmit={handleQuickAddSubject} className="space-y-3">
          <div><Label>Subject Code *</Label><Input required placeholder="e.g., ANAT-101" value={quickSubjectForm.code} onChange={(e) => setQuickSubjectForm((f) => ({ ...f, code: e.target.value }))} className="mt-1" /></div>
          <div><Label>Subject Name *</Label><Input required placeholder="e.g., Anatomy & Physiology" value={quickSubjectForm.name} onChange={(e) => setQuickSubjectForm((f) => ({ ...f, name: e.target.value }))} className="mt-1" /></div>
          <div>
            <Label>Subject Type</Label>
            <Select value={quickSubjectForm.subjectType} onChange={(e) => setQuickSubjectForm((f) => ({ ...f, subjectType: e.target.value }))} className="mt-1">
              <option value="THEORY">Theory</option>
              <option value="PRACTICAL">Practical</option>
              <option value="CLINICAL">Clinical</option>
              <option value="BOTH">Theory + Practical</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setQuickSubjectOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingQuickSubject}>{savingQuickSubject ? "Adding..." : "Add Subject"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Super Admin Condonation */}
      <Modal
        open={Boolean(condoneTarget)}
        onClose={() => setCondoneTarget(null)}
        title="Grant Eligibility Condonation (Super Admin)"
        description={condoneTarget ? `${condoneTarget.card.student.fullName} (${condoneTarget.card.student.enrollmentNo})` : ""}
        size="md"
      >
        <form onSubmit={handleSaveCondonation} className="space-y-3">
          <p className="text-xs text-slate-600">
            This overrides Attendance Shortage / Fee Hold, issues a valid Hall Ticket, and logs an immutable Audit entry.
          </p>
          <div>
            <Label>Condonation Reason *</Label>
            <Input required minLength={5} placeholder="e.g., Medical certificate verified by Principal" value={condoneReason} onChange={(e) => setCondoneReason(e.target.value)} className="mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCondoneTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={savingCondone} className="bg-purple-700 hover:bg-purple-800 text-white">
              {savingCondone ? "Approving..." : "Approve & Issue Hall Ticket"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Unlock Published Marks */}
      <Modal open={unlockModalOpen} onClose={() => setUnlockModalOpen(false)} title="Unlock Published Marks (Super Admin)" size="md">
        <form onSubmit={handleUnlockExam} className="space-y-3">
          <p className="text-xs text-slate-600">Provide a mandatory reason to unlock marks for correction. You must re-publish once finished.</p>
          <div>
            <Label>Unlock Reason *</Label>
            <Input required minLength={5} placeholder="e.g., Recounting correction approved" value={unlockReason} onChange={(e) => setUnlockReason(e.target.value)} className="mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setUnlockModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={unlocking} className="bg-amber-600 hover:bg-amber-700 text-white">
              {unlocking ? "Unlocking..." : "Unlock Now"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Exam Cycle */}
      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Exam Cycle?" size="md">
        <div className="space-y-3 text-xs">
          <p className="text-slate-600">
            Permanently delete <strong>{deleteTarget?.name}</strong> along with all its schedules, hall tickets, marks, and published results?
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeleteCycle} disabled={deletingCycle}>
              {deletingCycle ? "Deleting..." : "Delete Permanently"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
