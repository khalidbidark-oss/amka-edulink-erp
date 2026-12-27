export const DAY_OPTIONS = [
  { value: 1, short: "Mon", label: "Monday" },
  { value: 2, short: "Tue", label: "Tuesday" },
  { value: 3, short: "Wed", label: "Wednesday" },
  { value: 4, short: "Thu", label: "Thursday" },
  { value: 5, short: "Fri", label: "Friday" },
  { value: 6, short: "Sat", label: "Saturday" },
] as const;

export const DAY_LABEL_MAP: Record<number, string> = Object.fromEntries(
  DAY_OPTIONS.map((d) => [d.value, d.label])
);

export const CLASS_TYPE_META: Record<
  string,
  { label: string; short: string; cardClass: string; badgeClass: string; pdfBg: string; pdfText: string; pdfBorder: string }
> = {
  THEORY: {
    label: "Theory Lecture",
    short: "Theory",
    cardClass: "border-blue-200 bg-blue-50/90 text-blue-950 hover:border-blue-400",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
    pdfBg: "#eff6ff",
    pdfText: "#1e3a8a",
    pdfBorder: "#93c5fd",
  },
  PRACTICAL_LAB: {
    label: "Practical / Lab",
    short: "Lab",
    cardClass: "border-purple-200 bg-purple-50/90 text-purple-950 hover:border-purple-400",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
    pdfBg: "#faf5ff",
    pdfText: "#581c87",
    pdfBorder: "#d8b4fe",
  },
  CLINICAL_POSTING: {
    label: "Clinical Posting",
    short: "Clinical",
    cardClass: "border-teal-200 bg-teal-50/90 text-teal-950 hover:border-teal-400",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
    pdfBg: "#f0fdfa",
    pdfText: "#134e4a",
    pdfBorder: "#5eead4",
  },
  TUTORIAL_SEMINAR: {
    label: "Tutorial / Seminar",
    short: "Tutorial",
    cardClass: "border-amber-200 bg-amber-50/90 text-amber-950 hover:border-amber-400",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    pdfBg: "#fffbeb",
    pdfText: "#78350f",
    pdfBorder: "#fcd34d",
  },
  LIBRARY_SELF_STUDY: {
    label: "Library / Self Study",
    short: "Library",
    cardClass: "border-slate-200 bg-slate-100/90 text-slate-900 hover:border-slate-400",
    badgeClass: "bg-slate-200 text-slate-700 border-slate-300",
    pdfBg: "#f8fafc",
    pdfText: "#334155",
    pdfBorder: "#cbd5e1",
  },
};

export const ROOM_TYPE_LABELS: Record<string, string> = {
  CLASSROOM: "Classroom / Lecture Hall",
  LAB: "Practical Laboratory",
  SEMINAR_HALL: "Seminar Hall",
  CLINICAL_WARD: "Clinical Ward / Hospital",
  LIBRARY: "Library / Reading Room",
};

export const SUBJECT_TYPE_LABELS: Record<string, string> = {
  THEORY: "Theory",
  PRACTICAL: "Practical / Lab",
  CLINICAL: "Clinical",
  BOTH: "Theory + Practical",
};

export const DEFAULT_PERIOD_TEMPLATE = [
  { slotOrder: 1, label: "Period 1", startTime: "09:00", endTime: "10:00", isBreak: false },
  { slotOrder: 2, label: "Period 2", startTime: "10:00", endTime: "11:00", isBreak: false },
  { slotOrder: 3, label: "Tea Break", startTime: "11:00", endTime: "11:15", isBreak: true },
  { slotOrder: 4, label: "Period 3", startTime: "11:15", endTime: "12:15", isBreak: false },
  { slotOrder: 5, label: "Period 4", startTime: "12:15", endTime: "13:15", isBreak: false },
  { slotOrder: 6, label: "Lunch Break", startTime: "13:15", endTime: "14:00", isBreak: true },
  { slotOrder: 7, label: "Period 5", startTime: "14:00", endTime: "15:00", isBreak: false },
  { slotOrder: 8, label: "Period 6", startTime: "15:00", endTime: "16:30", isBreak: false },
];

export function formatYearLabel(year: number): string {
  if (year === 1) return "1st Year";
  if (year === 2) return "2nd Year";
  if (year === 3) return "3rd Year";
  return `${year}th Year`;
}

export function getCourseYears(durationMonths?: number | null): number[] {
  const m = Number(durationMonths ?? 48);
  const yrs = Math.max(1, Math.min(5, Math.ceil(m / 12)));
  return Array.from({ length: yrs }, (_, i) => i + 1);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function slotDurationHours(startTime: string, endTime: string): number {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime);
  if (diff <= 0) return 0;
  return Math.round((diff / 60) * 100) / 100;
}

