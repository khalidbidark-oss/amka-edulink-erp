import { z } from "zod";
import { AttendanceStatus, IdCardHolderType } from "@prisma/client";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const subjectSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  teacherId: z.string().optional().nullable(),
  code: z.string().trim().toUpperCase().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  semester: z.coerce.number().int().min(1).max(12).default(1),
});

export const staffProfileSchema = z.object({
  collegeId: z.string().optional(),
  employeeCode: z.string().trim().toUpperCase().min(2).max(24),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  department: z.string().trim().min(2).max(100),
  designation: z.string().trim().min(2).max(100),
  joiningDate: z.string().min(1, "Joining date required"),
});

export const studentAttendanceSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  subjectId: z.string().optional().nullable(),
  date: z.string().min(1, "Date is required"),
  remarks: z.string().trim().max(240).optional().or(z.literal("")),
  reason: z.string().trim().max(240).optional().or(z.literal("")),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.nativeEnum(AttendanceStatus),
        remarks: z.string().trim().max(200).optional().or(z.literal("")),
      })
    )
    .min(1, "At least one student attendance entry is required"),
});

export const staffAttendanceSchema = z.object({
  collegeId: z.string().optional(),
  date: z.string().min(1, "Date is required"),
  reason: z.string().trim().max(240).optional().or(z.literal("")),
  entries: z
    .array(
      z.object({
        staffId: z.string().min(1),
        status: z.nativeEnum(AttendanceStatus),
        checkInTime: z.string().trim().max(16).optional().nullable().or(z.literal("")),
        checkOutTime: z.string().trim().max(16).optional().nullable().or(z.literal("")),
        remarks: z.string().trim().max(200).optional().or(z.literal("")),
      })
    )
    .min(1),
});

export const idCardIssueSchema = z.object({
  holderType: z.nativeEnum(IdCardHolderType),
  holderIds: z.array(z.string().min(1)).min(1, "Select at least one person"),
  validUntil: z.string().min(1, "Validity date required"),
});

export const timetableSlotSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  subjectId: z.string().min(1, "Subject is required"),
  teacherId: z.string().optional().nullable(),
  dayOfWeek: z.coerce.number().int().min(1).max(6),
  startTime: z.string().regex(TIME_RE, "Use 24-hour HH:MM format (e.g. 09:00)"),
  endTime: z.string().regex(TIME_RE, "Use 24-hour HH:MM format (e.g. 10:00)"),
  roomNo: z.string().trim().min(1, "Room number is required").max(40),
});

export const assignmentSchema = z.object({
  collegeId: z.string().optional(),
  subjectId: z.string().min(1, "Subject is required"),
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().min(4).max(2000),
  dueAt: z.string().min(1, "Due date is required"),
  maxMarks: z.coerce.number().positive().max(1000).default(100),
});

export const gradeSubmissionSchema = z.object({
  marksObtained: z.coerce.number().min(0).max(1000),
  feedback: z.string().trim().max(500).optional().or(z.literal("")),
});

export interface ExistingSlotForClash {
  id: string;
  courseId: string;
  teacherId: string | null;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomNo: string;
  subjectName?: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Pure clash detection check for timetable slots.
 * Rejects overlapping ranges on the same day for teacher, room, or course batch.
 */
export function detectTimetableClash(
  candidate: {
    courseId: string;
    teacherId?: string | null;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    roomNo: string;
  },
  existingSlots: ExistingSlotForClash[]
): string | null {
  const cStart = toMinutes(candidate.startTime);
  const cEnd = toMinutes(candidate.endTime);
  if (cEnd <= cStart) {
    return "End time must be after start time.";
  }

  for (const s of existingSlots) {
    if (s.dayOfWeek !== candidate.dayOfWeek) continue;
    const sStart = toMinutes(s.startTime);
    const sEnd = toMinutes(s.endTime);
    const overlaps = cStart < sEnd && sStart < cEnd;
    if (!overlaps) continue;

    if (s.roomNo.toLowerCase() === candidate.roomNo.toLowerCase()) {
      return `Room clash: ${candidate.roomNo} is already booked from ${s.startTime} to ${s.endTime}.`;
    }
    if (candidate.teacherId && s.teacherId === candidate.teacherId) {
      return `Teacher clash: assigned faculty already teaches from ${s.startTime} to ${s.endTime}.`;
    }
    if (s.courseId === candidate.courseId) {
      return `Batch clash: this course already has a class scheduled from ${s.startTime} to ${s.endTime}.`;
    }
  }
  return null;
}

/**
 * Counts PRESENT and LATE as 1.0, HALF_DAY as 0.5, excludes HOLIDAY from total.
 * Returns percentage rounded to 1 decimal.
 */
export function computeAttendancePercentage(
  statuses: AttendanceStatus[]
): { total: number; attended: number; percent: number; isLow: boolean } {
  const effective = statuses.filter((s) => s !== AttendanceStatus.HOLIDAY);
  const total = effective.length;
  if (total === 0) return { total: 0, attended: 0, percent: 100, isLow: false };
  const attended = effective.reduce((acc, s) => {
    if (s === AttendanceStatus.PRESENT || s === AttendanceStatus.LATE) return acc + 1;
    if (s === AttendanceStatus.HALF_DAY) return acc + 0.5;
    return acc;
  }, 0);
  const percent = Math.round((attended / total) * 1000) / 10;
  return { total, attended, percent, isLow: percent < 75 };
}

export const DAY_LABELS: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
};
