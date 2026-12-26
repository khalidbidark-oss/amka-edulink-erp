import type { CourseLevel } from "@prisma/client";

export const STANDARD_COURSE_DEPARTMENTS = [
  "Nursing",
  "Physiotherapy",
  "Allied Health Sciences",
  "Pharmacy",
  "Paramedical",
  "Medical / AYUSH",
  "Management & Commerce",
  "Computer Applications & IT",
  "Science & Arts",
  "Other (Custom)",
];

export const PROGRAM_LEVEL_LABELS: Record<CourseLevel, string> = {
  UG: "Bachelor's / UG",
  PG: "Master's / PG",
  DIPLOMA: "Diploma",
  CERTIFICATE: "Certificate",
};

export function buildDurationLabel(
  years: number,
  extraMonths: number,
  note?: string | null
): string {
  const y = Math.max(0, Math.floor(years || 0));
  const m = Math.max(0, Math.min(11, Math.floor(extraMonths || 0)));
  const parts: string[] = [];
  if (y > 0) parts.push(`${y} Year${y === 1 ? "" : "s"}`);
  if (m > 0) parts.push(`${m} Month${m === 1 ? "" : "s"}`);
  const base = parts.length > 0 ? parts.join(" ") : "1 Year";
  return note && note.trim() ? `${base} (${note.trim()})` : base;
}

export function decomposeDurationMonths(totalMonths: number): {
  years: number;
  extraMonths: number;
  totalMonths: number;
  label: string;
} {
  const safe = Math.max(1, Math.floor(totalMonths || 12));
  const years = Math.floor(safe / 12);
  const extraMonths = safe % 12;
  return {
    years,
    extraMonths,
    totalMonths: safe,
    label: buildDurationLabel(years, extraMonths),
  };
}

export function getEffectiveDurationLabel(course: {
  durationMonths: number;
  customDurationLabel?: string | null;
  customDurationYears?: number | null;
  customDurationMonthsExtra?: number | null;
  masterCourse?: { durationLabel: string; durationNote?: string | null } | null;
}): string {
  if (course.customDurationLabel && course.customDurationLabel.trim()) {
    return course.customDurationLabel.trim();
  }
  if (
    course.customDurationYears !== null &&
    course.customDurationYears !== undefined
  ) {
    return buildDurationLabel(
      course.customDurationYears,
      course.customDurationMonthsExtra ?? 0
    );
  }
  if (course.masterCourse?.durationLabel) {
    return course.masterCourse.durationLabel;
  }
  return decomposeDurationMonths(course.durationMonths).label;
}

export function getEffectiveAcademicYears(course: {
  durationMonths: number;
  customDurationYears?: number | null;
  masterCourse?: { durationYears: number } | null;
}): number {
  if (course.customDurationYears && course.customDurationYears > 0) {
    return Math.min(6, Math.max(1, course.customDurationYears));
  }
  if (course.masterCourse?.durationYears && course.masterCourse.durationYears > 0) {
    return Math.min(6, Math.max(1, course.masterCourse.durationYears));
  }
  const m = Math.max(1, course.durationMonths || 12);
  if (m <= 12) return 1;
  if (m <= 24) return 2;
  if (m <= 36) return 3;
  if (m <= 54) return 4;
  return Math.min(6, Math.ceil(m / 12));
}