export interface ClashCandidate {
  excludeSlotId?: string | null;
  collegeId: string;
  courseId: string;
  academicSessionId?: string | null;
  academicYear: number;
  batchSection: string;
  teacherId?: string | null;
  roomId?: string | null;
  roomType?: string | null;
  roomNo: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface ExistingSlotConflictRow {
  id: string;
  collegeId: string;
  courseId: string;
  courseName: string;
  courseCode: string;
  academicSessionId: string | null;
  academicYear: number;
  batchSection: string;
  teacherId: string | null;
  teacherName: string | null;
  roomId: string | null;
  roomType: string | null;
  roomNo: string;
  subjectName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  status: string;
}

/**
 * 3-Way Clash Detection (Teacher across ALL colleges/courses, Room/Lab except shared CLINICAL_WARD, Class/Batch allowing parallel Batch A & Batch B).
 */
export function detectThreeWayTimetableClash(
  candidate: ClashCandidate,
  existingSlots: ExistingSlotConflictRow[]
): { kind: "TEACHER" | "ROOM" | "BATCH" | "TIME"; message: string } | null {
  const cStart = timeToMinutes(candidate.startTime);
  const cEnd = timeToMinutes(candidate.endTime);
  if (cEnd <= cStart) {
    return { kind: "TIME", message: "End time must be after start time." };
  }

  const candBatch = (candidate.batchSection || "ALL").toUpperCase();

  for (const s of existingSlots) {
    if (s.status === "CANCELLED") continue;
    if (candidate.excludeSlotId && s.id === candidate.excludeSlotId) continue;
    if (s.dayOfWeek !== candidate.dayOfWeek) continue;

    const sStart = timeToMinutes(s.startTime);
    const sEnd = timeToMinutes(s.endTime);
    const overlaps = cStart < sEnd && sStart < cEnd;
    if (!overlaps) continue;

    const dayLabel = DAY_LABEL_MAP[s.dayOfWeek] ?? `Day ${s.dayOfWeek}`;

    // 1. Teacher Clash (global across ALL courses & colleges!)
    if (candidate.teacherId && s.teacherId === candidate.teacherId) {
      return {
        kind: "TEACHER",
        message: `Teacher clash: ${s.teacherName || "Selected faculty"} is already teaching ${s.subjectName} for ${s.courseName} ${formatYearLabel(s.academicYear)} in ${s.roomNo} on ${dayLabel} (${s.startTime}–${s.endTime}).`,
      };
    }

    // 2. Room / Lab Clash (same college, except shared CLINICAL_WARD)
    const sameCollege = s.collegeId === candidate.collegeId;
    const isSharedWard = candidate.roomType === "CLINICAL_WARD" || s.roomType === "CLINICAL_WARD";
    if (sameCollege && !isSharedWard) {
      const sameRoomId = candidate.roomId && s.roomId && candidate.roomId === s.roomId;
      const sameRoomNo =
        !candidate.roomId &&
        !s.roomId &&
        s.roomNo.trim().toLowerCase() === candidate.roomNo.trim().toLowerCase();
      if (sameRoomId || sameRoomNo) {
        return {
          kind: "ROOM",
          message: `Room clash: ${s.roomNo} is already booked for ${s.subjectName} (${s.courseName} ${formatYearLabel(s.academicYear)}) on ${dayLabel} (${s.startTime}–${s.endTime}).`,
        };
      }
    }

    // 3. Class / Batch Clash (Batch A & Batch B CAN run parallel labs!)
    const sameSession =
      !candidate.academicSessionId ||
      !s.academicSessionId ||
      candidate.academicSessionId === s.academicSessionId;
    const sBatch = (s.batchSection || "ALL").toUpperCase();
    const batchConflicts =
      candBatch === "ALL" || sBatch === "ALL" || candBatch === sBatch;

    if (
      sameCollege &&
      s.courseId === candidate.courseId &&
      sameSession &&
      s.academicYear === candidate.academicYear &&
      batchConflicts
    ) {
      return {
        kind: "BATCH",
        message: `Class/Batch clash: ${s.courseName} ${formatYearLabel(s.academicYear)} (${s.batchSection}) already has ${s.subjectName} scheduled on ${dayLabel} (${s.startTime}–${s.endTime}).`,
      };
    }
  }

  return null;
}

export function buildTimetableWhatsAppSummary(params: {
  collegeName: string;
  courseName: string;
  sessionLabel: string;
  yearLabel: string;
  slots: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjectName: string;
    teacherName: string | null;
    roomNo: string;
    batchSection: string;
  }>;
}): string {
  const lines = [
    `*${params.collegeName} — Class Timetable*`,
    `Course: ${params.courseName} | ${params.yearLabel}`,
    `Session: ${params.sessionLabel}`,
    ``,
  ];
  for (const d of DAY_OPTIONS) {
    const daySlots = params.slots
      .filter((s) => s.dayOfWeek === d.value)
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    if (daySlots.length === 0) continue;
    lines.push(`*${d.label}*`);
    for (const s of daySlots) {
      const batch = s.batchSection && s.batchSection !== "ALL" ? ` [${s.batchSection}]` : "";
      lines.push(
        `• ${s.startTime}–${s.endTime}: ${s.subjectName}${batch} (${s.teacherName || "TBA"}, ${s.roomNo})`
      );
    }
    lines.push(``);
  }
  return lines.join("\n").trim();
}
